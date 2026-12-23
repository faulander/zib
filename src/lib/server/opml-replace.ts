import { createHash } from 'node:crypto';
import { basename } from 'node:path';
import type { OPMLOutline } from '$lib/types';
import { createBackup } from './backup';
import { getDb } from './db';
import { OpmlError, parseOPML, urlKey } from './opml';

type Target = {
  title: string;
  url: string;
  site: string | null;
  description: string | null;
  folder: string | null;
  position: number;
};
type Current = {
  id: number;
  title: string;
  url: string;
  folder: string | null;
  position: number;
  articles: number;
  saved: number;
  starred: number;
  unread: number;
};
type Folder = { id: number; name: string; position: number };

function readTarget(xml: string) {
  const folders: string[] = [];
  const feeds: Target[] = [];
  const positions = new Map<string | null, number>();
  const urls = new Set<string>();
  function visit(outline: OPMLOutline, parent: string | null) {
    const { title, xmlUrl, htmlUrl, description } = outline;
    if (xmlUrl === undefined) {
      parent = parent ? parent + ' / ' + title : title;
      if (folders.includes(parent))
        throw new OpmlError(
          'Duplicate folder name: ' + parent + '. Rename it before replacing subscriptions.'
        );
      folders.push(parent);
    } else {
      const key = urlKey(xmlUrl);
      if (!key)
        throw new OpmlError(
          'Missing or invalid feed URL for ' +
            title +
            '. Fix the file before replacing subscriptions.'
        );
      if (urls.has(key))
        throw new OpmlError(
          'Duplicate feed URL for ' + title + '. Remove duplicates before replacing subscriptions.'
        );
      urls.add(key);
      const position = positions.get(parent) ?? 0;
      positions.set(parent, position + 1);
      feeds.push({
        title,
        url: xmlUrl,
        site: htmlUrl && urlKey(htmlUrl) ? htmlUrl : null,
        description: description ?? null,
        folder: parent,
        position
      });
    }
    for (const child of outline.children ?? []) visit(child, parent);
  }
  for (const node of parseOPML(xml)) visit(node, null);
  if (!feeds.length) throw new OpmlError('Replacement requires at least one valid feed.');
  return { folders, feeds };
}

