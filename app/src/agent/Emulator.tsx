// O ícone do telemóvel no agente: um emulador Android (ou um telemóvel por USB) dentro da app.
// Arranca emuladores sem janela, mostra o ecrã a atualizar, deixa tocar e deslizar com o rato,
// instalar o Clipy no aparelho e ligá-lo a este computador. Se não houver emulador, cria um.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Agent } from '../../../shared/types.ts';
import { Icon } from '../ui/Icon.tsx';
import { Empty, Item, Panel, Rows, Row, Sec } from '../ui/kit.tsx';
import { api } from '../store.ts';

interface Dev { serial: string; state: string; model: string; emulator: boolean; avd: string | null; booted: boolean }
interface Job { step: string; log: string[]; done: boolean; error?: string; pct?: number }
interface Status {
  sdk: string | null; adb: boolean; emulator: boolean; cmdline: boolean;
  accel: { ok: boolean; text: string } | null;
  avds: { name: string; serial: string | null; booting: boolean }[];
  devices: Dev[]; images: string[]; job: Job | null; clipyApk: boolean;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const label = (d: Dev) => (d.emulator ? d.avd?.replace(/_/g, ' ') || d.serial : d.model || d.serial);

/** O ecrã do aparelho, a atualizar sem parar. Clicar toca; arrastar desliza. */
function Screen({ serial }: { serial: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const img = useRef<HTMLImageElement>(null);
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  useEffect(() => {
    let on = true;
    (async () => {
      while (on) {
        if (document.hidden) { await sleep(500); continue; }
        try {
          const r = await fetch(`/api/phone/screen?serial=${encodeURIComponent(serial)}&t=${Date.now()}`);
          if (!r.ok) throw new Error();
          const u = URL.createObjectURL(await r.blob());
          if (!on) { URL.revokeObjectURL(u); break; }
          setSrc((old) => { if (old) URL.revokeObjectURL(old); return u; });
          await sleep(40);
        } catch { await sleep(1200); }
      }
    })();
    return () => { on = false; };
  }, [serial]);
  const at = (e: React.PointerEvent) => {
    const el = img.current!, r = el.getBoundingClientRect();
    return { x: Math.round(((e.clientX - r.left) / r.width) * el.naturalWidth), y: Math.round(((e.clientY - r.top) / r.height) * el.naturalHeight) };
  };
  const send = (body: Record<string, unknown>) => void api('POST', '/api/phone/input', { serial, ...body }).catch(() => undefined);
  return (
    <div className="emu-frame">
      {src
        ? <img ref={img} src={src} alt="Ecrã do Android" draggable={false}
            onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); down.current = { ...at(e), t: Date.now() }; }}
            onPointerUp={(e) => {
              const a = down.current; down.current = null;
              if (!a || !img.current) return;
              const b = at(e);
              if (Math.hypot(b.x - a.x, b.y - a.y) < 24) send({ type: 'tap', x: b.x, y: b.y });
              else send({ type: 'swipe', x: a.x, y: a.y, x2: b.x, y2: b.y, ms: Math.min(700, Math.max(120, Date.now() - a.t)) });
            }} />
        : <div className="emu-wait"><span className="spin" />A abrir o ecrã…</div>}
    </div>
  );
}

