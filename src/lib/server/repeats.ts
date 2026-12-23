import type { Article } from '$lib/types';
import { getDb } from './db';
import { recordUsage, usageSummary } from './event-costs';
import { serverEvents, EVENTS } from './events';
import { getGptKey, getSetting, setGptKey } from './settings';
import { articleMatchesFilters, getEnabledFilters } from './filters';
import { buildReadIndex, reviewer, type Report, type Comparison } from './repeat-matching';

export type RepeatConfig = {
  mode: 'off' | 'badge' | 'auto';
  days: number;
  threshold: number;
  model: string;
};
let running = false,
  queued = false,
  revision = 0,
  error = '';
function config() {
  return getDb()
    .prepare('SELECT mode,days,threshold,model,cursor FROM repeat_settings WHERE id=1')
    .get() as (RepeatConfig & { cursor: number }) | null;
}
export function repeatStatus() {
  const saved = config() ?? {
    mode: 'off' as const,
    days: 7,
    threshold: 3,
    model: getSetting('gptModel')
  };
  const recent = getDb()
    .prepare(
      `SELECT a.id,a.title,m.matches,m.automatic FROM repeat_matches m JOIN articles a ON a.id=m.article_id ORDER BY a.id DESC LIMIT 20`
    )
    .all() as { id: number; title: string; matches: number; automatic: number }[];
  return {
    mode: saved.mode,
    days: saved.days,
    threshold: saved.threshold,
    model: saved.model,
    keyConfigured: !!getGptKey(),
    running,
    error,
    recent,
    usage: usageSummary('repeats')
  };
}
function notify() {
  serverEvents.emit(EVENTS.ARTICLES_UPDATED, { repeats: true });
}

export function saveRepeats(next: RepeatConfig, key?: string) {
  const db = getDb();
  db.transaction(() => {
    if (key && next.mode !== 'off' && !getGptKey()) setGptKey(key);
    const old = config();
    const cursor =
      old && old.mode !== 'off'
        ? old.cursor
        : (db.prepare('SELECT coalesce(max(id),0) id FROM articles').get() as { id: number }).id;
    db.prepare(
      'INSERT OR REPLACE INTO repeat_settings(id,mode,days,threshold,model,cursor) VALUES(1,?,?,?,?,?)'
    ).run(next.mode, next.days, next.threshold, next.model, cursor);
  })();
  revision++;
  error = '';
  notify();
  if (next.mode !== 'off') void processRepeats();
}

export function undoRepeat(id: number) {
  const changed = getDb()
    .prepare(
      'UPDATE articles SET is_read=0 WHERE id=? AND is_read=1 AND id IN (SELECT article_id FROM repeat_matches WHERE automatic=1)'
    )
    .run(id).changes;
  if (changed) notify();
  return !!changed;
}

export function attachPreviousReads(rows: Article[]) {
  if (!rows.length || (config()?.mode ?? 'off') === 'off') return;
  const found = getDb()
    .prepare(
      'SELECT article_id,matches FROM repeat_matches WHERE article_id IN (SELECT value FROM json_each(?))'
    )
    .all(JSON.stringify(rows.map((a) => a.id))) as { article_id: number; matches: number }[];
  const counts = new Map(found.map((r) => [r.article_id, r.matches]));
  for (const a of rows) if (counts.has(a.id)) a.previousReads = counts.get(a.id);
}

const fields = "a.id,a.title,a.published_at,substr(coalesce(a.rss_content,''),1,550) excerpt";
const eligible = `a.is_read=0 AND a.is_saved=0 AND a.is_starred=0 AND a.is_opened=0
 AND a.id NOT IN topic_hidden AND NOT EXISTS (SELECT 1 FROM article_read_times t WHERE t.article_id=a.id)`;
const humanRead = `a.is_read=1 AND a.id NOT IN topic_hidden
 AND NOT EXISTS (SELECT 1 FROM repeat_matches m WHERE m.article_id=a.id AND m.automatic=1)`;

