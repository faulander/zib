import { processRepeats } from './repeats';
import { processExcerpts } from './excerpts';
import { processTopics } from './topic-filter';
import { recordUsage } from './event-costs';
import { getDb } from './db';
import { getSetting, getGptKey } from './settings';
import { contexts, payload, request, resolveGroups } from './event-matching';
import { serverEvents, EVENTS } from './events';
import { logger } from './logger';
import { processNewEmbeddings } from './embedding-job';

type Row = { id: number; title: string; excerpt: string; event_id: number | null };
let running = false;
let queued = false;
let error = '';
let processed = 0;

export function eventStatus() {
  return { running, error, processed };
}

export async function processGrouping() {
  void processTopics().then(() => {
    void processRepeats();
    void processExcerpts();
  });
  if (getSetting('groupingMethod') === 'gpt') return processEvents();
  return processNewEmbeddings();
}

export async function processEvents() {
  if (running) {
    queued = true;
    return;
  }
  running = true;
  error = '';
  processed = 0;
  try {
    do {
      queued = false;
      if (getSetting('groupingMethod') !== 'gpt') return;
      const run = crypto.randomUUID();
      const model = getSetting('gptModel');
      const key = getGptKey();
      if (!key) throw Error('Missing OpenAI API key');
      const active = () =>
        getSetting('groupingMethod') === 'gpt' &&
        getSetting('gptModel') === model &&
        getGptKey() === key;
      const db = getDb();
      const rows = db
        .prepare(
          `SELECT a.id,a.title,a.feed_id,a.image_url,a.published_at AS date,substr(coalesce(a.rss_content,''),1,3000) AS excerpt,e.event_id
 FROM articles a LEFT JOIN article_events e ON e.article_id=a.id AND e.model=?
 WHERE a.published_at>=? AND a.published_at<=?
 ORDER BY e.event_id IS NULL,a.published_at,a.id`
        )
        .all(
          model,
          new Date(Date.now() - 86400000).toISOString(),
          new Date().toISOString()
        ) as Row[];
      const start = rows.findIndex((r) => r.event_id === null);
      if (start < 0) continue;
      for (const row of rows) {
        row.title = row.title.slice(0, 300);
        row.excerpt = row.excerpt
          .replace(/<[^>]*>/g, ' ')
          .replace(/&nbsp;/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 140);
      }
      const batches = contexts(rows, start);
      const decisions: Record<number, Record<string, boolean>> = {};
      const initial = rows.slice(0, start).map((r) => r.event_id!);
      const insert = db.prepare(
        'INSERT OR IGNORE INTO article_events(model,article_id,event_id) SELECT ?,id,? FROM articles WHERE id=?'
      );
      let saved = start;
      function commit(end: number) {
        if (end <= saved) return;
        const { anchors } = resolveGroups(rows, batches, decisions, initial);
        const ids = [...initial];
        db.transaction(() => {
          for (let i = start; i < end; i++) {
            const root = anchors[i];
            ids[i] = root === i ? rows[i].id : ids[root];
            if (i >= saved) insert.run(model, ids[i], rows[i].id);
          }
        })();
        processed += end - saved;
        saved = end;
      }
      // Checkpoint only articles with all pair decisions, including across batch boundaries.
      commit(batches[0]?.[0][1] ?? rows.length);
      for (const [index, pairs] of batches.entries()) {
        if (!active()) break;
        const result = await request(payload(pairs, rows, model), key, (input, cached, output) =>
          recordUsage(run, model, input, cached, output)
        );
        if (!active()) break;
        decisions[index] = result.groups;
        commit(batches[index + 1]?.[0][1] ?? rows.length);
      }
    } while (queued);
  } catch (err) {
    const message = err instanceof Error ? err.message : '';
    error =
      /^(OpenAI HTTP \d{3}( [\w-]*)?|Incomplete response: \w+|Missing OpenAI API key|Invalid event decisions|Missing structured output)$/.test(
        message
      )
        ? message
        : 'Could not classify articles. Check the connection, model and API key.';
    logger.error('system', 'GPT grouping failed', { error });
  } finally {
    running = false;
    if (processed) serverEvents.emit(EVENTS.ARTICLES_UPDATED, { grouped: processed });
  }
}
