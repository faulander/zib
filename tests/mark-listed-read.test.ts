import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markListedRead } from '../src/lib/components/articles/mark-listed-read';

test('folder marking times out without replaying the write and allows another click', async () => {
  const original = globalThis.fetch;
  const calls: unknown[] = [];
  const folder = { folder_id: 7, older_than: 'all' };
  try {
    globalThis.fetch = Object.assign(async (_url: RequestInfo | URL, init?: RequestInit) => {
      calls.push(JSON.parse(String(init?.body)));
      if (calls.length === 1) {
        const signal = init!.signal!;
        return new Promise<Response>((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        });
      }
      return Response.json({ marked_count: 30 });
    }, original);
    await assert.rejects(markListedRead([folder], 10), { name: 'TimeoutError' });
    assert.deepEqual(calls, [folder]);
    assert.equal(await markListedRead([folder]), 30);
    assert.deepEqual(calls, [folder, folder]);
  } finally {
    globalThis.fetch = original;
  }
});
