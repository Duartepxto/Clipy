import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Agent } from '../../shared/types.ts';
import { phoneAgent, redactEvent, remoteAgent } from '../src/redact.ts';

const agent = {
  id: 'a1', name: 'Max', role: 'dev', tagline: '', shape: 'clip', color: '#fff', teamId: null,
  engine: 'claude', model: 'default', effort: 'medium', cwd: 'C:\\Users\\me\\Clipy\\Max',
  instructions: 'private notes', approvals: 'edits', memory: true,
  alwaysAllow: ['Bash'],
  mcpServers: [{ name: 'gh', command: 'gh-mcp', env: { GITHUB_TOKEN: 'secret-token' } }],
} as unknown as Agent;

test('o outro PC não recebe ligações MCP nem permissões "sempre"', () => {
  const out = remoteAgent(agent);
  assert.equal(out.mcpServers, undefined);
  assert.equal(out.alwaysAllow, undefined);
  assert.equal(out.cwd, agent.cwd);
  assert.ok(!JSON.stringify(out).includes('secret-token'));
});

test('o telemóvel também não recebe caminhos nem instruções', () => {
  const out = phoneAgent(agent);
  assert.equal(out.cwd, '');
  assert.equal(out.instructions, '');
  assert.ok(!JSON.stringify(out).includes('secret-token'));
  assert.equal(agent.mcpServers?.length, 1, 'o original fica intacto');
});

test('eventos de agente passam pelo mesmo filtro', () => {
  const e = redactEvent({ type: 'agent', agent }, phoneAgent);
  assert.ok(!JSON.stringify(e).includes('secret-token'));
  const other = { type: 'agent:removed', id: 'a1' } as never;
  assert.equal(redactEvent(other, phoneAgent), other);
});

test('o backup não leva valores MCP, dispositivos nem chaves no texto', async () => {
  const { backupState, redactSecrets } = await import('../src/redact.ts');
  const state = {
    agents: [agent], devices: [{ id: 'd', tokenHash: 'abc' }],
    settings: { sharedMcpServers: [{ name: 'x', type: 'http', url: 'https://x', headers: { Authorization: 'Bearer abcdefghijklmnopqrstuvwxyz123456' } }] },
    note: 'my key is sk-ant-api03-AAAAAAAAAAAAAAAAAAAAAAAAAAAA and ghp_BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB',
  };
  const out = JSON.stringify(backupState(state as never));
  for (const leak of ['secret-token', 'abcdefghijklmnopqrstuvwxyz123456', 'sk-ant-api03', 'ghp_BBBB', 'tokenHash']) assert.ok(!out.includes(leak), leak);
  assert.ok(out.includes('GITHUB_TOKEN'), 'o nome da variável fica, para se saber o que repor');
  assert.equal(redactSecrets('nothing secret here'), 'nothing secret here');
  assert.equal(redactSecrets('Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456'), 'Authorization: Bearer [removed]');
});