export function PhonePanel({ agent }: { agent: Agent }) {
  const [st, setSt] = useState<Status | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [text, setText] = useState('');
  const busyRef = useRef(false);
  busyRef.current = !!busy;

  const load = useCallback(() => api<Status>('GET', '/api/phone').then(setSt).catch(() => setSt({ sdk: null, adb: false, emulator: false, cmdline: false, accel: null, avds: [], devices: [], images: [], job: null, clipyApk: false })), []);
  useEffect(() => {
    void load();
    let t: ReturnType<typeof setTimeout>;
    const loop = () => { t = setTimeout(async () => { await load(); loop(); }, 2200); };
    loop();
    return () => clearTimeout(t);
  }, [load]);

  const ready = st?.devices.filter((d) => d.state === 'device' && d.booted) || [];
  const cur = ready.find((d) => d.serial === sel) || ready[0] || null;
  const act = async (name: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(name); setNote(null);
    try { await fn(); if (ok) setNote({ ok: true, text: ok }); }
    catch (e) { setNote({ ok: false, text: (e as Error).message }); }
    finally { setBusy(null); void load(); }
  };
  const key = (k: string) => void api('POST', '/api/phone/input', { serial: cur!.serial, type: 'key', key: k }).catch(() => undefined);
  const booting = st?.avds.some((a) => a.booting) || (st?.devices.some((d) => d.emulator && d.state === 'device' && !d.booted) ?? false);
  const job = st?.job;
  const hasImage = (st?.images.length || 0) > 0;

  const title = cur ? label(cur) : booting ? 'A arrancar…' : !st ? 'A procurar…' : 'Nenhum ligado';
  return (
    <Panel icon="phone" kicker="Telemóvel" title={title} fill
      actions={<button className="btn sm ghost" onClick={() => void load()}><Icon name="retry" size={13} />Procurar</button>}>
      <div className="emu">
        {cur ? (
          <>
            <Screen serial={cur.serial} />
            <div className="emu-side">
              {ready.length > 1 && (
                <Sec label="Aparelho">
                  <div className="kp-list">{ready.map((d) => <Item key={d.serial} title={label(d)} meta={d.emulator ? 'emulador' : 'telemóvel por USB'} right={d.serial === cur.serial ? <Icon name="check" size={14} /> : undefined} onClick={() => setSel(d.serial)} />)}</div>
                </Sec>
              )}
              <Sec label="Botões">
                <div className="emu-keys">
                  <button onClick={() => key('back')} title="Voltar"><Icon name="back" size={16} /></button>
                  <button onClick={() => key('home')} title="Início"><Icon name="stopCircle" size={16} /></button>
                  <button onClick={() => key('recents')} title="Apps recentes"><Icon name="clipboard" size={16} /></button>
                  <button onClick={() => key('power')} title="Ligar / desligar o ecrã"><Icon name="bolt" size={16} /></button>
                </div>
                <form className="emu-type" onSubmit={(e) => { e.preventDefault(); if (!text) return; void act('text', () => api('POST', '/api/phone/input', { serial: cur.serial, type: 'text', text }).then(() => setText(''))); }}>
                  <input className="kp-input" value={text} onChange={(e) => setText(e.target.value)} placeholder="Escrever no campo aberto" disabled={!!busy} />
                  <button className="btn sm" disabled={!text || !!busy}>Escrever</button>
                </form>
              </Sec>
              <Sec label="O Clipy neste aparelho">
                <Rows>
                  <Row label="Instalar a app" hint={st?.clipyApk ? 'A app Android do Clipy, a que vai para o teu telemóvel.' : 'A APK não está neste computador: corre "pnpm android".'}>
                    <button className="btn sm" disabled={!st?.clipyApk || !!busy} onClick={() => void act('install', () => api('POST', '/api/phone/install', { serial: cur.serial }), 'Instalado.')}>{busy === 'install' ? 'A instalar…' : 'Instalar'}</button>
                  </Row>
                  <Row label="Ligar a este computador" hint="Abre a app já emparelhada: é como o teu telemóvel vai funcionar.">
                    <button className="btn sm primary" disabled={!!busy} onClick={() => void act('connect', () => api('POST', '/api/phone/connect', { serial: cur.serial }), 'Aberto no aparelho.')}>{busy === 'connect' ? 'A ligar…' : 'Ligar'}</button>
                  </Row>
                  {cur.emulator && <Row label="Desligar o emulador"><button className="btn sm ghost" disabled={!!busy} onClick={() => void act('stop', () => api('POST', '/api/phone/stop', { serial: cur.serial }))}>Desligar</button></Row>}
                </Rows>
                {note && <p className={`kp-note ${note.ok ? '' : 'warn'}`}>{note.text}</p>}
              </Sec>
              <p className="kp-note">Clica no ecrã para tocar e arrasta para deslizar. {agent.name} também pode usar este aparelho.</p>
            </div>
          </>
        ) : (
          <div className="emu-none">
            {!st && <div className="emu-wait"><span className="spin" />A procurar o Android…</div>}
            {st && !st.sdk && (
              <Empty icon="phone">O Android Studio não está instalado, por isso não há emuladores. Instala-o em developer.android.com/studio, abre-o uma vez, e volta aqui. Também podes ligar um telemóvel por USB com a depuração USB ligada.</Empty>
            )}
            {st && !!st.sdk && (
              <>
                {booting && <p className="kp-note"><span className="spin" /> A arrancar o emulador… demora cerca de um minuto da primeira vez.</p>}
                {st.devices.filter((d) => d.state !== 'device').map((d) => (
                  <p key={d.serial} className="kp-note warn">{d.serial}: {d.state === 'unauthorized' ? 'aceita a depuração USB no telemóvel.' : d.state}</p>
                ))}
                {st.avds.length > 0 && (
                  <Sec label="Emuladores">
                    <div className="kp-list">{st.avds.map((a) => (
                      <Item key={a.name} icon={<Icon name="phone" size={14} />} title={a.name.replace(/_/g, ' ')} meta={a.serial ? 'a arrancar…' : a.booting ? 'a arrancar…' : 'desligado'}
                        right={<button className="btn sm primary" disabled={!!busy || a.booting || !!a.serial} onClick={() => void act('start', () => api('POST', '/api/phone/start', { avd: a.name }))}>Ligar</button>} />
                    ))}</div>
                  </Sec>
                )}
                {st.avds.length === 0 && !job && (
                  <Sec label="Ainda não tens um emulador">
                    <p>O Clipy cria-te um Pixel 8 com Android 15. {hasImage ? 'Já tens a imagem do sistema, é só criar.' : st.cmdline ? 'Descarrega o sistema Android (cerca de 1,5 GB) da Google.' : 'Descarrega as ferramentas e o sistema Android (cerca de 1,6 GB) da Google.'}</p>
                    <div className="kp-actions" style={{ justifyContent: 'flex-start' }}>
                      <button className="btn primary" disabled={!!busy} onClick={() => void act('create', () => api('POST', '/api/phone/create'))}><Icon name="plus" size={14} />Criar emulador</button>
                    </div>
                  </Sec>
                )}
                {job && (!job.done || !!job.error) && (
                  <Sec label="A criar o emulador">
                    <div className="emu-job">
                      <div className="emu-step"><b>{job.error ? 'Falhou' : job.done ? 'Pronto' : job.step}</b>{job.pct != null && !job.done && <span className="kp-mono">{job.pct}%</span>}</div>
                      {job.pct != null && !job.done && <div className="kp-bar"><i style={{ width: `${job.pct}%`, background: 'var(--c-text-2)' }} /></div>}
                      {job.error && <p className="kp-note warn">{job.error}</p>}
                      {job.done && !job.error && <p className="kp-note">Já está na lista. Carrega em “Ligar”.</p>}
                      {!job.done && <pre className="emu-log">{job.log.slice(-6).join('\n')}</pre>}
                      {job.done && <button className="btn sm ghost" onClick={() => void act('again', () => api('POST', '/api/phone/create'))} hidden={!job.error}>Tentar outra vez</button>}
                    </div>
                  </Sec>
                )}
                {st.emulator && (
                  <Sec label="Aceleração">
                    {st.accel ? <p className={`kp-note ${st.accel.ok ? '' : 'warn'}`}>{st.accel.ok ? 'O computador acelera emuladores.' : `Sem aceleração: ${st.accel.text}. Liga a “Plataforma do Hipervisor do Windows” nas funcionalidades do Windows e reinicia.`}</p>
                      : <button className="btn sm ghost" onClick={() => void act('accel', () => api('POST', '/api/phone/accel'))} disabled={!!busy}>{busy === 'accel' ? 'A ver…' : 'Ver se o computador acelera emuladores'}</button>}
                  </Sec>
                )}
                <p className="kp-note">Também aparece aqui um telemóvel ligado por USB com a depuração USB ligada.</p>
              </>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