export async function processRepeats() {
  if (running) {
    queued = true;
    return;
  }
  const saved = config();
  if (!saved || saved.mode === 'off') return;
  const db = getDb();
  const version = revision;
  let changed = false;
  running = true;
  error = '';
  try {
    const key = getGptKey();
    if (!key) throw Error('Missing OpenAI API key');
    const active = () => revision === version && key === getGptKey();
    const run = 'repeats:' + crypto.randomUUID();
    const api = reviewer(saved.model, key, (i, c, o) => recordUsage(run, saved.model, i, c, o));
    const pending = db.prepare(
      `SELECT ${fields},(${eligible}) candidate FROM articles a WHERE a.id>? ORDER BY a.id LIMIT 100`
    );
    const advance = db.prepare('UPDATE repeat_settings SET cursor=? WHERE id=1');
    const filters = getEnabledFilters();
    const content = db.prepare('SELECT title,rss_content,full_content FROM articles WHERE id=?');
    const visible = (id: number) => {
      if (!filters.length) return true;
      const row = content.get(id) as Parameters<typeof articleMatchesFilters>[0] | null;
      return row && !articleMatchesFilters(row, filters);
    };
    const decide = db.transaction((id: number, ids: number[]) => {
      // Recheck manual actions performed while the model was responding.
      if (
        ids.length >= saved.threshold &&
        db.prepare(`SELECT 1 FROM articles a WHERE a.id=? AND ${eligible}`).get(id)
      ) {
        const { n } = db
          .prepare(
            `SELECT count(*) n FROM articles a WHERE a.id IN (SELECT value FROM json_each(?)) AND ${humanRead}`
          )
          .get(JSON.stringify(ids)) as { n: number };
        if (n >= saved.threshold) {
          db.prepare('INSERT INTO repeat_matches(article_id,matches,automatic) VALUES(?,?,?)').run(
            id,
            n,
            Number(saved.mode === 'auto')
          );
          if (saved.mode === 'auto') db.prepare('UPDATE articles SET is_read=1 WHERE id=?').run(id);
          changed = true;
        }
      }
      advance.run(id);
    });
    let cursor = saved.cursor;
    let lookup: ReturnType<typeof buildReadIndex> | undefined;
    while (active()) {
      const rows = pending.all(cursor) as (Report & { candidate: number })[];
      if (!rows.length) break;
      if (!lookup) {
        // Pre-upgrade read articles have no timestamp. Use arrival time for those only.
        const cutoff = '-' + saved.days + ' days';
        const history = db
          .prepare(
            `SELECT ${fields} FROM articles a WHERE a.id IN (
          SELECT article_id FROM article_read_times WHERE read_at>=datetime('now',?)
          UNION SELECT id FROM articles WHERE created_at>=datetime('now',?)
          AND NOT EXISTS(SELECT 1 FROM article_read_times t WHERE t.article_id=articles.id)
        ) AND ${humanRead}`
          )
          .all(cutoff, cutoff) as Report[];
        lookup = buildReadIndex(history);
      }
      const cases: Comparison[] = [];
      for (const row of rows) {
        if (!row.candidate || !visible(row.id)) continue;
        const older = lookup(row);
        if (older.length >= saved.threshold) cases.push({ incoming: row, older });
      }
      // Up to 13 boolean properties per incoming report.
      const batchSize = 7;
      for (let offset = 0; offset < cases.length; offset += batchSize) {
        if (!active()) return;
        const batch = cases.slice(offset, offset + batchSize);
        const first = await api.match(batch);
        for (const [i, { incoming }] of batch.entries()) {
          if (!active()) return;
          let ids: number[] = [];
          if (first[i].length >= saved.threshold) {
            const [verified] = await api.match([{ incoming, older: first[i] }], true);
            if (!active()) return;
            if (verified.length >= saved.threshold && (await api.redundant(incoming, verified)))
              ids = verified.map((r) => r.id);
          }
          if (!active()) return;
          decide(incoming.id, ids);
        }
        if (changed) {
          notify();
          changed = false;
        }
      }
      cursor = rows[rows.length - 1].id;
      advance.run(cursor);
    }
  } catch (err) {
    if (version === revision)
      error =
        err instanceof Error &&
        /^(OpenAI HTTP \d{3} [\w-]*|Missing OpenAI API key)$/.test(err.message)
          ? err.message
          : 'Could not check previous stories. Pending articles stay visible until the next refresh.';
  } finally {
    running = false;
    if (changed) notify();
    if (queued) {
      queued = false;
      void processRepeats();
    }
  }
}
