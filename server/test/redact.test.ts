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
