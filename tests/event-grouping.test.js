import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';
delete process.env.OPENAI_API_KEY;
const { usageSummary, saveRates, recordUsage } = await import('../src/lib/server/event-costs.ts');
const { getDb } = await import('../src/lib/server/db.ts');
const { getEventPage } = await import('../src/lib/server/event-page.ts');
const { processGrouping, eventStatus } = await import('../src/lib/server/event-job.ts');
const { getAllSettings, setSetting, setGptKey } = await import('../src/lib/server/settings.ts');
test('GPT grouping persists per model, honors filters and cursors and recovers after failure', async (t) => {
  const db = getDb();
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    db.close();
  });
  assert.equal(getAllSettings().groupingMethod, 'similarity');
  setGptKey('private-test-key');
  assert.ok(!JSON.stringify(getAllSettings()).includes('private-test-key'));
  const model = 'custom-model-id';
  setSetting('groupingMethod', 'gpt');
  setSetting('gptModel', model);
  db.run("INSERT INTO feeds(title,feed_url) VALUES ('A','a'),('B','b')");
  const insert = db.prepare(
    'INSERT INTO articles(feed_id,title,guid,published_at,rss_content) VALUES (?,?,?,?,?)'
  );
  const now = Date.now() - 60000;
  /** @param {number} id @param {string} title */
  const add = (id, title, feed = 1) =>
    insert.run(feed, title, String(id), new Date(now + id * 1000).toISOString(), '<p>Body</p>');
  add(1, 'Summit Paris starts');
  add(2, 'Separate');
  add(3, 'Paris Summit begins', 2);
  let calls = 0;
  globalThis.fetch = Object.assign(
    async (
      /** @type {string | URL | Request} */ url,
      /** @type {RequestInit | undefined} */ options
    ) => {
      calls++;
      assert.equal(url, 'https://api.openai.com/v1/responses');
      const body = JSON.parse(String(options?.body));
      assert.equal(body.model, model);
      assert.ok(!body.input.includes('<p>'));
      const matches = Object.fromEntries(
        Object.entries(JSON.parse(body.input)).map(([k, pair]) => [
          k,
          !JSON.stringify(pair).includes('Separate')
        ])
      );
      return Response.json({
        status: 'completed',
        output: [
          { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(matches) }] }
        ],
        usage: { input_tokens: 50, input_tokens_details: { cached_tokens: 10 }, output_tokens: 10 }
      });
    },
    { preconnect: realFetch.preconnect }
  );
  await processGrouping();
  assert.equal(eventStatus().error, '');
  assert.equal(calls, 1);
  await processGrouping();
  assert.equal(calls, 1);
  const [head] = getEventPage({ limit: 1 }, model);
  assert.equal(head.id, 3);
  assert.deepEqual(head.similar_ids, [1]);
  assert.deepEqual(head.similar_unread_ids, [1]);
  assert.deepEqual(
    getEventPage({ before_date: head.published_at ?? undefined, before_id: head.id }, model).map(
      (a) => a.id
    ),
    [2]
  );
  assert.deepEqual(
    getEventPage({ feed_id: 1 }, model).map((a) => a.id),
    [2, 1]
  );
  assert.equal(getEventPage({ search: 'Summit' }, model).length, 1);
  assert.equal(getEventPage({}, 'other').length, 3);
  db.run('UPDATE articles SET is_read=1 WHERE id=3');
  assert.deepEqual(
    getEventPage({ is_read: false }, model).map((a) => a.id),
    [2, 1]
  );
  add(4, 'Paris Summit outcomes');
  const ok = globalThis.fetch;
  globalThis.fetch = Object.assign(
    async () => Response.json({ error: { code: 'model_not_found' } }, { status: 404 }),
    { preconnect: realFetch.preconnect }
  );
  await processGrouping();
  assert.match(eventStatus().error, /model_not_found/);
  assert.equal(getEventPage({}, model)[0].similar_ids, undefined);
  globalThis.fetch = ok;
  await processGrouping();
  assert.deepEqual(getEventPage({}, model)[0].similar_ids, [3, 1]);
  assert.equal(calls, 2);
  assert.equal(usageSummary().total.unpriced, 2);
  saveRates(model, { input: 2, cached: 1, output: 4 });
  assert.equal(usageSummary().last.usd, 130 / 1e6);
  assert.equal(usageSummary().month.usd, 260 / 1e6);
  saveRates(model, { input: 3, cached: 1, output: 6 });
  assert.equal(usageSummary().total.usd, 260 / 1e6);
  recordUsage('next', 'gpt-5.4-mini', 1000000, 100000, 1000);
  assert.equal(usageSummary().last.usd, 0.687);
  assert.equal(usageSummary().total.unpriced, 0);
  assert.equal(usageSummary().total.requests, 3);
});
