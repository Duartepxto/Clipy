// A narração do trailer (docs/TRAILER.md), frase a frase, com uma voz neural de Portugal.
// Precisa de: python -m pip install edge-tts (envia só o texto do guião ao serviço de voz da Microsoft).
//   node scripts/trailer-voice.mjs [--voice pt-PT-DuarteNeural]
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const out = join(root, 'site', 'trailer-voice');
const i = process.argv.indexOf('--voice');
const voice = i > 0 ? process.argv[i + 1] : 'pt-PT-DuarteNeural';
/** [segundo em que entra, texto] — os tempos batem certo com site/src/trailer.ts */
export const LINES = [
  [0.5, 'Hoje tens agentes de IA para tudo. Mas cada um vive no seu separador... e nenhum sabe do outro.'],
  [9.6, 'Este é o Clipy.'],
  [15.6, 'Junta o Claude Code e o OpenCode que já usas numa equipa que vive num mapa à tua volta.'],
  [24.5, 'Pedes uma coisa, vês cada passo, e aprovas só o que importa.'],
  [32.4, 'Cada agente tem os seus sistemas: ficheiros, comandos, um browser... até um Android.'],
  [39.6, 'Falam uns com os outros, e mostram-te o que fizeram.'],
  [46.4, 'E vão contigo. No telemóvel ligas-te com um código, e tens a mesma equipa no bolso. Até lhes podes ligar.'],
  [58.5, 'Tudo no teu computador, com as tuas contas. Sem servidores pelo meio.'],
  [67.9, 'Clipy. Agentes que ficam contigo.'],
];
if (process.argv[1]?.endsWith('trailer-voice.mjs')) {
  mkdirSync(out, { recursive: true });
  LINES.forEach(([, text], k) => {
    execFileSync('python', ['-m', 'edge_tts', '--voice', voice, '--rate=-6%', '--pitch=-2Hz', '--text', text, '--write-media', join(out, `l${k + 1}.mp3`)], { stdio: 'inherit' });
    console.log(`l${k + 1}.mp3`, text);
  });
}
