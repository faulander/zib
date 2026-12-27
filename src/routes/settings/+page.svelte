<script lang="ts">
  import type { PageData } from './$types';
  import type { Filter, Feed, Folder } from '$lib/types';
  import type { ThemeId } from '$lib/themes';
  import { Button } from '$lib/components/ui/button';
  import {
    ArrowLeft,
    Settings,
    Share2,
    FolderInput,
    Rss,
    Filter as FilterIcon,
    FileText,
    Folder as FolderIcon,
    TextSearch,
    Brain
  } from '@lucide/svelte';
  import { goto } from '$app/navigation';
  import { cn } from '$lib/utils';

  // Settings components
  import GeneralSettings from '$lib/components/settings/general-settings.svelte';
  import SharingSettings from '$lib/components/settings/sharing-settings.svelte';
  import ImportExportSettings from '$lib/components/settings/import-export-settings.svelte';
  import FoldersSettings from '$lib/components/settings/folders-settings.svelte';
  import FeedsSettings from '$lib/components/settings/feeds-settings.svelte';
  import ExcerptSettings from '$lib/components/settings/excerpt-settings.svelte';
  import TopicSettings from '$lib/components/settings/topic-settings.svelte';
  import FiltersSettings from '$lib/components/settings/filters-settings.svelte';
  import LogsSettings from '$lib/components/settings/logs-settings.svelte';
  import RepeatSettings from '$lib/components/settings/repeat-settings.svelte';
  import GroupingSettings from '$lib/components/settings/grouping-settings.svelte';
  import AiSettings from '$lib/components/settings/ai-settings.svelte';

  type SettingsSection =
    | 'general'
    | 'sharing'
    | 'excerpts'
    | 'ai'
    | 'import-export'
    | 'folders'
    | 'feeds'
    | 'filters'
    | 'logs';

  let activeSection = $state<SettingsSection>('general');

  let content: HTMLElement;

  function selectSection(section: SettingsSection) {
    activeSection = section;
    content.scrollTop = 0;
  }

  const sections = [
    { id: 'general' as const, label: 'General', icon: Settings },
    { id: 'sharing' as const, label: 'Sharing', icon: Share2 },
    { id: 'ai' as const, label: 'AI / Grouping', icon: Brain },
    { id: 'excerpts' as const, label: 'Anti-clickbait', icon: TextSearch },
    { id: 'import-export' as const, label: 'Import / Export', icon: FolderInput },
    { id: 'folders' as const, label: 'Folders', icon: FolderIcon },
    { id: 'feeds' as const, label: 'Feeds', icon: Rss },
    { id: 'filters' as const, label: 'Filters', icon: FilterIcon },
    { id: 'logs' as const, label: 'Logs', icon: FileText }
  ];

  let { data }: { data: PageData } = $props();

  interface FeedWithTTL extends Feed {
    effective_ttl_minutes: number;
    effective_ttl_display: string;
    statistics: {
      avg_articles_per_day: number;
      read_rate: number;
      engagement_rate: number;
      calculated_ttl_minutes: number | null;
      ttl_override_minutes: number | null;
      ttl_calculation_reason: string | null;
    } | null;
  }

  interface LogEntry {
    id: number;
    level: 'info' | 'warn' | 'error';
    category: string;
    message: string;
    details: string | null;
    created_at: string;
  }

  // State from server data
  let filters = $state<Filter[]>([]);
  let errorFeeds = $state<Feed[]>([]);
  let allFeeds = $state<FeedWithTTL[]>([]);
  let allFolders = $state<Folder[]>([]);
  let logs = $state<LogEntry[]>([]);
  let logCount = $state(0);
  let hideReadArticles = $state(false);
  let compactListView = $state(false);
  let autoMarkAsRead = $state(false);
  let highlightColorLight = $state('#fef3c7');
  let highlightColorDark = $state('#422006');
  let similarityThreshold = $state(0.65);
  let similarityThresholdEmbedding = $state(0.92);
  let fontSizeOffset = $state(0);
  let fontSizeOffsetMobile = $state(0);
  let skipAgeFilter = $state(false);
  let highlightMode = $state<'sort-first' | 'typographic' | 'both'>('typographic');
  let theme = $state<ThemeId>('default');
  let instapaperUsername = $state('');
  let groupingMethod = $state<'similarity' | 'gpt'>('similarity');
  let gptModel = $state('');
  let gptKeyConfigured = $state(false);
  let embeddingProvider = $state<'none' | 'ollama' | 'openai' | 'openai-compatible'>('none');
  let embeddingModel = $state('');
  let embeddingApiUrl = $state('');
  let embeddingRateLimit = $state(60);

  // Initialize from server data
  $effect(() => {
    filters = data.filters;
    errorFeeds = data.errorFeeds;
    allFeeds = data.allFeeds as FeedWithTTL[];
    allFolders = data.allFolders;
    logs = data.logs as LogEntry[];
    logCount = data.logCount;
    hideReadArticles = data.settings.hideReadArticles;
    compactListView = data.settings.compactListView;
    autoMarkAsRead = data.settings.autoMarkAsRead;
    highlightColorLight = data.settings.highlightColorLight;
    highlightColorDark = data.settings.highlightColorDark;
    similarityThreshold = data.settings.similarityThreshold;
    similarityThresholdEmbedding = data.settings.similarityThresholdEmbedding;
    fontSizeOffset = data.settings.fontSizeOffset;
    fontSizeOffsetMobile = data.settings.fontSizeOffsetMobile;
    skipAgeFilter = data.settings.skipAgeFilter;
    highlightMode = data.settings.highlightMode;
    theme = data.settings.theme;
    instapaperUsername = data.settings.instapaperUsername;
    groupingMethod = data.settings.groupingMethod;
    gptModel = data.settings.gptModel;
    gptKeyConfigured = data.settings.gptKeyConfigured;
    embeddingProvider = data.settings.embeddingProvider;
    embeddingModel = data.settings.embeddingModel;
    embeddingApiUrl = data.settings.embeddingApiUrl;
    embeddingRateLimit = data.settings.embeddingRateLimit;
  });
