// Publica o site no GitHub Pages (repositório público Duartepxto/clipy-site),
// com a APK e a página de instalação Android. O código continua privado.
//   node scripts/publish-site.mjs            → só o site e a APK
//   node scripts/publish-site.mjs --release   → também copia os instaladores da última release
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const REPO = 'Duartepxto/clipy-site';
const sh = (cmd, args, cwd = root) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], shell: process.platform === 'win32' && (cmd === 'pnpm' || cmd === 'xcopy') }).toString().trim();
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;

// 1. o repositório público e o Pages
try { sh('gh', ['repo', 'view', REPO, '--json', 'name']); } catch {
  sh('gh', ['repo', 'create', REPO, '--public', '--description', 'Clipy: site e transferências (o código está noutro repositório)', '--homepage', 'https://duartepxto.github.io/clipy-site/']);
}

if (process.argv.includes('--release')) sh(process.execPath, [join(root, 'scripts', 'publish-release.mjs')]);

// 2. o site
sh('pnpm', ['--filter', 'site', 'build']);
const dist = join(root, 'site', 'dist');
const apk = join(root, 'phone', 'public', 'clipy.apk');
if (!existsSync(apk)) throw new Error('Falta phone/public/clipy.apk: corre primeiro `pnpm android`.');
copyFileSync(apk, join(dist, 'clipy.apk'));
writeFileSync(join(dist, 'version.json'), JSON.stringify({ version, apkBytes: statSync(apk).size, at: new Date().toISOString() }));
writeFileSync(join(dist, '.nojekyll'), '');

// 3. empurra o site como um único commit (o histórico do site não interessa)
const tmp = mkdtempSync(join(tmpdir(), 'clipy-site-'));
sh('git', ['clone', '--depth', '1', `https://github.com/${REPO}.git`, tmp]);
for (const f of sh('git', ['ls-files'], tmp).split('\n').filter(Boolean)) rmSync(join(tmp, f), { force: true });
sh(process.platform === 'win32' ? 'xcopy' : 'cp', process.platform === 'win32' ? [dist, tmp, '/E', '/I', '/Y', '/Q'] : ['-R', `${dist}/.`, tmp]);
writeFileSync(join(tmp, 'README.md'), `# Clipy — site\n\nO site do [Clipy](https://duartepxto.github.io/clipy-site/) e as transferências.\nGerado por \`scripts/publish-site.mjs\`; não edites à mão.\n`);
sh('git', ['add', '-A'], tmp);
try { sh('git', ['commit', '-q', '-m', `site ${version}`], tmp); } catch { console.log('Sem alterações no site.'); }
sh('git', ['branch', '-M', 'main'], tmp);
sh('git', ['push', '-q', 'origin', 'main'], tmp);
rmSync(tmp, { recursive: true, force: true });

try { sh('gh', ['api', '-X', 'POST', `repos/${REPO}/pages`, '-f', 'source[branch]=main', '-f', 'source[path]=/']); } catch { /* já ativo */ }

console.log('Site → https://duartepxto.github.io/clipy-site/');
