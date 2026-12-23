import { getDb } from './db';
import { getArticles } from './articles';
import { flattenGroups } from './similarity';
import type { Article, ArticleFilters } from '$lib/types';

// Fetch only events touched by this page. Apply the same filters and sort to
// their full membership so every page agrees on the visible representative.
export function getEventMembers(ids: number[], filters: ArticleFilters, model: string) {
  const members = getDb()
    .prepare(
      `SELECT e.article_id,e.event_id FROM article_events e
 WHERE e.model=? AND e.event_id IN (
 SELECT event_id FROM article_events WHERE model=? AND article_id IN (SELECT value FROM json_each(?))
 )`
    )
    .all(model, model, JSON.stringify(ids)) as { article_id: number; event_id: number }[];
  const result = new Map<number, Article[]>();
  const byEvent = new Map<number, Article[]>();
  const events = new Map(members.map((m) => [m.article_id, m.event_id]));
  if (!events.size) return result;
  const visible = getArticles({ ...filters, before_date: undefined, limit: events.size }, [
    ...events.keys()
  ]);
  for (const a of visible) {
    const event = events.get(a.id)!;
    const list = byEvent.get(event) ?? [];
    list.push(a);
    byEvent.set(event, list);
    result.set(a.id, list);
  }
  return result;
}

export function getEventPage(filters: ArticleFilters, model: string) {
  const limit = filters.limit || 50;
  const cursor = { ...filters, limit: Math.max(limit, 10) };
  const page: Article[] = [];
  while (page.length < limit) {
    const rows = getArticles(cursor);
    if (!rows.length) break;
    const members = getEventMembers(
      rows.map((a) => a.id),
      filters,
      model
    );
    for (const main of rows) {
      const group = members.get(main.id);
      if (group && group[0].id !== main.id) continue;
      page.push(...flattenGroups([{ main, similar: group?.slice(1) ?? [] }]));
      if (page.length === limit) break;
    }
    const last = rows.at(-1)!;
    if (rows.length < cursor.limit || !last.published_at) break;
    cursor.before_date = last.published_at;
    cursor.before_id = last.id;
    cursor.before_highlight_rank = last.is_feed_highlighted ? 0 : 1;
  }
  return page;
}
