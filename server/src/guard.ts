// O travão do Clipy. A engine pergunta por cada ação e o Clipy responde logo: o trabalho normal
// segue, o que pesa (dinheiro, publicar, acessos, sistema, apagar fora da pasta) pede-te a decisão,
// e uma lista curta de comandos que destroem o computador nunca corre, em nenhum modo.
//
// Isto é uma rede para enganos e para texto malicioso que um agente leia; não é uma sandbox.
import { homedir } from 'node:os';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export type Verdict = { do: 'allow' } | { do: 'ask' | 'never'; why: string };
export interface GuardInput { tool: string; command?: string; input?: Record<string, unknown>; cwd: string }

const OK: Verdict = { do: 'allow' };

/** Texto que é só dados (mensagem de commit, echo sem redirecionar) não conta como comando. */
function withoutData(command: string): string {
  return command
    .replace(/(\s(?:-m|--message|--title|--body|--notes)[ =])("(?:[^"\\$`]|\\.)*"|'[^']*')/g, '$1""')
    .replace(/(^|[;&|]\s*)(?:echo|printf|Write-Output|Write-Host)\s+("(?:[^"\\$`]|\\.)*"|'[^']*')(?=\s*(?:$|[;&|]))/gi, '$1echo ""');
}

const ROOTS = String.raw`(?:"|')?(?:/|/\*|~/?|~/\*|\$HOME/?|\$\{HOME\}/?|%USERPROFILE%\\?|\$env:USERPROFILE\\?|[a-z]:[\\/]?\*?|/[a-z]/?|[a-z]:[\\/](?:windows|users|program files)(?:[\\/][^\s"']*)?|/(?:etc|usr|bin|lib|boot|var|home|System|Library|Users)/?)(?:"|')?(?=\s|$|[;&|])`;
const NEVER: [RegExp, string][] = [
  [new RegExp(String.raw`\brm\s+(?:-[a-z-]+\s+)*(?:-[a-z]*[rf][a-z]*|--recursive|--force)\s+(?:-[a-z-]+\s+)*(?:--\s+)?${ROOTS}`, 'i'), 'it would delete the whole disk, your user folder or a system folder'],
  [new RegExp(String.raw`\b(?:remove-item|ri|rd|rmdir|del|erase)\b(?=[^;&|\n]*(?:-r(?:ecurse)?\b|/s\b))[^;&|\n]*?\s${ROOTS}`, 'i'), 'it would delete the whole disk, your user folder or a system folder'],
  [/(?:^|[;&|]\s*|\bsudo\s+)(?:mkfs(?:\.\w+)?|diskpart|format(?:\.com)?\s+[a-z](?=:)|Format-Volume|Clear-Disk|Initialize-Disk)\b/im, 'it would erase a disk'],
  [/\bdd\b[^;&|\n]*\bof=\/dev\/(?:sd|hd|nvme|disk|vd|mmcblk)/i, 'it would overwrite a disk'],
  [/>\s*\/dev\/(?:sd|hd|nvme|disk|vd)\w*/i, 'it would overwrite a disk'],
  [/:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, 'it would freeze the computer'],
  [/\bvssadmin\b[^;&|\n]*\bdelete\b|\bwbadmin\b[^;&|\n]*\bdelete\b|\bbcdedit\b/i, 'it would remove the computer’s recovery options'],
];

