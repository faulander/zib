import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';
delete process.env.OPENAI_API_KEY;
const { getDb } = await import('../src/lib/server/db.ts');
const { getArticles, getUnreadCounts, markArticlesRead } =
  await import('../src/lib/server/articles.ts');
const { getAllFeeds } = await import('../src/lib/server/feeds.ts');
const { getAllFolders } = await import('../src/lib/server/folders.ts');
const { getEventPage } = await import('../src/lib/server/event-page.ts');
const { createFilter } = await import('../src/lib/server/filters.ts');
const { usageSummary } = await import('../src/lib/server/event-costs.ts');
const { topicStatus, saveTopics, processTopics } =
  await import('../src/lib/server/topic-filter.ts');

test('opt-in GPT filters are reversible, cached and independent of grouping and keyword rules', async (t) => {
  const db = getDb();
  const realFetch = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = realFetch;
    db.close();
  });
  db.run("INSERT INTO folders(name) VALUES ('News')");
  db.run("INSERT INTO feeds(title,feed_url,folder_id) VALUES ('Sports','test',1)");
  const insert = db.prepare(
    "INSERT INTO articles(feed_id,title,guid,published_at,rss_content,is_read,is_saved) VALUES(1,?,?,?,'<p>Some context</p>',?,1)"
  );
  const now = new Date().toISOString();
  insert.run('Rapid Wien verpflichtet Stürmer', '1', now, 0);
  insert.run('Austrian technology', '2', now, 0);
  insert.run('NFL championship', '3', now, 0);
  insert.run('Old archive', '4', '2020-01-01', 1);
  db.run("INSERT INTO article_events(model,article_id,event_id) VALUES('group',1,1),('group',2,1)");
  const hockey = 'Graz99ers verlieren 3. ICE-Final-Neuauflage dieser Saison';
  db.prepare(
    "INSERT INTO articles(feed_id,title,guid,published_at,rss_content,is_read) VALUES(1,?,'hockey',?,'Eishockeymeister Graz99ers unterliegt Pustertal',1)"
  ).run(hockey, now);
  let calls = 0;
  let fail = false;
  const gate = Promise.withResolvers<void>();
  let pause = false;
  let archive = false;
  globalThis.fetch = Object.assign(
    async (_url: unknown, init?: RequestInit) => {
      calls++;
      if (pause) await gate.promise;
      if (fail) return Response.json({ error: { code: 'rate_limit_exceeded' } }, { status: 429 });
      const body = JSON.parse(String(init?.body));
      assert.equal(body.model, 'gpt-5.4-mini');
      if (!archive) assert.ok(!body.input.includes('Old archive'));
      assert.ok(!body.input.includes('private-key'));
      assert.ok(!body.input.includes('<p>'));
      const input = JSON.parse(body.input) as Record<string, string[]>;
      const decisions = Object.fromEntries(
        Object.entries(input).map(([k, [title]]) => [
          k,
          body.instructions.includes('soccer') &&
            (title.startsWith('Rapid') ||
              (title === hockey && !body.instructions.startsWith('Review')))
        ])
      );
      return Response.json({
        status: 'completed',
        output: [
          { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(decisions) }] }
        ],
        usage: { input_tokens: 100, output_tokens: 10 }
      });
    },
    { preconnect: realFetch.preconnect }
  );
  const settings = { archive: false, enabled: true, topics: 'soccer', model: 'gpt-5.4-mini' };
  async function idle() {
    for (let i = 0; i < 100 && topicStatus().running; i++) await Bun.sleep(2);
    assert.equal(topicStatus().running, false);
  }
  await processTopics();
  assert.equal(calls, 0);
  assert.equal(topicStatus().eligible, 4);
  assert.equal(topicStatus().pending, 4);
  saveTopics(settings, 'private-key');
  await idle();
  assert.equal(topicStatus().error, '');
  assert.equal(topicStatus().hidden, 1);
  assert.equal(topicStatus().checked, 4);
  assert.equal(topicStatus().eligible, 4);
  assert.equal(topicStatus().pending, 0);
  assert.equal(topicStatus().recent[0].id, 1);
  assert.equal(topicStatus().usage.total.requests, 2);
  assert.equal(usageSummary().total.requests, 0);
  assert.equal(getArticles({ search: 'Rapid' }).length, 0);
  assert.equal(getEventPage({}, 'group').find((a) => a.id === 2)?.similar_ids, undefined);
  assert.equal(getUnreadCounts().total, 2);
  assert.equal(getUnreadCounts().saved_total, 3);
  assert.equal(getAllFeeds()[0].unread_count, 2);
  assert.equal(getAllFolders()[0].unread_count, 2);
  createFilter({ name: 'tech', rule: '"technology"' });
  assert.equal(getUnreadCounts().total, 1);
  assert.equal(getArticles({ is_read: false })[0].title, 'NFL championship');
  saveTopics({ ...settings, enabled: false });
  assert.equal(getUnreadCounts().total, 2);
  saveTopics(settings);
  await idle();
  assert.equal(calls, 2);
  assert.equal(getArticles({ search: 'Graz99ers' })[0]?.title, hockey);
  insert.run('Rapid signs player', '5', now, 0);
  fail = true;
  await processTopics();
  assert.match(topicStatus().error, /429/);
  assert.equal(getUnreadCounts().total, 2);
  fail = false;
  await processTopics();
  assert.equal(topicStatus().hidden, 2);
  markArticlesRead({});
  assert.equal(getUnreadCounts().total, 0);
  saveTopics({ ...settings, enabled: false });
  assert.equal(getUnreadCounts().total, 2);
  pause = true;
  saveTopics({ ...settings, topics: 'soccer news' });
  saveTopics({ ...settings, topics: 'music' });
  gate.resolve();
  await idle();
  assert.equal(topicStatus().hidden, 0);
  assert.equal(getUnreadCounts().total, 2);
  archive = true;
  for (let i = 0; i < 65; i++) insert.run('Old archive', String(100 + i), '2020-01-01', 1);
  const before = calls;
  saveTopics({ ...settings, topics: 'music', archive: true });
  await idle();
  assert.equal(topicStatus().checked, 71);
  assert.equal(calls - before, 3);
});