</script>

<div class="h-dvh bg-background flex flex-col md:flex-row">
  <!-- Sidebar -->
  <aside class="flex shrink-0 items-center gap-2 border-b bg-muted/30 p-2 md:w-56 md:flex-col md:items-stretch md:gap-0 md:overflow-y-auto md:border-b-0 md:border-r md:p-4">
    <div class="flex items-center gap-2 md:mb-6">
      <Button variant="ghost" size="icon" aria-label="Back to articles" class="max-md:size-11" onclick={() => goto('/')}>
        <ArrowLeft class="h-5 w-5" />
      </Button>
      <h1 class="sr-only md:not-sr-only md:text-lg md:font-bold">Settings</h1>
    </div>

    <select
      class="h-11 min-w-0 flex-1 rounded-lg border bg-background px-2 text-base font-medium md:hidden"
      aria-label="Settings section"
      value={activeSection}
      onchange={(event) => selectSection(event.currentTarget.value as SettingsSection)}
    >
      {#each sections as section (section.id)}
        <option value={section.id}>
          {section.label}{section.id === 'feeds' && errorFeeds.length ? ` (${errorFeeds.length})` : ''}
        </option>
      {/each}
    </select>
    <nav class="hidden space-y-1 md:block">
      {#each sections as section (section.id)}
        <button
          type="button"
          class={cn(
            'w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors text-left',
            activeSection === section.id
              ? 'bg-primary text-primary-foreground'
              : 'hover:bg-muted text-muted-foreground hover:text-foreground'
          )}
          onclick={() => selectSection(section.id)}
        >
          <section.icon class="h-4 w-4" />
          {section.label}
          {#if section.id === 'feeds' && errorFeeds.length > 0}
            <span class="ml-auto text-xs bg-yellow-500 text-yellow-950 rounded-full px-1.5">
              {errorFeeds.length}
            </span>
          {/if}
        </button>
      {/each}
    </nav>
    <form method="POST" action="/logout" class="md:mt-auto md:pt-4">
      <Button type="submit" variant="outline" class="w-full max-md:h-11 max-md:px-3">Sign out</Button>
    </form>
  </aside>

  <!-- Main content -->
  <main
    bind:this={content}
    class="min-h-0 min-w-0 flex-1 overflow-y-auto p-3 pb-[max(1rem,env(safe-area-inset-bottom))] [overflow-wrap:anywhere] sm:p-6"
  >
    <div
      class={activeSection === 'feeds' ||
      activeSection === 'logs' ||
      activeSection === 'filters' ||
      activeSection === 'folders'
        ? ''
        : 'max-w-2xl'}
    >
      {#if activeSection === 'general'}
        <GeneralSettings
          bind:hideReadArticles
          bind:compactListView
          bind:autoMarkAsRead
          bind:highlightColorLight
          bind:highlightColorDark
          bind:similarityThreshold
          bind:similarityThresholdEmbedding
          bind:fontSizeOffset
          bind:fontSizeOffsetMobile
          bind:skipAgeFilter
          bind:highlightMode
          bind:theme
          {groupingMethod}
          {embeddingProvider}
        />
      {:else if activeSection === 'sharing'}
        <SharingSettings bind:instapaperUsername />
      {:else if activeSection === 'excerpts'}
        <ExcerptSettings bind:gptKeyConfigured />
      {:else if activeSection === 'ai'}
        <GroupingSettings bind:groupingMethod bind:gptModel bind:gptKeyConfigured />
        <RepeatSettings bind:gptKeyConfigured />
        {#if groupingMethod === 'similarity'}
          <AiSettings
            bind:embeddingProvider
            bind:embeddingModel
            bind:embeddingApiUrl
            bind:embeddingRateLimit
          />
        {/if}
      {:else if activeSection === 'import-export'}
        <ImportExportSettings />
      {:else if activeSection === 'folders'}
        <FoldersSettings bind:folders={allFolders} bind:feeds={allFeeds} />
      {:else if activeSection === 'feeds'}
        <FeedsSettings bind:allFeeds bind:errorFeeds />
      {:else if activeSection === 'filters'}
        <TopicSettings bind:gptKeyConfigured />
        <FiltersSettings bind:filters />
      {:else if activeSection === 'logs'}
        <LogsSettings bind:logs bind:logCount />
      {/if}
    </div>
  </main>
</div>

<style>
  @media (width < 48rem) {
    /* Keep touch controls readable without automatic zoom on focus. */
    main :global(select),
    main :global(textarea),
    main :global(input:not([type='checkbox'], [type='radio'])) {
      font-size: 1rem;
    }

    main :global(select),
    main :global([data-slot='button']) {
      min-height: 2.75rem;
    }

    main :global([data-slot='button']) {
      min-width: 2.75rem;
      max-width: 100%;
      height: auto;
      white-space: normal;
    }
  }
</style>
