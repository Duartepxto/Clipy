import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import type { McpServer } from '../../shared/types.ts';
import { HOME } from './store.ts';
import { which } from './util.ts';

export function agentBrowser(agentId: string): McpServer | null {
  const launcher = which('agent-browser');
  if (!launcher) return null;
  let command = launcher;
  if (process.platform === 'win32' && /\.(bat|cmd)$/i.test(launcher)) {
    command = join(dirname(launcher), 'node_modules', 'agent-browser', 'bin', 'agent-browser-win32-' + process.arch + '.exe');
    if (!existsSync(command)) return null;
  }
  const session = 'clipy-' + createHash('sha256').update(agentId).digest('hex').slice(0, 24);
  const env: Record<string, string> = {
    AGENT_BROWSER_SESSION: session,
    AGENT_BROWSER_PROFILE: join(HOME, 'browsers', session),
    AGENT_BROWSER_HEADED: '1',
    AGENT_BROWSER_NO_WEBMCP: '1',
  };
  if (process.platform === 'win32') {
    const chrome = join(process.env.ProgramFiles || 'C:/Program Files', 'Google/Chrome/Application/chrome.exe');
    if (existsSync(chrome)) env.AGENT_BROWSER_EXECUTABLE_PATH = chrome;
  }
  return { type: 'stdio', name: 'clipy_browser', command, args: ['mcp', '--tools', 'core', '--no-webmcp'], env };
}
