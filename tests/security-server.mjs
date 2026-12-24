import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';

test(
  'production HTTPS proxy, private settings and redacted download',
  { timeout: 20000 },
  async (t) => {
    const listener = createServer().listen(0, '127.0.0.1');
    await once(listener, 'listening');
    const port = listener.address().port;
    await new Promise((done) => listener.close(done));
    const dir = mkdtempSync(join(tmpdir(), 'zib-auth-'));
    const password = randomBytes(32).toString('hex');
    const origin = 'https://reader.example';
    const base = 'http://127.0.0.1:' + port;
    const child = spawn('bun', [resolve('build/index.js')], {
      cwd: dir,
      stdio: 'ignore',
      env: {
        PATH: process.env.PATH,
        HOST: '127.0.0.1',
        PORT: String(port),
        ORIGIN: origin,
        NODE_ENV: 'production',
        ZIB_PASSWORD: password,
        DATABASE_PATH: join(dir, 'test.db')
      }
    });
    t.after(async () => {
      if (child.exitCode === null && !child.signalCode) {
        const exit = once(child, 'exit');
        child.kill('SIGKILL');
        await exit;
      }
      rmSync(dir, { recursive: true, force: true });
    });
    for (let i = 0; i < 60; i++) {
      if (
        await fetch(base + '/api/health').then(
          (r) => r.ok,
          () => false
        )
      )
        break;
      await wait(100);
    }
    assert.equal((await fetch(base + '/api/settings')).status, 401);
    const form = await fetch(base + '/settings', { headers: { Accept: 'text/html' } });
    assert.match(await form.text(), /Sign in to ZiB/);
    const login = await fetch(base + '/login', {
      method: 'POST',
      headers: { origin },
      body: new URLSearchParams({ password }),
      redirect: 'manual'
    });
    assert.equal(login.status, 303);
    const setCookie = login.headers.get('set-cookie');
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax', '__Host-zib='])
      assert.ok(setCookie.includes(flag));
    const headers = { origin, cookie: setCookie.split(';')[0] };
    const credentials = {
      embeddingApiKey: 'test-embedding-secret',
      gptApiKey: 'test-gpt-secret',
      instapaperPassword: 'test-instapaper-secret'
    };
    const write = await fetch(base + '/api/settings', {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials)
    });
    assert.equal(write.status, 200);
    for (const response of [
      write,
      ...(await Promise.all(
        ['/settings', '/api/settings', '/api/backup?download=latest'].map((path) =>
          fetch(base + path, { headers })
        )
      ))
    ]) {
      assert.equal(response.status, 200);
      assert.match(response.headers.get('cache-control'), /no-store/);
      const bytes = Buffer.from(await response.arrayBuffer());
      for (const secret of Object.values(credentials)) assert.equal(bytes.includes(secret), false);
    }
    assert.equal(
      (await fetch(base + '/logout', { method: 'POST', headers, redirect: 'manual' })).status,
      303
    );
    assert.equal((await fetch(base + '/api/settings', { headers })).status, 401);
  }
);
