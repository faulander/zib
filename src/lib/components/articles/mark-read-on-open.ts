import type { Article } from '$lib/types';
import { appStore } from '$lib/stores/app.svelte';
import { toast } from 'svelte-sonner';
import { READ_WRITE_HEADERS } from '$lib/client-version';

const pending = new Set<Promise<void>>();

// Closing the reader immediately must not fetch the unread list before the write.
export function waitForOpenReads() {
  return Promise.all(pending);
}

export function markReadOnOpen(article: Article): void {
  // A related article opened inside the reader may only have its own ID.
  const row =
    appStore.articles.find((item) => item.id === article.id) ??
    appStore.articles.find((item) => item.similar_ids?.includes(article.id)) ??
    article;
  const unread = row.similar_unread_ids ?? row.similar_ids ?? [];
  const ids = row.is_read ? [...unread] : [row.id, ...unread];
  if (!ids.length) return;

  appStore.updateArticleInList(row.id, { is_read: true, similar_unread_ids: [] });
  const write = saveReadGroup(row, ids);
  pending.add(write);
  void write.finally(() => pending.delete(write));
}

async function saveReadGroup(row: Article, ids: number[]) {
  // The batch endpoint accepts up to 1,000 explicit IDs per request.
  let saved = 0;
  try {
    while (saved < ids.length) {
      const batch = ids.slice(saved, saved + 1000);
      const response = await fetch('/api/mark-read', {
        method: 'POST',
        headers: READ_WRITE_HEADERS,
        body: JSON.stringify({ ids: batch })
      });
      if (!response.ok) throw new Error(`Mark read failed: ${response.status}`);
      saved += batch.length;
    }
  } catch (err) {
    console.error(`Failed to mark group for article ${row.id} as read:`, err);
    appStore.updateArticleInList(row.id, {
      is_read: row.is_read || saved > 0,
      similar_unread_ids: ids.slice(saved).filter((id) => id !== row.id)
    });
    toast.error('Could not mark all articles as read');
  }
  if (saved) window.dispatchEvent(new CustomEvent('reload-counts'));
}
