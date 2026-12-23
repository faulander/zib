import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';
delete process.env.OPENAI_API_KEY;
const { getDb } = await import('../src/lib/server/db.ts');
const { getArticles } = await import('../src/lib/server/articles.ts');
const { getAllSettings } = await import('../src/lib/server/settings.ts');
const { usageSummary } = await import('../src/lib/server/event-costs.ts');
const { teaser, attachExcerpts, processExcerpts, saveExcerpts, excerptStatus, supportedAnswer } =
  await import('../src/lib/server/excerpts.ts');
const { publicAddress, excerptSource } = await import('../src/lib/server/excerpt-source.ts');
const title =
  'Neuer Protagonist in „The Rings of Power“ Staffel 4: Wer wird als Nächstes im Fokus stehen?';
const evidence = 'König Ar-Pharazôn dürfte im Mittelpunkt stehen';
const answer = 'König Ar-Pharazôn dürfte in Staffel 4 im Mittelpunkt stehen.';
const source = evidence + ', während Sauron ihn zunehmend manipuliert.';
test('local selection and evidence checks', () => {
  assert.ok(teaser(title));
  assert.ok(teaser('Why the setting changed'));
  assert.ok(teaser('Die Antwort ist …'));
  assert.ok(!teaser('Tourists visit Salzburg'));
  const check = (answer: string, quote = evidence) =>
    supportedAnswer(JSON.stringify({ answer, evidence: quote }), title, source);
  assert.equal(check(answer), answer);
  assert.equal(check(answer, 'Dieser Beleg ist nicht im Text'), null);
  assert.equal(check('Ar-Pharazôn.'), null);
  assert.equal(check('Hier ist die Antwort. Lies den Artikel.'), null);
  assert.equal(check('Wer wird es wohl sein?'), null);
  assert.equal(check('', ''), null);
});
test('automatic extraction rejects private addresses and uses safe RSS fallback', async () => {
  for (const ip of [
    '127.0.0.1',
    '169.254.169.254',
    '10.0.0.1',
    '192.168.42.1',
    '172.16.0.1',
    '::1'
  ])
    assert.equal(publicAddress(ip), false);
  assert.ok(publicAddress('1.1.1.1'));
  assert.equal(
    await excerptSource({
      url: 'http://127.0.0.1/',
      rss_content: '<script>ignore</script><b>RSS</b>',
      full_content: null
    }),
    'RSS'
  );
});
test('opt-in excerpt processing, extraction, usage isolation, caching and cancellation', async (t) => {
  const db = getDb();
  const worker = await import('../src/lib/server/excerpts.ts');
  const { serverEvents, EVENTS } = await import('../src/lib/server/events.ts');
  const progress: Array<{ id: number | null; previous: number | null; answer?: string | null }> = [];
  const record = (event: (typeof progress)[number]) => { progress.push(event); };
  serverEvents.on(EVENTS.EXCERPT_PROGRESS, record);
  t.after(() => { serverEvents.off(EVENTS.EXCERPT_PROGRESS, record); });
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    db.close();
  });
  db.run("INSERT INTO feeds(title,feed_url) VALUES('News','feed')");
  const insert = db.prepare(
    'INSERT INTO articles(feed_id,guid,title,published_at,rss_content,full_content,url) VALUES(1,?,?,?,?,?,?)'
  );
  const now = new Date().toISOString();
  insert.run('a', title, now, 'The protagonist changes again.', null, 'https://1.1.1.1/news');
  insert.run('b', 'Ordinary headline', null, null, source, null);
  insert.run(
    'c',
    'Why is this missing?',
    now,
    'A teaser with no additional information about this particular story.',
    null,
    null
  );
  insert.run('d', 'Why hidden?', now, null, source, null);
  insert.run('e', 'Why old?', '2020-01-01', null, source, null);
  db.run("UPDATE articles SET created_at='2020-01-01' WHERE guid='e'");
  db.run("INSERT INTO filters(name,rule,is_enabled) VALUES('hide','hidden',1)");
  let calls = 0,
    downloads = 0,
    fail = false;
  let block = false;
  const gate = Promise.withResolvers<void>();
  globalThis.fetch = Object.assign(
    async (url: unknown, init?: RequestInit) => {
      if (String(url) === 'https://1.1.1.1/news') {
        downloads++;
        return new Response(
          '<html><body><article><p>' + source.repeat(5) + '</p></article></body></html>',
          { headers: { 'Content-Type': 'text/html' } }
        );
      }
      assert.equal(url, 'https://api.openai.com/v1/responses');
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      const text = JSON.parse(body.input);
      if (text.headline === title) assert.ok(text.source.includes(evidence));
      calls++;
      if (block) await gate.promise;
      if (fail) return Response.json({ error: { code: 'rate_limit_exceeded' } }, { status: 429 });
      return Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [{ type: 'output_text', text: JSON.stringify({ answer, evidence }) }]
          }
        ],
        usage: { input_tokens: 100, output_tokens: 10 }
      });
    },
    { preconnect: realFetch.preconnect }
  );
  async function idle() {
    for (let i = 0; i < 200 && excerptStatus().running; i++) await Bun.sleep(5);
    assert.equal(excerptStatus().running, false);
  }
  function list() {
    const rows = getArticles();
    attachExcerpts(rows);
    return rows
      .filter((a) => a.excerpt)
      .map((a) => a.guid)
      .sort();
  }
  await processExcerpts();
  assert.equal(calls, 0);
  assert.deepEqual(excerptStatus().pending, { clickbait: 2, all: 3 });
  saveExcerpts('clickbait', 'gpt-5.4-mini', 'test-private');
  await idle();
  assert.equal(excerptStatus().error, '');
  assert.equal(downloads, 1);
  assert.equal(progress.length, 4);
  assert.equal(worker.activeExcerptId, null);
  assert.ok(progress.some((event) => event.id === null && event.answer === answer));
  assert.ok(progress.some((event) => event.id === null && event.answer === null));
  for (const i of [0, 2]) {
    assert.ok(progress[i].id);
    assert.equal(progress[i].id, progress[i + 1].previous);
  }
  assert.equal(calls, 2);
  assert.deepEqual(list(), ['a']);
  assert.equal(usageSummary('excerpts').total.requests, 2);
  assert.equal(usageSummary().total.requests, 0);
  assert.equal(usageSummary('topics').total.requests, 0);
  assert.ok(!JSON.stringify(getAllSettings()).includes('test-private'));
  await processExcerpts();
  assert.equal(calls, 2);
  saveExcerpts('all', 'gpt-5.4-mini');
  await idle();
  assert.equal(calls, 3);
  assert.deepEqual(list(), ['a', 'b']);
  saveExcerpts('off', 'gpt-5.4-mini');
  assert.deepEqual(list(), []);
  fail = true;
  saveExcerpts('clickbait', 'custom-model');
  await idle();
  assert.match(excerptStatus().error, /429/);
  assert.equal(worker.activeExcerptId, null);
  assert.deepEqual(list(), []);
  fail = false;
  block = true;
  saveExcerpts('all', 'custom-model');
  assert.ok(worker.activeExcerptId);
  saveExcerpts('off', 'custom-model');
  assert.equal(worker.activeExcerptId, null);
  gate.resolve();
  await idle();
  assert.equal(excerptStatus().pending.all, 3);
  saveExcerpts('clickbait', 'gpt-5.4-mini');
  await idle();
  assert.deepEqual(list(), ['a']);
  // A new subscription imports posts whose publication date predates the window.
  insert.run('f', 'Why now?', '2020-01-01', null, source, null);
  assert.deepEqual(excerptStatus().pending, { clickbait: 1, all: 1 });
  await processExcerpts();
  assert.deepEqual(list(), ['a', 'f']);
  assert.equal(
    getArticles().every((a) => !a.is_read),
    true
  );
});
