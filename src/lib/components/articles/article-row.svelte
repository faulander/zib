<script lang="ts">
  import type { Article } from '$lib/types';
  import { appStore } from '$lib/stores/app.svelte';
  import { markReadOnOpen } from './mark-read-on-open';
  import { cn } from '$lib/utils';
  import { BookmarkPlus, Loader2, Layers, Bookmark } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import { Badge } from '$lib/components/ui/badge';

  interface Props {
    article: Article;
  }

  let { article }: Props = $props();
  let isSaving = $state(false);

  function formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return '';

    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);

    // If today, show relative time
    if (date.toDateString() === now.toDateString()) {
      if (diffMins < 1) return 'now';
      if (diffMins < 60) return `${diffMins}m`;
      return `${diffHours}h`;
    }

    // If yesterday
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === yesterday.toDateString()) {
      return 'yesterday';
    }

    // Otherwise show date
    return date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric'
    });
  }

  const publishedDate = $derived(formatDate(article.published_at));

  // Font size classes based on offset: -2, -1, 0, +1, +2
  const fontSizeClass = $derived(() => {
    switch (appStore.effectiveFontSizeOffset) {
      case -2:
        return 'text-xs'; // 12px
      case -1:
        return 'text-[13px]'; // 13px
      case 0:
        return 'text-sm'; // 14px (default)
      case 1:
        return 'text-[15px]'; // 15px
      case 2:
        return 'text-base'; // 16px
      default:
        return 'text-sm';
    }
  });

  function handleClick() {
    markReadOnOpen(article);
    appStore.selectArticle(article.id);
  }

  async function saveToInstapaper(e: MouseEvent) {
    e.stopPropagation();
    if (isSaving) return;

    isSaving = true;
    try {
      const res = await fetch(`/api/articles/${article.id}/instapaper`, {
        method: 'POST'
      });

      if (res.ok) {
        toast.success('Saved to Instapaper');
      } else {
        const data = await res.json();
        toast.error(data.error || 'Failed to save');
      }
    } catch {
      toast.error('Failed to save to Instapaper');
    } finally {
      isSaving = false;
    }
  }

  async function toggleSaved(e?: MouseEvent) {
    e?.stopPropagation();
    const newValue = !article.is_saved;
    await fetch(`/api/articles/${article.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_saved: newValue })
    });
    appStore.updateArticleInList(article.id, { is_saved: newValue });
    appStore.adjustSavedTotal(newValue ? 1 : -1);
  }

  const focused = $derived(appStore.articles[appStore.focusedArticleIndex]?.id === article.id);
  const showTypographic = $derived(
    article.is_feed_highlighted &&
    (appStore.highlightMode === 'typographic' || appStore.highlightMode === 'both')
  );
</script>

<div
  data-article-id={article.id}
  data-is-read={article.is_read && !article.similar_unread_ids?.length}
  class={cn(
    'w-full text-left px-4 transition-colors cursor-pointer article-row-hover flex items-center gap-3',
    appStore.compactListView ? 'py-1 sm:py-1' : 'py-1.5 sm:py-2',
    article.is_read && !appStore.showSavedOnly && 'text-muted-foreground',
    focused && 'ring-2 ring-primary ring-inset bg-accent/50',
    showTypographic && 'feed-highlight-row'
  )}
  role="button"
  tabindex="0"
  onclick={handleClick}
  onkeydown={(e) => e.key === 'Enter' && handleClick()}
>
  {#if article.feed_title}
    <span class={cn('text-xs opacity-60 truncate w-28 shrink-0 hidden sm:inline', showTypographic && 'feed-highlight-text')}>{article.feed_title}</span>
  {/if}

  <div class="flex-1 min-w-0">
    <!-- Mobile: feed title + date row -->
    <div class="flex items-center gap-2 sm:hidden">
      {#if article.feed_title}
        <span class={cn('text-xs opacity-60 truncate flex-1', showTypographic && 'feed-highlight-text')}>{article.feed_title}</span>
      {/if}
      <span class="text-xs opacity-60 shrink-0">{publishedDate}</span>
    </div>

    <div class="flex items-center gap-2">
      <h3 class={cn(fontSizeClass(), 'truncate flex-1 min-w-0', !article.is_read && 'font-semibold')}>
        {#if appStore.excerptProgress.id === article.id}
          <span role="status" title="Generating excerpt…" class="mr-1 inline-flex align-middle text-primary">
            <Loader2 class="size-3.5 motion-safe:animate-spin" aria-hidden="true" />
            <span class="sr-only">Generating excerpt…</span>
          </span>
        {/if}
        {article.title}
      </h3>
      {#if article.previousReads}
        <Badge variant="secondary" class="shrink-0 text-xs" title="Previous articles marked read about this story">
          Already read ×{article.previousReads}
        </Badge>
      {/if}
      {#if article.similar_count && article.similar_count > 0}
        <Badge variant="secondary" class="shrink-0 gap-1 text-xs">
          <Layers class="h-3 w-3" />
          +{article.similar_count}
        </Badge>
      {/if}
    </div>
    {#if article.excerpt}
      <p class="mt-0.5 text-muted-foreground leading-snug break-words"
        style:font-size={`${12 + appStore.effectiveFontSizeOffset}px`}
        title="AI-generated excerpt">{article.excerpt}</p>
    {/if}
  </div>

  <button
    type="button"
    class="shrink-0 p-1 rounded hover:bg-muted transition-colors opacity-60 hover:opacity-100 hidden sm:inline-flex"
    onclick={(e) => { e.stopPropagation(); toggleSaved(); }}
    title={article.is_saved ? 'Remove from saved' : 'Save for later'}
  >
    <Bookmark class={cn('h-4 w-4', article.is_saved && 'fill-current')} />
  </button>

  {#if appStore.instapaperEnabled}
    <button
      type="button"
      class="shrink-0 p-1 rounded hover:bg-muted transition-colors opacity-60 hover:opacity-100 disabled:opacity-40 hidden sm:inline-flex"
      onclick={saveToInstapaper}
      title="Save to Instapaper"
      disabled={isSaving}
    >
      {#if isSaving}
        <Loader2 class="h-4 w-4 animate-spin" />
      {:else}
        <BookmarkPlus class="h-4 w-4" />
      {/if}
    </button>
  {/if}

  <span class="text-xs opacity-60 shrink-0 w-16 text-right hidden sm:inline">{publishedDate}</span>
</div>
