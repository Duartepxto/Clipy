import assert from 'node:assert/strict';
import { test } from 'node:test';
import { offerReady, offerServer, CATALOG } from '../../shared/apps.ts';
import { regOffer } from '../src/app-library.ts';

test('a oferta do catálogo vira um servidor com os teus valores', () => {
  const email = CATALOG.find((a) => a.id === 'email')!;
  const v = { user: 'ana@example.com', pass: 'x y', imap: 'imap.example.com', smtp: 'smtp.example.com' };
  assert.equal(offerReady(email, { user: 'a' }), false);
  assert.equal(offerReady(email, v), true);
  const s = offerServer(email, v, 'win32');
  assert.equal(s.type, 'stdio');
  if (s.type !== 'stdio') return;
  assert.deepEqual(s.args, ['/c', 'npx', '-y', 'mcp-mail-server']);
  assert.equal(s.env?.EMAIL_PASS, 'x y');
  assert.equal(s.env?.IMAP_HOST, 'imap.example.com');
});

test('servidores do registo: pacote npm e endereço remoto com cabeçalho', () => {
  const npm = regOffer({ name: 'io.github.ana/notes', description: 'Notes', packages: [{ registryType: 'npm', identifier: '@ana/notes-mcp', version: '1.2.0', environmentVariables: [{ name: 'NOTES_TOKEN', isRequired: true, isSecret: true }, { name: 'NOTES_DIR' }] }] })!;
  assert.equal(npm.run.type, 'npx');
  assert.equal(npm.fields[0].secret, true);
  assert.equal(npm.fields[1].optional, true);
  const s = offerServer(npm, { NOTES_TOKEN: 't' }, 'linux');
  assert.deepEqual(s.type === 'stdio' && s.args, ['-y', '@ana/notes-mcp@1.2.0']);
  assert.deepEqual(s.type === 'stdio' && s.env, { NOTES_TOKEN: 't' });

  const remote = regOffer({ name: 'com.example/crm', remotes: [{ type: 'streamable-http', url: 'https://mcp.example.com', headers: [{ name: 'Authorization', value: 'Bearer {api_key}', isSecret: true, isRequired: true, variables: { api_key: { isRequired: true, isSecret: true } } }] }] })!;
  const h = offerServer(remote, { api_key: 'k1' }, 'linux');
  assert.deepEqual(h.type === 'http' && h.headers, { Authorization: 'Bearer k1' });
  assert.equal(regOffer({ name: 'x/docker-only', packages: [{ registryType: 'oci', identifier: 'x' }] }), null);
});
