import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH = ':memory:';
const { getDb } = await import('../src/lib/server/db.ts');
const { importOPML, parseOPML, generateOPML, OpmlError } =
  await import('../src/lib/server/opml.ts');
const { getAllFolders } = await import('../src/lib/server/folders.ts');
const { getAllFeeds } = await import('../src/lib/server/feeds.ts');
const wrap = (body: string) => '<opml version="2.0"><body>' + body + '</body></opml>';
const fixture = wrap(`
  <outline text="Unfiled &amp; &quot;news&quot;" xmlUrl="https://example.com/feed?a=1&amp;b=2" htmlUrl="https://example.com/" description="Line 1&#10;Line 2"/>
  <outline text="Empty"/>
  <outline text="News">
    <outline text="Europe">
     <outline type="atom" title="Österreich &lt;3" xmlurl="https://example.org/rss"/>
     <outline type="rss" title="Same again" xmlUrl="https://EXAMPLE.org:443/rss#top"/>
     <outline type="rss" title="Missing URL"/>
     <outline text="Invalid" xmlUrl="file:///tmp/rss.xml"/>
    </outline>
  </outline>
  <outline isComment="true" text="Ignore"><outline xmlUrl="https://ignored.org"/></outline>
`);
test('preview, import, repeat and restore keep subscription metadata and folder paths', () => {
  const preview = importOPML(fixture, true);
  assert.deepEqual(preview.folders, ['Empty', 'News', 'News / Europe']);
  assert.equal(preview.feeds_created, 2);
  assert.equal(preview.feeds_skipped, 1);
  assert.equal(preview.errors.length, 2);
  assert.equal(preview.newIds.length, 0);
  assert.equal(getAllFolders().length, 0);
  assert.equal(getAllFeeds().length, 0);
  const added = importOPML(fixture);
  assert.deepEqual({ ...added, newIds: [] }, preview);
  assert.equal(added.newIds.length, 2);
  const feeds = getAllFeeds();
  assert.equal(
    feeds.find((f) => f.feed_url === 'https://example.org/rss')?.folder_name,
    'News / Europe'
  );
  assert.equal(feeds.find((f) => !f.folder_id)?.description, 'Line 1\nLine 2');
  const xml = generateOPML('ZiB & <feeds>');
  const again = importOPML(xml);
  assert.equal(again.folders_created, 0);
  assert.equal(again.feeds_created, 0);
  assert.equal(again.feeds_skipped, 2);
  assert.deepEqual(getAllFeeds(), feeds);
  getDb().run('DELETE FROM feeds; DELETE FROM folders;');
  const restored = importOPML(xml);
  assert.equal(restored.folders_created, 3);
  assert.deepEqual(
    getAllFolders().map((f) => f.name),
    preview.folders
  );
  const summaries = () =>
    getAllFeeds().map((f) => [f.title, f.feed_url, f.site_url, f.description, f.folder_name]);
  assert.deepEqual(
    summaries(),
    feeds.map((f) => [f.title, f.feed_url, f.site_url, f.description, f.folder_name])
  );
  const merge = importOPML(
    wrap(
      '<outline text="News"><outline title="Moved" xmlUrl="https://example.org/rss"/><outline text="Added" xmlUrl="https://new.example/feed"/></outline>'
    )
  );
  assert.equal(merge.folders_created, 0);
  assert.equal(merge.feeds_created, 1);
  assert.equal(merge.feeds_skipped, 1);
  assert.ok(getAllFeeds().some((f) => f.title === 'Added' && f.folder_name === 'News'));
  assert.ok(
    getAllFeeds().some((f) => f.title === 'Österreich <3' && f.folder_name === 'News / Europe')
  );
});
test('rejects malformed, oversized and unsafe documents', () => {
  for (const bad of [
    '',
    '<html><body/></html>',
    '<opml/>',
    '<opml><body>',
    '<!DOCTYPE opml>' + wrap(''),
    wrap('x'.repeat(5 * 1024 * 1024)),
    wrap('<outline>'.repeat(66) + '</outline>'.repeat(66))
  ])
    assert.throws(() => parseOPML(bad), OpmlError);
});
test('a write failure rolls back the complete import', () => {
  const db = getDb();
  const before = getAllFolders();
  db.run(
    "CREATE TRIGGER reject_opml BEFORE INSERT ON feeds BEGIN SELECT RAISE(ABORT,'test failure'); END;"
  );
  assert.throws(
    () =>
      importOPML(
        wrap(
          '<outline text="Must rollback"><outline xmlUrl="https://fail.example/feed"/></outline>'
        )
      ),
    /test failure/
  );
  assert.deepEqual(getAllFolders(), before);
  db.run('DROP TRIGGER reject_opml');
});
