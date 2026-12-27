import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const home = mkdtempSync(join(tmpdir(), 'clipy-team-notes-'));
process.env.CLIPY_HOME = home;
after(() => rmSync(home, { recursive: true, force: true }));

test('as notas da equipa guardam-se e chegam ao prompt de cada membro', async () => {
  const { readTeamNotes, teamPrompt, writeTeamNotes } = await import('../src/memory.ts');
  const { db } = await import('../src/store.ts');
  const team = { id: 'tm_notes', name: 'Launch', color: '#fff', chiefId: null };
  db.teams.push(team as never);
  writeTeamNotes(team, 'Nothing ships after Thursday.');
  assert.equal(readTeamNotes(team), 'Nothing ships after Thursday.');
  assert.match(teamPrompt({ id: 'a1', teamId: team.id } as never), /Nothing ships after Thursday\./);
});
