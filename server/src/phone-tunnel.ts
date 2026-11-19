import { spawn } from 'node:child_process';
import { createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';
import { isAbsolute } from 'node:path';

const DEFAULT_PORT = 8879;
const TEAM = /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/;

export function phoneTunnelConfig() {
  const { CLIPY_PHONE_TUNNEL_URL: url, CLIPY_PHONE_ACCESS_TEAM: team, CLIPY_PHONE_ACCESS_AUD: audience,
    CLIPY_PHONE_CLOUDFLARED: executable, CLIPY_PHONE_TUNNEL_TOKEN_FILE: tokenFile } = process.env;
  if (![url, team, audience, executable, tokenFile].some(Boolean)) return null;
  const origin = url && URL.parse(url);
  const port = Number(process.env.CLIPY_PHONE_TUNNEL_PORT ?? DEFAULT_PORT);
  if (!origin || origin.origin !== url?.replace(/\/$/, '') || origin.protocol !== 'https:' || origin.port ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(origin.hostname) || !team || !TEAM.test(team) ||
      !audience || !/^[a-f0-9]{64}$/.test(audience) || !executable || !isAbsolute(executable) ||
      !tokenFile || !isAbsolute(tokenFile) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Check the Cloudflare Tunnel settings for phone access.');
  }
  return { origin, team, audience, executable, tokenFile, port };
}

type TunnelConfig = NonNullable<ReturnType<typeof phoneTunnelConfig>>;

export function accessVerifier({ team, audience }: Pick<TunnelConfig, 'team' | 'audience'>) {
  let keys = new Map<string, KeyObject>();
  let fetched = 0;
  let refreshing: Promise<void> | undefined;
  const refresh = () => refreshing ??= (async () => {
    fetched = Date.now();
    const response = await fetch(team + '/cdn-cgi/access/certs', { redirect: 'error', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('Access signing keys unavailable');
    const body = await response.json() as { keys: (JsonWebKey & { kid: string })[] };
    keys = new Map(body.keys.filter((key) => key.kty === 'RSA' && (!key.alg || key.alg === 'RS256'))
      .map((key) => [key.kid, createPublicKey({ key, format: 'jwk' })]));
  })().finally(() => { refreshing = undefined; });

  return async (assertion: string | string[] | undefined): Promise<{ subject: string; expiresAt: number } | null> => {
    if (typeof assertion !== 'string' || assertion.length > 8192) return null;
    const parts = assertion.split('.');
    if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
      const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
      const now = Date.now() / 1000;
      if (header.alg !== 'RS256' || typeof header.kid !== 'string' || claims.iss !== team ||
          !Array.isArray(claims.aud) || !claims.aud.includes(audience) || !Number.isSafeInteger(claims.exp) ||
          claims.exp <= now || (claims.nbf !== undefined && (!Number.isSafeInteger(claims.nbf) || claims.nbf > now)) ||
          typeof claims.sub !== 'string' || !claims.sub || typeof claims.email !== 'string' || !claims.email) return null;
      const age = Date.now() - fetched;
      if (age >= 3600_000 || (!keys.has(header.kid) && age >= 60_000)) await refresh();
      else if (refreshing) await refreshing;
      const key = keys.get(header.kid);
      if (claims.exp * 1000 <= Date.now() || !key || !verify('RSA-SHA256', Buffer.from(parts.slice(0, 2).join('.')), key, Buffer.from(parts[2], 'base64url'))) return null;
      return { subject: claims.sub, expiresAt: claims.exp * 1000 };
    } catch {
      return null;
    }
  };
}

export function runPhoneTunnel({ executable, tokenFile }: TunnelConfig) {
  const env = { ...process.env };
  delete env.TUNNEL_TOKEN;
  delete env.TUNNEL_TOKEN_FILE;
  const child = spawn(executable, ['tunnel', '--no-autoupdate', '--metrics', '127.0.0.1:0', 'run', '--token-file', tokenFile], {
    env, stdio: 'ignore', windowsHide: true,
  });
  const stop = () => { child.kill(); };
  process.once('exit', stop);
  child.once('close', () => process.off('exit', stop));
  return child;
}
