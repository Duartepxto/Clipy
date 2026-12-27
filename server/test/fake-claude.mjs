// Um Claude Code de mentira: fala o mesmo stream-json que o verdadeiro (formatos copiados da
// versão 2.1.355), sem conta nem rede. A mensagem diz o que ele faz.
import { createInterface } from 'node:readline';
import { appendFileSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
if (process.env.FAKE_LOG) appendFileSync(process.env.FAKE_LOG, JSON.stringify(args) + '\n');
if (args[0] === '--version') { console.log(`${process.env.FAKE_VERSION || '2.1.355'} (Claude Code)`); process.exit(0); }
if (args[0] === 'auth') { console.log('{"loggedIn":true}'); process.exit(0); }
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
let calls = 0, n = 0, waiting = null, steered = '', busy = false;
const usage = { input_tokens: 100, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
const say = (content, parent = null) => { calls++; out({ type: 'assistant', parent_tool_use_id: parent, message: { id: `m${++n}`, role: 'assistant', content, usage } }); };
const text = (t, parent) => say([{ type: 'text', text: t }], parent);
const tool = (id, name, input, parent) => say([{ type: 'tool_use', id, name, input }], parent);
const toolDone = (id, output, parent = null) => out({ type: 'user', parent_tool_use_id: parent, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: output }] } });
// os totais são os do processo desde que arrancou, como no verdadeiro
const result = (extra = {}) => { busy = false; out({ type: 'result', subtype: 'success', is_error: false, result: '', total_cost_usd: calls * 0.01, usage, modelUsage: { 'claude-sonnet-5-6': { inputTokens: calls * 100, outputTokens: calls * 10, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: calls * 0.01, contextWindow: 200000 } }, ...extra }); };
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const permission = (name, input) => new Promise((ok) => { waiting = ok; out({ type: 'control_request', request_id: `p${++n}`, request: { subtype: 'can_use_tool', tool_name: name, input } }); });

async function turn(body) {
  busy = true;
  if (body.startsWith('/compact')) { out({ type: 'system', subtype: 'status', status: 'compacting' }); out({ type: 'system', subtype: 'compact_boundary', compact_metadata: { pre_tokens: 150000, post_tokens: 9000 } }); result({ num_turns: 0 }); return; }
  if (/Side question/.test(body)) { text('SIDE ANSWER'); result(); return; }
  if (/BGTEST/.test(body)) {
    tool('t1', 'Bash', { command: 'sleep 1' });
    out({ type: 'system', subtype: 'task_started', task_id: 'bg1', tool_use_id: 't1', description: 'the build', task_type: 'local_bash', is_backgrounded: true });
    toolDone('t1', 'running in background');
    text('Will report when it finishes.'); result();
    await sleep(400);
    out({ type: 'system', subtype: 'task_notification', task_id: 'bg1', status: 'completed' });
    out({ type: 'system', subtype: 'status', status: 'requesting' });
    text('Build finished: 42.\nDone: yes'); result(); return;
  }
  if (/ASKTEST/.test(body)) {
    const r = await permission('AskUserQuestion', { questions: [{ question: 'Red or Blue?', options: [{ label: 'Red', description: 'warm' }, { label: 'Blue' }] }, { question: 'Size?', multiSelect: true, options: [{ label: 'S' }, { label: 'L' }] }] });
    text(`answers ${JSON.stringify(r.updatedInput?.answers || null)}`); result(); return;
  }
  if (/RUN /.test(body)) {
    const command = /RUN (.*)/.exec(body)[1];
    const r = await permission('Bash', { command });
    text(`${r.behavior}: ${r.message || ''}`); result(); return;
  }
  if (/SUBTEST/.test(body)) {
    tool('a1', 'Agent', { description: 'look' }); text('PRIVATE REPORT', 'a1'); tool('s1', 'Bash', { command: 'ls' }, 'a1'); toolDone('s1', 'x', 'a1'); toolDone('a1', 'report');
    text('main says done'); result(); return;
  }
  if (/STEERTEST/.test(body)) { tool('w1', 'Bash', { command: 'sleep' }); await sleep(500); toolDone('w1', 'ok'); text(`heard: ${steered}`); result(); return; }
  const long = /LONGTEST (\d+)/.exec(body);
  if (long) { const end = Date.now() + long[1] * 1000; for (let i = 0; busy && Date.now() < end; i++) { tool(`g${i}`, 'Bash', { command: `npm run step-${i}` }); await sleep(Math.min(3000, end - Date.now())); toolDone(`g${i}`, `ok ${i}`); } if (busy) { text('**Done.** The shop page is live and the 14 tests pass.\n\nMore detail below.'); result(); } return; }
  if (/LOOPTEST/.test(body)) { for (let i = 0; i < 14 && busy; i++) { tool(`l${i}`, 'Bash', { command: 'npm test' }); toolDone(`l${i}`, `failed in ${i} ms`); await sleep(15); } if (busy) { text('gave up'); result(); } return; }
  if (/AUTHTEST/.test(body)) { result({ is_error: true, result: 'Failed to authenticate. Please run /login' }); return; }
  // TOOL <nome> <json>: chama a sério uma ferramenta do Clipy, como o verdadeiro faria
  const call = /TOOL (\w+) (\{.*\})/.exec(body);
  if (call) {
    const raw = args[args.indexOf('--mcp-config') + 1];
    const { mcpServers } = JSON.parse(raw.startsWith('{') ? raw : readFileSync(raw, 'utf8'));
    tool('c1', `mcp__clipy__${call[1]}`, JSON.parse(call[2]));
    const r = await fetch(mcpServers.clipy.url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...mcpServers.clipy.headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: call[1], arguments: JSON.parse(call[2]) } }) });
    const { result: got } = await r.json();
    toolDone('c1', got.content[0].text); text(got.content[0].text); result(); return;
  }
  text('ok'); result();
}
createInterface({ input: process.stdin }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.type === 'user') { const body = m.message.content.map((c) => c.text || '').join('\n'); if (busy) steered += body; else void turn(body); }
  else if (m.type === 'control_response') waiting?.(m.response.response);
  else if (m.request?.subtype === 'interrupt' && busy) result({ subtype: 'error_during_execution' });
  else if (m.request?.subtype === 'initialize') out({ type: 'system', subtype: 'init', session_id: '11111111-2222-4333-8444-555555555555', tools: ['Bash', 'Read'] });
}).on('close', () => process.exit(0));
