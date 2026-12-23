import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Database } from 'bun:sqlite';
const dir = mkdtempSync(join(tmpdir(), 'zib-opml-'));
process.env.DATABASE_PATH = join(dir, 'test.db');
const { getDb } = await import('../src/lib/server/db.ts');
const { previewReplacement, prepareReplacement, StalePreview } =
  await import('../src/lib/server/opml-replace.ts');
const { importOPML, generateOPML, OpmlError } = await import('../src/lib/server/opml.ts');
const { getBackupList, backupProgress, createBackup } = await import('../src/lib/server/backup.ts');
const wrap = (body: string) => '<opml version="2.0"><body>' + body + '</body></opml>';
const file = wrap(
  `<outline text="New"><outline text="Renamed" xmlUrl="https://same.test/"/><outline text="Daily" xmlUrl="https://new.test/rss"/><outline text="Brand new" xmlUrl="https://other.test/rss"/></outline><outline text="Empty"/>`
);
test('empty, invalid, ambiguous and duplicate input cannot delete subscriptions', () => {
  for (const xml of [
    wrap(''),
    wrap('<outline text="Empty"/>'),
    wrap('<outline xmlUrl="file:///tmp/test"/>'),
    wrap('<outline xmlUrl="https://test.com"/><outline xmlUrl="https://test.com/"/>'),
    wrap('<outline text="A"/><outline text="A"/>')
  ]) {
    assert.throws(() => previewReplacement(xml), OpmlError);
  }
});
test('replace protects matches, checks the preview, backs up first and commits atomically', async (t) => {
  const db = getDb();
  t.after(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const [fixed, changed, removed] = importOPML(
    wrap(`<outline text="Old">
 <outline text="Daily" xmlUrl="https://same.test/"/>
 <outline text="Daily" xmlUrl="https://old.test/rss"/>
 <outline text="Obsolete" xmlUrl="https://gone.test/"/></outline>`)
  ).newIds;
  for (const id of [fixed, changed, removed]) {
    db.prepare(
      "INSERT INTO articles(feed_id,title,guid,is_saved,is_starred,is_read) VALUES(?,'Story','story',1,1,1)"
    ).run(id);
  }
  db.run("INSERT INTO article_events SELECT 'custom',id,id FROM articles");
  db.run("INSERT INTO article_excerpts SELECT id,'custom','An excerpt.' FROM articles");
  db.run("UPDATE feeds SET is_highlighted=1,last_error='old error'");
  const preview = previewReplacement(file);
  const ids = preview.incoming.map((f) => f.exact ?? f.suggestion);
  assert.deepEqual(ids, [fixed, changed, null]);
  assert.deepEqual(preview.removedFolders, ['Old']);
  assert.equal(preview.current.find((f) => f.id === removed)?.saved, 1);
  assert.throws(() => prepareReplacement(file, preview.revision, [null, changed, null]), OpmlError);
  assert.throws(
    () => prepareReplacement(file, preview.revision, [fixed, changed, changed]),
    OpmlError
  );
  assert.throws(
    () => prepareReplacement(file.replace('New', 'Moved'), preview.revision, ids),
    StalePreview
  );
  db.prepare('UPDATE articles SET is_read=0 WHERE feed_id=?').run(removed);
  assert.throws(() => prepareReplacement(file, preview.revision, ids), StalePreview);
  assert.equal(getBackupList().length, 0);
  const fresh = previewReplacement(file);
  const before = () => db.query('SELECT id,title,feed_url,folder_id FROM feeds ORDER BY id').all();
  const original = before();
  writeFileSync(join(dir, 'backups'), 'block backup');
  await assert.rejects(prepareReplacement(file, fresh.revision, ids)(), /backup/);
  assert.deepEqual(before(), original);
  rmSync(join(dir, 'backups'));
  db.run(
    "CREATE TRIGGER reject_delete BEFORE DELETE ON folders BEGIN SELECT RAISE(ABORT,'rollback test'); END;"
  );
  await assert.rejects(prepareReplacement(file, fresh.revision, ids)(), /rollback test/);
  assert.deepEqual(before(), original);
  assert.equal(db.query('SELECT * FROM articles').all().length, 3);
  db.run('DROP TRIGGER reject_delete');
  const { startReplacement, importStatus, replacementRunning } =
    await import('../src/lib/server/opml-job.ts');
  const started = startReplacement(file, fresh.revision, ids, false);
  assert.equal(started.job?.stage, 'backup');
  assert.ok(backupProgress());
  assert.equal(getBackupList().length, 1);
  assert.throws(() => startReplacement(file, fresh.revision, ids, false), /already running/);
  await assert.rejects(createBackup(), /already running/);
  db.prepare('UPDATE articles SET is_saved=0 WHERE feed_id=?').run(removed);
  for (let n = 0; n < 500 && replacementRunning(); n++) await Bun.sleep(10);
  assert.equal(importStatus().job?.stage, 'failed');
  assert.match(importStatus().job?.error ?? '', /Preview/);
  assert.equal(backupProgress(), null);
  assert.deepEqual(before(), original);
  db.prepare('UPDATE articles SET is_saved=1 WHERE feed_id=?').run(removed);
  const pending = prepareReplacement(file, fresh.revision, ids)();
  db.prepare(
    "INSERT INTO articles(feed_id,title,guid) VALUES(?,'While backing up','concurrent')"
  ).run(changed);
  const applied = await pending;
  assert.equal(db.query("SELECT * FROM articles WHERE guid='concurrent'").all().length, 1);
  assert.equal(applied.removed, 1);
  assert.equal(applied.refreshIds.length, 2);
  assert.ok(applied.refreshIds.includes(changed));
  const backup = new Database(join(dir, 'backups', applied.backup), { readonly: true });
  assert.deepEqual(
    backup.query('SELECT id,title,feed_url,folder_id FROM feeds ORDER BY id').all(),
    original
  );
  assert.equal(backup.query("SELECT * FROM articles WHERE guid='story'").all().length, 3);
  backup.close();
  assert.deepEqual(db.query('SELECT name FROM folders ORDER BY position').all(), [
    { name: 'New' },
    { name: 'Empty' }
  ]);
  assert.deepEqual(db.query('SELECT title,position FROM feeds ORDER BY position').all(), [
    { title: 'Renamed', position: 0 },
    { title: 'Daily', position: 1 },
    { title: 'Brand new', position: 2 }
  ]);
  assert.deepEqual(
    db.query('SELECT feed_url,is_highlighted,last_error FROM feeds WHERE id=?').get(changed),
    { feed_url: 'https://new.test/rss', is_highlighted: 1, last_error: null }
  );
  assert.equal(
    db
      .query(
        'SELECT * FROM articles JOIN article_events ON article_events.article_id=articles.id JOIN article_excerpts ON article_excerpts.article_id=articles.id WHERE is_read AND is_saved AND is_starred'
      )
      .all().length,
    2
  );
  assert.deepEqual(db.query('PRAGMA foreign_key_check').all(), []);
  assert.equal(previewReplacement(generateOPML()).incoming.filter((f) => f.exact).length, 3);
  assert.throws(() => prepareReplacement(file, fresh.revision, ids), StalePreview);
});
