import { attachPreviousReads } from '$lib/server/repeats';
import { attachExcerpts } from '$lib/server/excerpts';
import { getEventPage } from '$lib/server/event-page';
import { getSetting } from '$lib/server/settings';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getArticles, getUnreadCounts } from '$lib/server/articles';
import { groupSimilarArticles, flattenGroups } from '$lib/server/similarity';
import type { ArticleFilters } from '$lib/types';

export const GET: RequestHandler = async ({ url }) => {
  const filters: ArticleFilters = {};

  const feedId = url.searchParams.get('feed_id');
  if (feedId) filters.feed_id = parseInt(feedId);

  const folderId = url.searchParams.get('folder_id');
  if (folderId) filters.folder_id = parseInt(folderId);

  const isRead = url.searchParams.get('is_read');
  if (isRead !== null) filters.is_read = isRead === 'true';

  const isStarred = url.searchParams.get('is_starred');
  if (isStarred !== null) filters.is_starred = isStarred === 'true';

  const isSaved = url.searchParams.get('is_saved');
  if (isSaved !== null) filters.is_saved = isSaved === 'true';

  const limit = url.searchParams.get('limit');
  if (limit) filters.limit = parseInt(limit);

  // Cursor-based pagination
  const beforeDate = url.searchParams.get('before_date');
  if (beforeDate) filters.before_date = beforeDate;

  const beforeId = url.searchParams.get('before_id');
  if (beforeId) filters.before_id = parseInt(beforeId);

  const beforeHighlightRank = url.searchParams.get('before_highlight_rank');
  if (beforeHighlightRank !== null) filters.before_highlight_rank = parseInt(beforeHighlightRank);

  const search = url.searchParams.get('search');
  if (search) filters.search = search;

  // Special endpoint for counts
  if (url.searchParams.get('counts') === 'true') {
    const counts = getUnreadCounts();
    return json(counts);
  }

  const groupSimilar = url.searchParams.get('group_similar');
  const useEvents = groupSimilar === 'true' && getSetting('groupingMethod') === 'gpt';
  const articles = useEvents ? getEventPage(filters, getSetting('gptModel')) : getArticles(filters);
  attachExcerpts(articles);
  attachPreviousReads(articles);
  const requestedLimit = filters.limit || 50;
  const hasMore = articles.length >= requestedLimit;
  // The cursor must refer to the last raw result, not the last displayed
  // group representative (which may be the first article in the page).
  const last = articles.at(-1);
  const nextCursor = last
    ? {
        date: last.published_at || last.created_at,
        id: last.id,
        highlightRank: last.is_feed_highlighted ? 0 : 1
      }
    : null;

  // Group similar articles if requested
  if (!useEvents && groupSimilar === 'true') {
    const groups = groupSimilarArticles(articles, 1);
    const flattenedArticles = flattenGroups(groups);
    return json({ articles: flattenedArticles, hasMore, nextCursor });
  }

  // For backwards compatibility, also return with metadata structure
  return json({ articles, hasMore, nextCursor });
};
