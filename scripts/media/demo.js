// Corre dentro da janela, só nas gravações: a app é a verdadeira, mas o trabalho dos agentes é
// encenado com os mesmos eventos que o servidor manda. Nada disto vai na app.
(() => {
  const W = window.WebSocket, M = (window.M = { pend: [] });
  try { localStorage.setItem('clipy.phoneNudge', '1'); } catch { /* ainda sem página */ }
  window.WebSocket = class extends W {
    constructor(...a) {
      super(...a); M.ws = this;
      this.addEventListener('message', (e) => { try { const d = JSON.parse(e.data); if (d.type === 'snapshot') M.snap = d.data; if (d.type === 'live' && M.on) e.stopImmediatePropagation(); } catch { /* ignora */ } });
    }
  };
  const real = window.fetch, json = (o) => new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } });
  M.emit = (e) => M.ws.onmessage({ data: JSON.stringify(e) });
  const id = (M.id = (n) => M.snap.agents.find((a) => a.name === n).id);
  const lt = (M.lt = (n) => M.snap.threads.filter((t) => t.agentId === id(n) && !t.title.startsWith('#')).sort((a, b) => b.updatedAt - a.updatedAt)[0].id);
  M.live = (n, v) => M.emit({ type: 'live', agentId: id(n), live: { state: 'idle', label: null, bubble: null, runningThreads: v?.state === 'work' || v?.state === 'ask' ? [lt(n)] : [], pending: 0, system: null, ...v } });
  M.item = (n, it) => M.emit({ type: 'item', threadId: lt(n), item: { ts: Date.now(), ...it } });
  M.pass = (a, b, text) => M.emit({ type: 'handoff', from: id(a), to: id(b), text });
  window.fetch = async (u, o) => {
    u = String(u.url || u);
    if (u.includes('/api/pending')) return json(M.pend);
    if (u.includes('/approve')) { M.pend = []; setTimeout(() => M.onApprove?.(), 60); return json({ ok: true }); }
    if (u.includes('/api/send')) { const b = JSON.parse(o.body); setTimeout(() => M.onSend?.(b), 30); return json({ threadId: b.threadId || lt(M.snap.agents.find((a) => a.id === b.agentId).name) }); }
    return real(u, o);
  };
  const ap = { kind: 'approval', id: 'ap1', reqId: 'r1', title: 'Send the reply to the printer', detail: 'To: Teo at the print shop\nHi Teo, 200 copies on the thicker paper. Can you have them ready on Thursday?', status: 'pending', tool: 'mail' };
  M.start = () => {
    M.on = true;
    M.pend = [{ threadId: lt('Mila'), agentId: id('Mila'), item: { ts: Date.now(), ...ap } }];
    M.item('Mila', ap);
    M.live('Iris', { state: 'work', label: 'Checking on small phones', system: 'browser' });
    M.live('Nova', { state: 'work', label: 'Reading 6 sources', system: 'browser' });
    M.live('Mila', { state: 'ask', label: 'needs your ok', pending: 1 });
    M.onApprove = () => { M.item('Mila', { ...ap, status: 'allowed' }); M.live('Mila', { state: 'happy' }); };
  };
  M.quiet = () => { M.pend = []; for (const n of ['Clipy', 'Max', 'Iris', 'Nova', 'Memo', 'Mila']) M.live(n); };
})();
