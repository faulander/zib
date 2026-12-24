import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { RequestEvent } from '@sveltejs/kit';

const sessions = new Map<string, number>();
const lifetime = 7 * 86400;
const buckets = new Map<string, { started: number; count: number }>();

// One account per installation. Share quotas across its sessions and IPs.
function limited(name: string, limit: number) {
  const now = Date.now();
  let bucket = buckets.get(name);
  if (!bucket || now - bucket.started >= 60000) {
    bucket = { started: now, count: 0 };
    buckets.set(name, bucket);
  }
  return ++bucket.count > limit;
}

function deny(status: number, reason: string) {
  if (!limited('logs', 30)) console.warn(JSON.stringify({ event: 'security', status, reason }));
  return Response.json(
    { error: reason },
    { status, headers: status === 429 ? { 'Retry-After': '60' } : {} }
  );
}

function loginPage(error = false) {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign in · ZiB</title>
  <style>body{background:#1e1e2e;color:#cdd6f4;font:1rem system-ui;display:grid;place-items:center;min-height:95vh}
  form{display:grid;gap:1rem;width:min(21rem,82vw);padding:2rem;background:#252537;border-radius:1rem}
  h1{font-size:1.35rem;margin:0}input,button{padding:.8rem;border-radius:.5rem;border:1px solid #74748c;font:inherit}
  input{background:#181825;color:inherit}button{background:#cba6f7;color:#181825;cursor:pointer}</style>
  <form method="post" action="/login"><h1>Sign in to ZiB</h1>
  ${error ? '<span role="alert">Incorrect password.</span>' : ''}
  <label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" required>
  <button>Sign in</button></form></html>`,
    { status: error ? 401 : 200, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

function digest(value: string) {
  return createHash('sha256').update(value).digest();
}

export async function authorize(event: RequestEvent, dev: boolean): Promise<Response | undefined> {
  const { request, url, cookies } = event;
  const path = url.pathname;
  const write = !['GET', 'HEAD'].includes(request.method);
  if (!write && path === '/api/health') return;
  const origin = dev ? url.origin : process.env.ORIGIN;
  const password = process.env.ZIB_PASSWORD;
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!origin || origin !== url.origin || (!local && url.protocol !== 'https:'))
    return deny(503, 'Configure a secure ZiB origin');
  if (write && request.headers.get('origin') !== origin) return deny(403, 'Invalid origin');

  const secure = url.protocol === 'https:';
  const name = secure ? '__Host-zib' : 'zib-session';
  const options = { path: '/', httpOnly: true, secure, sameSite: 'lax' as const };
  const token = cookies.get(name) || '';
  if (!(dev && local && !password)) {
    if (!password || password.length < 24) return deny(503, 'Configure ZIB_PASSWORD');
    if (path === '/login' && request.method === 'POST') {
      if (limited('login', 10)) return deny(429, 'Too many sign-in attempts');
      if (
        request.headers.get('content-type')?.split(';')[0] !==
          'application/x-www-form-urlencoded' ||
        Number(request.headers.get('content-length') ?? Infinity) > 4096
      )
        return deny(400, 'Invalid login form');
      const value = new URLSearchParams(await request.text()).get('password') || '';
      if (!timingSafeEqual(digest(value), digest(password))) {
        console.warn('Security: failed sign-in');
        return loginPage(true);
      }
      for (const [id, expiry] of sessions) if (expiry <= Date.now()) sessions.delete(id);
      sessions.delete(token);
      if (sessions.size >= 64) sessions.delete(sessions.keys().next().value!);
      const id = randomBytes(32).toString('hex');
      sessions.set(id, Date.now() + lifetime * 1000);
      const cookie = cookies.serialize(name, id, { ...options, maxAge: lifetime });
      console.info('Security: signed in');
      return new Response(null, { status: 303, headers: { location: '/', 'Set-Cookie': cookie } });
    }
    if ((sessions.get(token) ?? 0) <= Date.now()) {
      if (
        !write &&
        request.headers.get('accept')?.includes('text/html') &&
        !path.startsWith('/api/')
      )
        return loginPage();
      return deny(401, 'Sign in to ZiB');
    }
  }
  if (path === '/logout' && request.method === 'POST') {
    sessions.delete(token);
    const cookie = cookies.serialize(name, '', { ...options, maxAge: 0 });
    return new Response(null, {
      status: 303,
      headers: { location: '/', 'Set-Cookie': cookie, 'Clear-Site-Data': '"cache"' }
    });
  }
  if (path.startsWith('/api/')) {
    if (limited('api', 600)) return deny(429, 'API request limit reached');
    if (
      /^\/api\/(backup|import|export)(\/|$)/.test(path) &&
      (write || url.searchParams.has('download') || path.startsWith('/api/export')) &&
      limited('bulk', 6)
    )
      return deny(429, 'Transfer limit reached');
    if (
      write &&
      /^\/api\/(refresh|embeddings|grouping|excerpts|filters|repeats|settings)(\/|$)/.test(path) &&
      limited('jobs', 30)
    )
      return deny(429, 'Job request limit reached');
  }
}

export function harden(response: Response) {
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  headers.set('Referrer-Policy', 'same-origin');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  headers.append(
    'Content-Security-Policy',
    "base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'"
  );
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
