import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-cache-'));
process.env.CLIPY_HOME = home;
process.env.CLIPY_WORKSPACE = join(home, 'agents');
const { db } = await import('../src/store.ts');
const { newAgent } = await import('../src/seed.ts');
const { contextPrefix, createThread, shutdown, systemPrompt } = await import('../src/runtime.ts');

after(shutdown);

test('o prompt de sistema não muda com a memória, o "sobre mim" ou a conversa', () => {
  const a = newAgent({ name: 'Cache', memory: true });
  newAgent({ name: 'Zed', memory: false });
  const before = systemPrompt(a);
  db.settings.aboutMe = 'Likes short answers.';
  newAgent({ name: 'Ana', memory: false });
  const mates = systemPrompt(a);
  assert.ok(!mates.includes('Likes short answers'), 'o "sobre mim" vai no contexto vivo');
  assert.notEqual(before, mates, 'um colega novo muda a equipa (raro)');
  assert.equal(systemPrompt(a), mates, 'chamadas repetidas dão o mesmo texto');
  assert.ok(mates.indexOf('- Ana') < mates.indexOf('- Zed'), 'a equipa vem por ordem estável');
});

test('o contexto vai na primeira mensagem e só volta quando muda', () => {
  const a = newAgent({ name: 'Ctx', memory: false });
  db.settings.aboutMe = 'Lives in Lisbon.';
  const t = createThread(a.id, 'One');
  const first = contextPrefix(a, t);
  assert.match(first, /<clipy-context>[\s\S]*Lives in Lisbon/);
  t.engineSessionId = 'sess-1';
  t.contextSent!.session = 'sess-1';
  assert.equal(contextPrefix(a, t), '', 'nada mudou: nada a reenviar');
  db.settings.aboutMe = 'Lives in Porto.';
  assert.match(contextPrefix(a, t), /Lives in Porto/, 'mudou: segue só o novo');
  assert.equal(contextPrefix(a, t), '');
  t.engineSessionId = 'sess-2';
  assert.match(contextPrefix(a, t), /Lives in Porto/, 'sessão nova da engine: reenvia tudo');
});