function normalize(title: string) {
  return title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function plan(target: ReturnType<typeof readTarget>, deleting?: Set<number>) {
  const db = getDb();
  const folders = db.prepare('SELECT id,name,position FROM folders ORDER BY id').all() as Folder[];
  const current = db
    .prepare(
      `SELECT f.id,f.title,f.feed_url url,d.name folder,f.position
    FROM feeds f LEFT JOIN folders d ON d.id=f.folder_id ORDER BY f.id`
    )
    .all() as Current[];
  // Reserve exact URLs before suggesting title matches, regardless of file order.
  const available = new Map(current.map((f) => [f.id, f]));
  const raw = new Map(current.map((f) => [f.url, f]));
  const normalized = new Map(current.map((f) => [urlKey(f.url), f]));
  const exact = target.feeds.map((f) => {
    const old = raw.get(f.url);
    if (old) available.delete(old.id);
    return old?.id ?? null;
  });
  const counts =
    db.prepare(`SELECT count(*) articles, max(id) newest,coalesce(sum(is_saved),0) saved,
    coalesce(sum(is_starred),0) starred,coalesce(sum(is_read=0),0) unread FROM articles WHERE feed_id=?`);
  for (const old of available.values())
    if (!deleting || deleting.has(old.id)) Object.assign(old, counts.get(old.id));
  const options = [...available.values()];
  const suggestions = target.feeds.map((f, i) => {
    if (exact[i]) return null;
    const equivalent = normalized.get(urlKey(f.url));
    if (equivalent && available.has(equivalent.id)) return equivalent.id;
    const name = normalize(f.title);
    if (!name || name === 'untitled') return null;
    const same = options.filter((o) => normalize(o.title) === name);
    const candidates = same.length
      ? same
      : options.filter((o) => {
          const other = normalize(o.title);
          return name.length >= 8 && other.includes(name);
        });
    return candidates.length === 1 ? candidates[0].id : null;
  });
  function fingerprint(removing?: Set<number>) {
    const feeds = current.map((f) =>
      removing && !removing.has(f.id)
        ? { id: f.id, title: f.title, url: f.url, folder: f.folder, position: f.position }
        : f
    );
    return createHash('sha256').update(JSON.stringify({ target, folders, feeds })).digest('hex');
  }
  const revision = fingerprint(deleting);
  return { target, folders, current, exact, suggestions, revision, fingerprint };
}

function displayUrl(value: string) {
  try {
    const url = new URL(value);
    return url.origin + url.pathname + (url.search ? '?…' : '');
  } catch {
    return 'Invalid URL';
  }
}

export function previewReplacement(xml: string) {
  const { target, folders, current, exact, suggestions, revision } = plan(readTarget(xml));
  return {
    revision,
    folders: target.folders,
    removedFolders: folders.filter((f) => !target.folders.includes(f.name)).map((f) => f.name),
    newFolders: target.folders.filter((name) => !folders.some((f) => f.name === name)),
    current: current.map((f) => ({ ...f, url: displayUrl(f.url) })),
    incoming: target.feeds.map((f, i) => ({
      title: f.title,
      url: displayUrl(f.url),
      folder: f.folder,
      exact: exact[i],
      suggestion: suggestions[i]
    }))
  };
}

export type ReplacementPreview = ReturnType<typeof previewReplacement>;
export class StalePreview extends OpmlError {}

export function prepareReplacement(xml: string, revision: string, choices: unknown) {
  const db = getDb();
  const target = readTarget(xml);
  const original = plan(target);
  const check = (version: string, expected = revision) => {
    if (!expected || expected !== version)
      throw new StalePreview('The file or library changed. Preview the replacement again.');
  };
  check(original.revision);
  if (!Array.isArray(choices) || choices.length !== target.feeds.length)
    throw new OpmlError('Review each subscription before replacing.');
  const available = new Set(original.current.map((f) => f.id));
  const ids = original.exact.map((fixed, i) => {
    const id = choices[i];
    if (
      (fixed !== null && id !== fixed) ||
      (id !== null && (!Number.isSafeInteger(id) || !available.delete(id)))
    )
      throw new OpmlError(
        'Each existing subscription can only be matched once. Review the URL changes.'
      );
    return id as number | null;
  });
  // Check the preview again under the write lock after the asynchronous snapshot.
  return async (onApply?: () => void) => {
    let backup: string;
    try {
      backup = basename(await createBackup());
    } catch {
      throw new OpmlError(
        'ZiB could not create the backup. No subscriptions were changed. Check available disk space.'
      );
    }
    onApply?.();
    return db
      .transaction(() => {
        // Reading a retained feed during backup is safe. Changes to pending deletions need fresh approval.
        check(plan(target, available).revision, original.fingerprint(available));
        const folderIds = new Map<string, number>();
        const keep = new Set<number>();
        for (const [position, name] of target.folders.entries()) {
          const found = original.folders.find((f) => f.name === name);
          const id =
            found?.id ??
            Number(
              db.prepare('INSERT INTO folders(name,position) VALUES(?,?)').run(name, position)
                .lastInsertRowid
            );
          if (found) db.prepare('UPDATE folders SET position=? WHERE id=?').run(position, id);
          folderIds.set(name, id);
          keep.add(id);
        }
        const add = db.prepare(
          'INSERT INTO feeds(title,feed_url,site_url,description,folder_id,position) VALUES(?,?,?,?,?,?)'
        );
        const update = db.prepare(
          `UPDATE feeds SET title=?,feed_url=?,site_url=?,description=coalesce(?,description),folder_id=?,position=? WHERE id=?`
        );
        const changed = db.prepare(
          `UPDATE feeds SET last_fetched_at=NULL,last_error=NULL,error_count=0,favicon_url=NULL WHERE id=?`
        );
        const refreshIds: number[] = [];
        for (const [i, f] of target.feeds.entries()) {
          const id = ids[i];
          const folder = f.folder === null ? null : folderIds.get(f.folder)!;
          const values = [f.title, f.url, f.site, f.description, folder, f.position] as const;
          if (id === null) refreshIds.push(Number(add.run(...values).lastInsertRowid));
          else {
            update.run(...values, id);
            if (original.current.find((o) => o.id === id)!.url !== f.url) {
              changed.run(id);
              refreshIds.push(id);
            }
          }
        }
        const remove = db.prepare('DELETE FROM feeds WHERE id=?');
        for (const id of available) remove.run(id);
        for (const folder of original.folders)
          if (!keep.has(folder.id)) db.prepare('DELETE FROM folders WHERE id=?').run(folder.id);
        return {
          backup,
          refreshIds,
          feeds: target.feeds.length,
          folders: target.folders.length,
          removed: available.size
        };
      })
      .immediate();
  };
}
