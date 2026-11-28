import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  collectRevision, makeVault, markHead, openVault, readHead, readLocalState, readRevisions,
  replicaProjects, restoreRevision, workspaceProjects, writeRevision,
} from '../../desktop/sync-vault.mjs';

test('sync recreates agent paths and chats on the other PC, then brings work back', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'clipy-sync-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, 'laptop');
  const data = join(source, 'data');
  const project = join(source, 'Fórmula 1');
  const cloud = join(root, 'cloud');
  await Promise.all([mkdir(join(data, 'threads'), { recursive: true }), mkdir(project, { recursive: true }), mkdir(cloud)]);
  const file = join(project, 'results.txt');
  await writeFile(file, 'Laptop: race strategy');
  const archiveBytes = Buffer.from('08000000000000000000000000434c495059ff', 'hex');
  await writeFile(join(project, 'app-codex.asar'), archiveBytes);
  await writeFile(join(project, '.env'), 'SECRET=test-value');
  await writeFile(join(data, 'keys.json'), '{"OPENAI_API_KEY":"device-only"}');
  await writeFile(join(data, 'state.json'), JSON.stringify({
    profile: { name: 'Test', onboarded: true },
    agents: [{ id: 'agent', cwd: project, name: 'Engineer', instructions: 'Check tyre wear', mcpServers: [{ name: 'private', command: 'local-only' }] }],
    threads: [{ id: 'race', agentId: 'agent', engineSessionId: 'codex:local-id', title: 'Race' }],
    artifacts: [{ path: file }], settings: { fontSize: 16, phoneAccess: true }, devices: [{ tokenHash: 'local-only' }],
  }));
  const history = join(data, 'threads', 'race.jsonl');
  await writeFile(history, JSON.stringify({ id: 'm1', kind: 'user', text: 'Check the race data', files: [file] }) + '\n');

  const vault = await makeVault(cloud, 'Race.clipy');
  const sourceCopy = { home: data, projects: [{ name: 'Fórmula 1', source: project }] };
  const first = await writeRevision(vault, await collectRevision(vault, sourceCopy, { write: true }), [], 'Laptop');
  assert.equal((await readRevisions(vault)).heads[0].id, first.id);
  const ciphertext = await readFile(join(vault.folder, 'revisions', first.id + '.clipy'));
  assert.equal(ciphertext.includes(Buffer.from('Fórmula 1')), false);
  await assert.rejects(openVault(vault.folder, 'B'.repeat(43)), /does not open/);

  const fixed = join(root, 'desktop', 'workspace');
  const connected = await openVault(vault.folder, vault.key.toString('base64url'));
  await restoreRevision(connected, first, fixed);
  const desktopProject = join(fixed, 'projects', 'Fórmula 1');
  const desktopState = await readLocalState(join(fixed, 'data'));
  assert.deepEqual(await readFile(join(desktopProject, 'app-codex.asar')), archiveBytes);
  assert.equal(desktopState.agents[0].cwd, desktopProject);
  assert.equal(desktopState.agents[0].instructions, 'Check tyre wear');
  assert.equal(desktopState.agents[0].mcpServers, undefined);
  assert.equal(desktopState.settings.fontSize, 16);
  assert.equal(desktopState.settings.phoneAccess, undefined);
  assert.deepEqual(desktopState.devices, []);
  assert.equal(desktopState.threads[0].engineSessionId, null);
  assert.equal(desktopState.threads[0].portableContext, true);
  assert.equal(desktopState.artifacts[0].path, join(desktopProject, 'results.txt'));
  await assert.rejects(readFile(join(desktopProject, '.env')), { code: 'ENOENT' });
  await assert.rejects(readFile(join(fixed, 'data', 'keys.json')), { code: 'ENOENT' });
  const localSource = { home: join(fixed, 'data'), projects: await replicaProjects(fixed) };
  assert.equal((await collectRevision(connected, localSource)).fingerprint, (await readHead(fixed)).baseline);

  // The desktop edits the restored local directory with no laptop process running.
  await writeFile(join(desktopProject, 'results.txt'), 'Desktop: revised strategy');
  await writeFile(join(fixed, 'data', 'threads', 'new.jsonl'), '{"id":"m2","kind":"text","text":"Desktop response"}\n');
  const second = await writeRevision(connected, await collectRevision(connected, localSource, { write: true }), [first.id], 'Desktop');
  await markHead(fixed, second);
  const laptopReplica = join(root, 'laptop-replica');
  await restoreRevision(vault, (await readRevisions(vault)).heads[0], laptopReplica);
  assert.equal(await readFile(join(laptopReplica, 'projects', 'Fórmula 1', 'results.txt'), 'utf8'), 'Desktop: revised strategy');
  assert.match(await readFile(join(laptopReplica, 'data', 'threads', 'new.jsonl'), 'utf8'), /Desktop response/);
  const laptopEnv = join(laptopReplica, 'projects', 'Fórmula 1', '.env');
  await writeFile(laptopEnv, 'LAPTOP_ONLY=1');
  await restoreRevision(vault, second, laptopReplica);
  assert.equal(await readFile(laptopEnv, 'utf8'), 'LAPTOP_ONLY=1');

  // A concurrent publish from the earlier base remains visible as a second head.
  const fork = await writeRevision(vault, await collectRevision(vault, sourceCopy, { write: true }), [first.id], 'Laptop');
  const forked = await readRevisions(vault);
  assert.deepEqual(new Set(forked.heads.map((version) => version.id)), new Set([second.id, fork.id]));

  const anyChunk = first.entries.find((entry) => entry.path === 'projects/Fórmula 1/results.txt').chunks[0];
  const encryptedPath = join(vault.folder, 'objects', anyChunk.slice(0, 2), anyChunk + '.clipy');
  await rename(encryptedPath, encryptedPath + '.pending');
  await assert.rejects(restoreRevision(vault, first, fixed));
  assert.equal(await readFile(join(desktopProject, 'results.txt'), 'utf8'), 'Desktop: revised strategy');
  assert.equal((await readHead(fixed)).id, second.id);
  assert.ok(!(await readdir(join(root, 'desktop'))).some((name) => name.includes('.staging-')));
});

