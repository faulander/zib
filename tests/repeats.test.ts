import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';
delete process.env.OPENAI_API_KEY;
const { getDb } = await import('../src/lib/server/db.ts');
const { getArticles } = await import('../src/lib/server/articles.ts');
const { repeatStatus, saveRepeats, undoRepeat, processRepeats, attachPreviousReads } =
  await import('../src/lib/server/repeats.ts');
const { usageSummary } = await import('../src/lib/server/event-costs.ts');
const { buildReadIndex } = await import('../src/lib/server/repeat-matching.ts');
test('shortlist preserves early coverage after a long burst and excludes later arrivals', () => {
  const rows = Array.from({ length: 24 }, (_, i) => ({
    id: i + 1,
    title: 'Hollywoodstar Clint Eastwood ist tot',
    excerpt: '',
    published_at: null
  }));
  const candidates = buildReadIndex(rows)({
    ...rows[0],
    id: 23,
    title: 'Nachruf auf Clint Eastwood: Erbarmungslose Menschlichkeit'
  });
  assert.ok(candidates.every((r) => r.id < 23));
  for (const id of [1, 2, 3, 22]) assert.ok(candidates.some((r) => r.id === id));
});
test('new arrivals, reviews, non-cascading automatic marks, undo and failures', async (t) => {
  const db = getDb();
  const real = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = real;
    db.close();
  });
  db.run("INSERT INTO feeds(title,feed_url) VALUES('News','news')");
  const insert = db.prepare(
    "INSERT INTO articles(feed_id,title,guid,is_read,created_at,rss_content) VALUES(1,?,?,?,datetime('now',?),'<p>Body</p>')"
  );
  const add = (name: string, read = 0, days = 0) =>
    Number(
      insert.run('Clint Eastwood ' + name, crypto.randomUUID(), read, '-' + days + ' days')
        .lastInsertRowid
    );
  const read = (id: number) => getArticles({ limit: 100 }).find((r) => r.id === id)?.is_read;
  const a = add('death', 1, 3);
  add('ist tot', 1, 5);
  const c = add('Nachruf', 0, 20);
  db.prepare('UPDATE articles SET is_read=1 WHERE id=?').run(c);
  add('old', 1, 8);
  const existing = add('older unread');
  let calls = 0,
    fail = false,
    reset = 0,
    keep = false,
    rejectReview = false,
    disable = false;
  const defaults = { mode: 'auto' as const, threshold: 3, days: 7, model: 'gpt-5.4-mini' };
  globalThis.fetch = Object.assign(
    async (url: unknown, init?: RequestInit) => {
      calls++;
      assert.equal(url, 'https://api.openai.com/v1/responses');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      assert.ok(!body.input.includes('private-key'));
      if (fail) return Response.json({ error: { code: 'busy' } }, { status: 429 });
      const schema = body.text.format.schema;
      const final = body.text.format.name === 'decision';
      const verify = body.instructions.startsWith('Independently');
      if (final && reset) {
        db.prepare('UPDATE articles SET is_read=0 WHERE id=?').run(reset);
        reset = 0;
      }
      if (final && disable) saveRepeats({ ...defaults, mode: 'off' });
      const reply = final
        ? { reason: 'Test decision', keep }
        : Object.fromEntries(schema.required.map((k: string) => [k, !(verify && rejectReview)]));
      return Response.json({
        status: 'completed',
        output: [
          { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(reply) }] }
        ],
        usage: { input_tokens: 120, output_tokens: 15 }
      });
    },
    { preconnect: real.preconnect }
  );
  assert.equal(repeatStatus().mode, 'off');
  await processRepeats();
  assert.equal(calls, 0);
  saveRepeats(defaults, 'private-key');
  assert.equal(calls, 0);
  const obit = add('Nachruf SN');
  await processRepeats();
  assert.equal(repeatStatus().error, '');
  assert.equal(calls, 3);
  assert.equal(read(existing), false);
  assert.equal(read(obit), true);
  assert.equal(repeatStatus().recent[0].matches, 3);
  assert.equal(usageSummary().total.requests, 0);
  assert.equal(usageSummary('repeats').total.requests, 3);
  assert.ok(!JSON.stringify(repeatStatus()).includes('private-key'));
  await processRepeats();
  assert.equal(calls, 3);
  db.prepare('UPDATE articles SET is_read=0 WHERE id=?').run(a);
  const next = add('tribute');
  await processRepeats();
  assert.equal(read(next), false);
  assert.equal(calls, 3);
  assert.ok(undoRepeat(obit));
  assert.equal(read(obit), false);
  assert.ok(!undoRepeat(obit));
  db.prepare('UPDATE articles SET is_read=1 WHERE id=?').run(a);
  keep = true;
  const memorial = add('new memorial');
  await processRepeats();
  assert.equal(read(memorial), false);
  assert.equal(calls, 6);
  keep = false;
  rejectReview = true;
  const unrelated = add('some other story');
  await processRepeats();
  assert.equal(read(unrelated), false);
  assert.equal(calls, 8);
  rejectReview = false;
  saveRepeats({ ...defaults, mode: 'badge' });
  const badge = add('another obituary');
  await processRepeats();
  const list = getArticles();
  attachPreviousReads(list);
  assert.equal(list.find((r) => r.id === badge)?.previousReads, 3);
  assert.equal(read(badge), false);
  assert.ok(!undoRepeat(badge));
  saveRepeats({ ...defaults, days: 1 });
  const short = add('outside window');
  await processRepeats();
  assert.equal(read(short), false);
  assert.equal(calls, 11);
  saveRepeats(defaults);
  const saved = add('protected');
  db.prepare('UPDATE articles SET is_saved=1 WHERE id=?').run(saved);
  const manual = add('manual');
  db.prepare('UPDATE articles SET is_read=1 WHERE id=?').run(manual);
  db.prepare('UPDATE articles SET is_read=0 WHERE id=?').run(manual);
  await processRepeats();
  assert.equal(calls, 11);
  fail = true;
  const retry = add('retry');
  await processRepeats();
  assert.match(repeatStatus().error, /429/);
  assert.equal(read(retry), false);
  fail = false;
  await processRepeats();
  assert.equal(read(retry), true);
  reset = a;
  const race = add('changed during review');
  await processRepeats();
  assert.equal(read(race), false);
  db.prepare('UPDATE articles SET is_read=1 WHERE id=?').run(a);
  disable = true;
  const cancelled = add('cancel');
  await processRepeats();
  assert.equal(repeatStatus().mode, 'off');
  assert.equal(read(cancelled), false);
  assert.equal(read(obit), false);
});
