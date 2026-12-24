import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RequestEvent } from '@sveltejs/kit';
import { authorize, harden } from '../src/lib/server/security';

process.env.DATABASE_PATH = ':memory:';
const origin = 'https://reader.example';
process.env.ORIGIN = origin;
const { checkBudget, monthlyBudget, recordUsage, usageSummary } =
  await import('../src/lib/server/event-costs');
const { setSetting, setGptKey, getAllSettings } = await import('../src/lib/server/settings');

test('login, origin, quotas, expiry on sign out and protected responses', async () => {
  let token = '';
  const call = (path: string, body?: string, source = origin) => {
    const url = new URL(path, origin);
    const request = new Request(url, {
      method: body === undefined ? 'GET' : 'POST',
      body,
      headers: {
        origin: source,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': String(body?.length ?? 0)
      }
    });
    const cookies = {
      get: () => token,
      serialize: (name: string, value: string) => name + '=' + value
    };
    return authorize({ request, url, cookies } as unknown as RequestEvent, false);
  };
  delete process.env.ZIB_PASSWORD;
  assert.equal((await call('/api/settings'))?.status, 503);
  assert.equal(await call('/api/health'), undefined);
  process.env.ZIB_PASSWORD = 'only-for-this-isolated-unit-test';
  assert.equal((await call('/api/settings'))?.status, 401);
  assert.equal((await call('/login', 'password=wrong'))?.status, 401);
  const login = await call('/login', 'password=' + process.env.ZIB_PASSWORD);
  assert.equal(login?.status, 303);
  token = login!.headers.get('set-cookie')!.split('=')[1];
  assert.ok(token);
  assert.equal(await call('/api/settings'), undefined);
  assert.equal((await call('/api/settings', '', 'https://other.example'))?.status, 403);
  for (let i = 0; i < 6; i++) assert.equal(await call('/api/backup?download=latest'), undefined);
  assert.equal((await call('/api/backup?download=latest'))?.status, 429);
  assert.equal((await call('/logout', ''))?.status, 303);
  assert.equal((await call('/api/settings'))?.status, 401);
  assert.match(harden(new Response('')).headers.get('cache-control')!, /no-store/);
});

test('settings never return existing credentials', () => {
  setGptKey('private-gpt');
  setSetting('embeddingApiKey', 'private-embedding');
  setSetting('instapaperPassword', 'private-password');
  assert.doesNotMatch(JSON.stringify(getAllSettings()), /private-/);
  assert.equal(getAllSettings().embeddingKeyConfigured, true);
});

test('budget counts direct embeddings and GPT separately from grouping totals', () => {
  process.env.ZIB_MONTHLY_USD = '0.02';
  assert.throws(() => checkBudget('no-price'));
  checkBudget('text-embedding-3-small', true);
  recordUsage('embeddings:test', 'text-embedding-3-small', 1000000, 0, 0);
  assert.equal(monthlyBudget().spent, 0.02);
  assert.equal(usageSummary().month.requests, 0);
  assert.throws(() => checkBudget('gpt-5.4-mini'));
  process.env.ZIB_MONTHLY_USD = '1';
  checkBudget('gpt-5.4-mini');
  recordUsage('topics:test', 'unknown', 1, 0, 0);
  assert.equal(monthlyBudget().blocked, true);
  delete process.env.ZIB_MONTHLY_USD;
  checkBudget('unknown');
});
