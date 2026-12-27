// Compila a app Android (android/) e põe a APK onde o computador a serve ao telemóvel
// (phone/public/clipy.apk → http://<computador>:8878/clipy.apk).
// Usa o Java que vem com o Android Studio quando não há JAVA_HOME.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, writeFileSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dir = join(root, 'android');
const win = platform() === 'win32';
const env = { ...process.env };

if (!env.JAVA_HOME) {
  const guesses = win
    ? ['C:\\Program Files\\Android\\Android Studio\\jbr']
    : ['/Applications/Android Studio.app/Contents/jbr/Contents/Home', join(homedir(), 'android-studio/jbr')];
  const hit = guesses.find((g) => existsSync(g));
  if (!hit) { console.error('Não encontrei Java. Instala o Android Studio ou define JAVA_HOME.'); process.exit(1); }
  env.JAVA_HOME = hit;
}
const sdk = env.ANDROID_HOME || env.ANDROID_SDK_ROOT || (win ? join(env.LOCALAPPDATA || '', 'Android', 'Sdk') : join(homedir(), platform() === 'darwin' ? 'Library/Android/sdk' : 'Android/Sdk'));
if (!existsSync(join(dir, 'local.properties'))) writeFileSync(join(dir, 'local.properties'), `sdk.dir=${sdk.replace(/\\/g, '/')}\n`);

const gradleArgs = ['assembleRelease', '--console=plain', '-q'];
execFileSync(win ? 'cmd.exe' : './gradlew', win ? ['/d', '/c', join(dir, 'gradlew.bat'), ...gradleArgs] : gradleArgs,
  { cwd: dir, env, stdio: 'inherit' });
const apk = join(dir, 'app/build/outputs/apk/release/app-release.apk');
copyFileSync(apk, join(root, 'phone/public/clipy.apk'));
console.log('APK pronta: phone/public/clipy.apk');