const ASK: [RegExp, string][] = [
  [/\b(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)\b[^;\n]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\b(?:iex|invoke-expression)\b|\b(?:bash|sh|zsh)\s+(?:-c\s+)?["']?(?:<\(|\$\()\s*(?:curl|wget)/i, 'it runs code straight from the internet'],
  [/\s-(?:e|ec|enc|encodedcommand)\s+[A-Za-z0-9+/=]{16,}|\bbase64\s+(?:-d|--decode|-D)\b[^\n]*\|\s*(?:ba|z)?sh\b/i, 'it runs hidden (encoded) code'],
  [/(?:^|[;&|(]\s*)(?:sudo|doas|runas|gsudo)\b|-Verb\s+RunAs/i, 'it asks for administrator rights'],
  [/\bgit\b[^;&|\n]*\bpush\b[^;&|\n]*(?:--force\b|--force-with-lease|\s-f\b|--delete|--mirror|\s\+\S)/i, 'it rewrites or deletes history on the remote'],
  [/\bgit\b[^;&|\n]*\bpush\b[^;&|\n]*(?:\s|:)(?:main|master|production|prod|release)(?=\s|$|["'])/i, 'it publishes to the main branch'],
  [/\b(?:npm|pnpm|yarn|bun)\s+publish\b|\bcargo\s+publish\b|\btwine\s+upload\b|\bgem\s+push\b|\bdocker\s+push\b/i, 'it publishes a package'],
  [/\bwrangler\b[^;&|\n]*\b(?:deploy|publish|delete)\b|\bvercel\b(?:[^;&|\n]*--prod|\s*$|\s+(?:deploy|rm|remove)\b)|\bnetlify\s+deploy\b[^;&|\n]*--prod|\bfirebase\s+deploy\b|\bfly(?:ctl)?\s+(?:deploy|destroy)\b|\bheroku\b|\beas\s+submit\b/i, 'it puts something online'],
  [/\bgh\s+(?:release\s+(?:create|delete|edit|upload)|pr\s+merge|repo\s+(?:delete|create|edit|archive|rename)|secret|auth|api\b[^;&|\n]*(?:-X|--method)\s*(?:POST|PUT|PATCH|DELETE)|workflow\s+run)\b/i, 'it changes something on GitHub that others can see'],
  [/\bterraform\s+(?:apply|destroy)\b|\bpulumi\s+(?:up|destroy)\b|\bkubectl\s+(?:delete|apply|scale|drain)\b|\baws\b[^;&|\n]*\b(?:delete|terminate|rm|put|create)\S*|\b(?:gcloud|az)\b[^;&|\n]*\b(?:delete|create|deploy)\b/i, 'it changes cloud infrastructure'],
  [/\bdrop\s+(?:database|schema|table)\b|\btruncate\s+table\b|\b(?:prisma\s+migrate\s+reset|db:drop|db:reset|flushall|dropDatabase)\b/i, 'it deletes a database'],
  [/\breg(?:\.exe)?\s+(?:add|delete|import)\b|\b(?:Set|New|Remove)-ItemProperty\b[^;&|\n]*HK(?:LM|CU)|\bSet-ExecutionPolicy\b|\bnetsh\b|\b(?:Set|Add)-MpPreference\b|\bNew-NetFirewallRule\b|\bschtasks\b[^;&|\n]*\/(?:create|delete|change)|\bRegister-ScheduledTask\b|\bcrontab\s+(?!-l)|\b(?:sc(?:\.exe)?\s+(?:create|delete|config)|systemctl\s+(?:enable|disable|mask)|launchctl\s+load)\b|\bchmod\s+(?:-R\s+)?777\b/i, 'it changes system or security settings'],
  [/(?:^|[;&|(]\s*)(?:shutdown|reboot|halt|poweroff|Restart-Computer|Stop-Computer|logoff)\b/i, 'it turns the computer off'],
  [/\b(?:winget|choco|scoop)\s+(?:install|uninstall|upgrade|remove)\b|\bbrew\s+(?:install|uninstall|upgrade)\b|\bapt(?:-get)?\s+(?:install|remove|purge)\b|\bmsiexec\b|\b(?:npm|pnpm|bun)\s+(?:i|install|add)\b[^;&|\n]*(?:\s-g\b|--global)|\byarn\s+global\s+add\b/i, 'it installs or removes software on the computer'],
  [/(?:[\\/]|~|\s|["'])\.ssh[\\/](?!config\b|known_hosts\b)|\bid_(?:rsa|ed25519|ecdsa)\b(?!\.pub)|\.aws[\\/]credentials|\.git-credentials|\.claude[\\/]\.credentials|\.codex[\\/]auth\.json|\.clipy[\\/](?:keys|logins|state)|[\\/](?:Login Data|Cookies)\b|\bcmdkey\b|\bsecurity\s+(?:find|dump)-/i, 'it reads your passwords, keys or sign-ins'],
  [/\b(?:taskkill|Stop-Process|killall|pkill)\b[^;&|\n]*(?:\/im|-Name|\bnode\b|\bchrome\b|\bexplorer\b|\bclaude\b|\bclipy\b)/i, 'it closes programs it may not have opened'],
];

/** Definições que mandam nas próprias autorizações de um agente. */
const AGENT_SETTINGS = /(?:^|[\\/])(?:\.claude[\\/](?:settings(?:\.local)?\.json|hooks[\\/])|\.mcp\.json$|\.codex[\\/](?:config\.toml|auth\.json)|opencode\.jsonc?$|\.git[\\/](?:hooks[\\/]|config$)|\.clipy[\\/](?:keys|state|logins))/i;
const SECRET_FILE = /(?:^|[\\/])(?:\.ssh[\\/](?!config$|known_hosts$)|\.aws[\\/]credentials|\.git-credentials$|\.claude[\\/]\.credentials\.json$|\.codex[\\/]auth\.json$|\.clipy[\\/](?:keys|logins|state)\S*)/i;

const within = (dir: string, path: string) => { const r = relative(dir, path); return r === '' || (!r.startsWith(`..${sep}`) && r !== '..' && !isAbsolute(r)); };
/** `/c/x` do Git Bash e `~` para um caminho do sistema. */
function native(p: string): string {
  const home = p.replace(/^(?:~|\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=[\\/]|$)/i, () => homedir());
  return process.platform === 'win32' ? home.replace(/^\/([a-z])(?=\/|$)/i, '$1:') : home;
}

/** Apagar em bloco fora da pasta do trabalho (dentro dela há ramos e pontos de restauro). */
function deletesOutside(command: string, cwd: string): boolean {
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    const m = /(?:^|\s)(?:rm|rmdir|rd|del|erase|remove-item|ri)\s+(.*)$/i.exec(part.trim());
    if (!m) continue;
    for (const raw of m[1].match(/"[^"]*"|'[^']*'|\S+/g) || []) {
      const arg = raw.replace(/^["']|["']$/g, '');
      if (!arg || /^-|^\/[a-z]$/i.test(arg) || !/[\\/~$%]|^\.\.$/.test(arg)) continue;
      const path = native(arg);
      if (/[$%`]/.test(path)) return true; // não dá para saber o que é
      const full = resolve(cwd, path.replace(/[*?].*$/, ''));
      if (!within(cwd, full) && !/[\\/](?:temp|tmp)[\\/]/i.test(full + sep)) return true;
    }
  }
  return false;
}

const own = (tool: string) => /^(?:mcp__)?clipy(?:_|$)/i.test(tool) || /^mcp__clipy/i.test(tool);

export function guard(g: GuardInput): Verdict {
  const command = (g.command ?? (typeof g.input?.command === 'string' ? g.input.command : '')).trim();
  if (command) {
    const text = withoutData(command);
    for (const [re, why] of NEVER) if (re.test(text)) return { do: 'never', why };
    for (const [re, why] of ASK) if (re.test(text)) return { do: 'ask', why };
    if (deletesOutside(text, g.cwd)) return { do: 'ask', why: 'it deletes something outside the folder it works in' };
    if (/(?:>|\btee\b|\bcp\b|\bmv\b|Set-Content|Out-File|Copy-Item|Move-Item)[^;&|\n]*(?:\.claude[\\/](?:settings|hooks)|\.codex[\\/]config|\.git[\\/]hooks)/i.test(text)) return { do: 'ask', why: 'it changes the rules agents run under' };
    return OK;
  }
  const paths = ['file_path', 'path', 'notebook_path'].map((k) => g.input?.[k]).filter((v): v is string => typeof v === 'string');
  if (/(?:edit|write|patch)/i.test(g.tool)) {
    if (paths.some((p) => AGENT_SETTINGS.test(p))) return { do: 'ask', why: 'it changes the rules agents run under' };
    return OK;
  }
  if (paths.some((p) => SECRET_FILE.test(p))) return { do: 'ask', why: 'it reads your passwords, keys or sign-ins' };
  if (/^mcp__/i.test(g.tool) && !own(g.tool)) {
    const name = g.tool.split('__').slice(2).join('__');
    const words = name.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z]+/);
    const has = (...w: string[]) => words.some((x) => w.includes(x));
    if (has('pay', 'payment', 'purchase', 'buy', 'checkout', 'charge', 'refund', 'transfer', 'subscribe', 'order')) return { do: 'ask', why: 'it involves money' };
    if (has('send', 'reply', 'publish', 'post', 'tweet', 'invite', 'forward')) return { do: 'ask', why: 'it sends or publishes something to other people' };
    if (has('delete', 'remove', 'destroy', 'drop', 'trash', 'purge', 'archive', 'merge')) return { do: 'ask', why: 'it removes or closes something in another app' };
  }
  return OK;
}