test('discovers every agent project while sharing nested folders and keeping machine data out', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'clipy-auto-projects-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const projectsHome = join(root, 'Clipy');
  const nested = join(projectsHome, 'Fórmula 1');
  const external = join(root, 'External project');
  const accountData = join(root, 'account');
  const cloud = join(root, 'cloud');
  const missing = join(root, 'missing');
  await Promise.all([mkdir(nested, { recursive: true }), mkdir(external), mkdir(accountData), mkdir(cloud)]);
  const state = {
    profile: { onboarded: true },
    agents: [nested, external, nested, accountData, missing].map((cwd, index) => ({ id: 'agent' + index, cwd })),
    threads: [], artifacts: [], settings: {}, devices: [],
  };
  await writeFile(join(nested, 'race.txt'), 'Fórmula 1');
  await writeFile(join(external, 'portfolio.txt'), 'Portfolio');
  await writeFile(join(accountData, 'state.json'), JSON.stringify(state));
  const { projects, unavailable } = await workspaceProjects({
    state, projectsHome, protectedFolders: [accountData, cloud],
  });
  assert.deepEqual(new Set(projects.map((project) => project.name)), new Set(['Clipy', 'External project']));
  assert.deepEqual(new Set(unavailable), new Set([accountData, missing]));

  const vault = await makeVault(cloud, 'Auto.clipy');
  const manifest = await collectRevision(vault, { home: accountData, projects }, { write: true });
  const revision = await writeRevision(vault, manifest, [], 'Laptop');
  const desktop = join(root, 'Desktop replica');
  await restoreRevision(vault, revision, desktop);
  const replica = await readLocalState(join(desktop, 'data'));
  assert.equal(replica.agents[0].cwd, replica.agents[2].cwd);
  assert.equal(await readFile(join(replica.agents[0].cwd, 'race.txt'), 'utf8'), 'Fórmula 1');
  assert.equal(await readFile(join(replica.agents[1].cwd, 'portfolio.txt'), 'utf8'), 'Portfolio');
  assert.equal(replica.agents[3].cwd, join(desktop, 'projects', 'Agents', 'agent3'));
});
