import { test, mock, expect } from 'bun:test';
import type { Article } from '../src/lib/types';
import { flattenGroups } from '../src/lib/server/similarity.ts';
import { READ_WRITE_HEADERS } from '../src/lib/client-version.ts';

const row = (id: number, is_read = false) => ({ id, is_read }) as Article;
const store = {
  articles: [] as Article[],
  updateArticleInList(id: number, updates: Partial<Article>) {
    this.articles = this.articles.map((a) => (a.id === id ? { ...a, ...updates } : a));
  }
};
mock.module('$lib/stores/app.svelte', () => ({ appStore: store }));
mock.module('$lib/client-version', () => ({ READ_WRITE_HEADERS }));
mock.module('svelte-sonner', () => ({ toast: { error: mock() } }));
const { markReadOnOpen, waitForOpenReads } =
  await import('../src/lib/components/articles/mark-read-on-open.ts');

test('opening a group marks its unread members together, including when opening a child', async () => {
  const original = globalThis.fetch;
  const requests: number[][] = [];
  const gate = Promise.withResolvers<void>();
  const events = new EventTarget();
  let counts = 0;
  events.addEventListener('reload-counts', () => counts++);
  Object.defineProperty(globalThis, 'window', { value: events, configurable: true });
  globalThis.fetch = Object.assign(
    async (url: unknown, init?: RequestInit) => {
      expect(url).toBe('/api/mark-read');
      expect(init?.headers).toEqual(READ_WRITE_HEADERS);
      expect(init?.method).toBe('POST');
      requests.push(JSON.parse(String(init?.body)).ids);
      await gate.promise;
      return Response.json({ success: true });
    },
    { preconnect: original.preconnect }
  );
  try {
    store.articles = flattenGroups([
      { main: row(1), similar: [row(2), row(3)] },
      { main: row(4), similar: [] }
    ]);
    markReadOnOpen(store.articles[0]);
    expect(requests).toEqual([[1, 2, 3]]);
    expect(store.articles[0].is_read).toBe(true);
    expect(store.articles[0].similar_unread_ids).toEqual([]);
    expect(store.articles[0].similar_ids).toEqual([2, 3]);
    expect(store.articles[1].is_read).toBe(false);
    markReadOnOpen(row(2));
    expect(requests.length).toBe(1);
    let ready = false;
    const closed = waitForOpenReads().then(() => {
      ready = true;
    });
    await Bun.sleep(1);
    expect(ready).toBe(false);
    gate.resolve();
    await closed;
    expect(counts).toBe(1);
    store.articles = flattenGroups([{ main: row(1, true), similar: [row(2, true), row(3)] }]);
    markReadOnOpen(row(2, true));
    await waitForOpenReads();
    expect(requests[1]).toEqual([3]);
    markReadOnOpen(row(4));
    await waitForOpenReads();
    expect(requests[2]).toEqual([4]);
  } finally {
    globalThis.fetch = original;
    Reflect.deleteProperty(globalThis, 'window');
    mock.restore();
  }
});
