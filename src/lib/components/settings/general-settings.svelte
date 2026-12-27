<script lang="ts">
  import { Input } from '$lib/components/ui/input';
  import { Switch } from '$lib/components/ui/switch';
  import { Slider } from '$lib/components/ui/slider';
  import { Button } from '$lib/components/ui/button';
  import { toast } from 'svelte-sonner';
  import { appStore } from '$lib/stores/app.svelte';
  import { Minus, Plus } from '@lucide/svelte';
  import { THEMES, applyTheme, type ThemeId } from '$lib/themes';
  import { cn } from '$lib/utils';

  interface Props {
    hideReadArticles: boolean;
    compactListView: boolean;
    autoMarkAsRead: boolean;
    highlightColorLight: string;
    highlightColorDark: string;
    similarityThreshold: number;
    similarityThresholdEmbedding: number;
    fontSizeOffset: number;
    fontSizeOffsetMobile: number;
    skipAgeFilter: boolean;
    highlightMode: 'sort-first' | 'typographic' | 'both';
    theme: ThemeId;
    groupingMethod: string;
    embeddingProvider: string;
  }

  let {
    hideReadArticles = $bindable(),
    compactListView = $bindable(),
    autoMarkAsRead = $bindable(),
    highlightColorLight = $bindable(),
    highlightColorDark = $bindable(),
    similarityThreshold = $bindable(),
    similarityThresholdEmbedding = $bindable(),
    fontSizeOffset = $bindable(),
    fontSizeOffsetMobile = $bindable(),
    skipAgeFilter = $bindable(),
    highlightMode = $bindable(),
    theme = $bindable(),
    groupingMethod,
    embeddingProvider = 'none'
  }: Props = $props();

  const embeddingsActive = $derived(embeddingProvider !== 'none' && embeddingProvider !== '');

  // Two independent slider values
  let diceSliderValue = $state(0);
  let embeddingSliderValue = $state(0);

  $effect(() => { diceSliderValue = similarityThreshold; });
  $effect(() => { embeddingSliderValue = similarityThresholdEmbedding; });

  function handleDiceSliderCommit(value: number) {
    similarityThreshold = value;
    updateSetting('similarityThreshold', value);
    if (!embeddingsActive) {
      appStore.setSimilarityThreshold(value);
    }
  }

  function handleEmbeddingSliderCommit(value: number) {
    similarityThresholdEmbedding = value;
    updateSetting('similarityThresholdEmbedding', value);
    appStore.setSimilarityThreshold(value);
  }

  async function updateSetting(
    key:
      | 'hideReadArticles'
      | 'compactListView'
      | 'autoMarkAsRead'
      | 'highlightColorLight'
      | 'highlightColorDark'
      | 'similarityThreshold'
      | 'similarityThresholdEmbedding'
      | 'fontSizeOffset'
      | 'fontSizeOffsetMobile'
      | 'skipAgeFilter'
      | 'highlightMode'
      | 'theme',
    value: boolean | string | number
  ) {
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value })
      });

      if (res.ok) {
        if (key === 'hideReadArticles') {
          appStore.setHideReadArticles(value as boolean);
        } else if (key === 'compactListView') {
          appStore.setCompactListView(value as boolean);
        } else if (key === 'autoMarkAsRead') {
          appStore.setAutoMarkAsRead(value as boolean);
        } else if (key === 'highlightColorLight') {
          appStore.setHighlightColorLight(value as string);
        } else if (key === 'highlightColorDark') {
          appStore.setHighlightColorDark(value as string);
        } else if (key === 'similarityThreshold') {
          appStore.setSimilarityThreshold(value as number);
        } else if (key === 'fontSizeOffset') {
          appStore.setFontSizeOffset(value as number);
        } else if (key === 'fontSizeOffsetMobile') {
          appStore.setFontSizeOffsetMobile(value as number);
        } else if (key === 'highlightMode') {
          appStore.setHighlightMode(value as 'sort-first' | 'typographic' | 'both');
        } else if (key === 'theme') {
          applyTheme(value as ThemeId);
        }
      }
    } catch (err) {
      console.error('Failed to update setting:', err);
      toast.error('Failed to save setting');
    }
  }

  function adjustFontSize(delta: number) {
    const newValue = Math.max(-2, Math.min(2, fontSizeOffset + delta));
    fontSizeOffset = newValue;
    updateSetting('fontSizeOffset', newValue);
  }

  function adjustFontSizeMobile(delta: number) {
    const newValue = Math.max(-2, Math.min(2, fontSizeOffsetMobile + delta));
    fontSizeOffsetMobile = newValue;
    updateSetting('fontSizeOffsetMobile', newValue);
  }

  const fontSizeLabel = $derived(
    fontSizeOffset === 0
      ? 'Default'
      : fontSizeOffset > 0
        ? `+${fontSizeOffset}`
        : `${fontSizeOffset}`
  );

  const fontSizeMobileLabel = $derived(
    fontSizeOffsetMobile === 0
      ? 'Default'
      : fontSizeOffsetMobile > 0
        ? `+${fontSizeOffsetMobile}`
        : `${fontSizeOffsetMobile}`
  );
</script>

<section>
  <div class="mb-4">
    <h2 class="text-lg font-semibold">General</h2>
    <p class="text-sm text-muted-foreground">Display preferences</p>
  </div>

  <div class="space-y-3">
    <div class="p-4 border rounded-lg space-y-3">
      <div>
        <div class="font-medium">Theme</div>
        <div class="text-sm text-muted-foreground">
          Color palette. Light or dark variant follows the light/dark toggle.
        </div>
      </div>
      <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {#each THEMES as t (t.id)}
          <button
            type="button"
            class={cn(
              'rounded-lg border p-1.5 text-left transition-colors hover:bg-accent',
              theme === t.id && 'ring-2 ring-primary'
            )}
            aria-pressed={theme === t.id}
            onclick={() => {
              theme = t.id;
              updateSetting('theme', t.id);
            }}
          >
            <div class="flex h-10 overflow-hidden rounded-md border">
              {#each [false, true] as dark (dark)}
                <div
                  data-theme={t.id}
                  class={cn('flex flex-1 flex-col justify-center gap-1 px-2', dark && 'dark')}
                  style="background: var(--background)"
                >
                  <div class="h-1.5 w-3/4 rounded-full" style="background: var(--foreground)"></div>
                  <div class="flex gap-1">
                    <div class="h-1.5 w-4 rounded-full" style="background: var(--primary)"></div>
                    <div class="h-1.5 w-4 rounded-full" style="background: var(--muted-foreground)"></div>
                  </div>
                </div>
              {/each}
            </div>
            <div class="mt-1.5 px-0.5 text-sm">{t.label}</div>
          </button>
        {/each}
      </div>
    </div>

    <div class="flex items-center justify-between p-4 border rounded-lg">
      <div>
        <div class="font-medium">Hide read articles</div>
        <div class="text-sm text-muted-foreground">
          Only show unread articles in the article list
        </div>
      </div>
      <Switch
        checked={hideReadArticles}
        onCheckedChange={(checked) => {
          hideReadArticles = checked;
          updateSetting('hideReadArticles', checked);
        }}
      />
    </div>

    <div class="flex items-center justify-between p-4 border rounded-lg">
      <div>
        <div class="font-medium">Compact list view</div>
        <div class="text-sm text-muted-foreground">Reduce vertical spacing in list view</div>
      </div>
      <Switch
        checked={compactListView}
        onCheckedChange={(checked) => {
          compactListView = checked;
          updateSetting('compactListView', checked);
        }}
      />
    </div>

    <div class="flex flex-col gap-3 sm:flex-row sm:items-center justify-between p-4 border rounded-lg">
      <div>
        <div class="font-medium">List font size (desktop)</div>
        <div class="text-sm text-muted-foreground">Text size on screens 768px and wider</div>
      </div>
      <div class="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          class="h-8 w-8"
          onclick={() => adjustFontSize(-1)}
          disabled={fontSizeOffset <= -2}
        >
          <Minus class="h-4 w-4" />
        </Button>
        <span class="w-16 text-center font-mono text-sm">{fontSizeLabel}</span>
        <Button
          variant="outline"
          size="icon"
          class="h-8 w-8"
          onclick={() => adjustFontSize(1)}
          disabled={fontSizeOffset >= 2}
        >
          <Plus class="h-4 w-4" />
        </Button>
      </div>
    </div>

    <div class="flex flex-col gap-3 sm:flex-row sm:items-center justify-between p-4 border rounded-lg">
      <div>
        <div class="font-medium">List font size (mobile)</div>
        <div class="text-sm text-muted-foreground">Text size on screens smaller than 768px</div>
      </div>
      <div class="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          class="h-8 w-8"
          onclick={() => adjustFontSizeMobile(-1)}
          disabled={fontSizeOffsetMobile <= -2}
        >
          <Minus class="h-4 w-4" />
        </Button>
        <span class="w-16 text-center font-mono text-sm">{fontSizeMobileLabel}</span>
        <Button
          variant="outline"
          size="icon"
          class="h-8 w-8"
          onclick={() => adjustFontSizeMobile(1)}
          disabled={fontSizeOffsetMobile >= 2}
        >
          <Plus class="h-4 w-4" />
        </Button>
      </div>
    </div>

    <div class="flex items-center justify-between p-4 border rounded-lg">
      <div>
        <div class="font-medium">Auto-mark as read</div>
        <div class="text-sm text-muted-foreground">
          Automatically mark articles as read when scrolling past them
        </div>
      </div>
      <Switch
        checked={autoMarkAsRead}
        onCheckedChange={(checked) => {
          autoMarkAsRead = checked;
          updateSetting('autoMarkAsRead', checked);
        }}
      />
    </div>

    <div class="flex items-center justify-between p-4 border rounded-lg">
      <div>
        <div class="font-medium">Import old articles</div>
        <div class="text-sm text-muted-foreground">
          Allow importing articles older than 7 days when refreshing feeds
        </div>
      </div>
      <Switch
        checked={skipAgeFilter}
        onCheckedChange={(checked) => {
          skipAgeFilter = checked;
          updateSetting('skipAgeFilter', checked);
        }}
      />
    </div>

    <div class="p-4 border rounded-lg space-y-3">
      <div>
        <div class="font-medium">Highlighted feeds</div>
        <div class="text-sm text-muted-foreground">
          How articles from highlighted feeds are displayed
        </div>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button
          variant={highlightMode === 'typographic' ? 'default' : 'outline'}
          size="sm"
          onclick={() => { highlightMode = 'typographic'; updateSetting('highlightMode', 'typographic'); }}
        >
          Visual emphasis
        </Button>
        <Button
          variant={highlightMode === 'sort-first' ? 'default' : 'outline'}
          size="sm"
          onclick={() => { highlightMode = 'sort-first'; updateSetting('highlightMode', 'sort-first'); }}
        >
          Sort first
        </Button>
        <Button
          variant={highlightMode === 'both' ? 'default' : 'outline'}
          size="sm"
          onclick={() => { highlightMode = 'both'; updateSetting('highlightMode', 'both'); }}
        >
          Both
        </Button>
      </div>
    </div>

    <div class="p-4 border rounded-lg space-y-4">
      <div>
        <div class="font-medium">Similar articles grouping</div>
        {#if groupingMethod === 'gpt'}
          <p class="text-sm text-muted-foreground">GPT groups reports by event. Change the model in AI / Grouping.</p>
        {:else}
        <div class="text-sm text-muted-foreground">
          Group articles about the same topic together. Set to 0 to disable.
        </div>
        {/if}
      </div>

      {#if groupingMethod !== 'gpt'}
      {#if embeddingsActive}
        <div class="space-y-3">
          <div class="flex items-center justify-between">
            <span class="text-sm">
              Embedding threshold
              <span class="text-xs text-muted-foreground ml-1">(cosine similarity)</span>
            </span>
            <span class="text-sm font-mono tabular-nums">{Math.round(embeddingSliderValue * 100)}%</span>
          </div>
          <Slider
            type="single"
            bind:value={embeddingSliderValue}
            min={0.80}
            max={0.98}
            step={0.01}
            onValueCommit={handleEmbeddingSliderCommit}
          />
          <div class="flex justify-between text-xs text-muted-foreground">
            <span>Loose (80%)</span>
            <span>Strict (98%)</span>
          </div>
        </div>
      {/if}

      <div class="space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-sm">
            Title threshold
            <span class="text-xs text-muted-foreground ml-1">
              (Dice coefficient{#if embeddingsActive}, fallback{/if})
            </span>
          </span>
          <span class="text-sm font-mono tabular-nums">
            {diceSliderValue === 0 ? 'Off' : `${Math.round(diceSliderValue * 100)}%`}
          </span>
        </div>
        <Slider
          type="single"
          bind:value={diceSliderValue}
          min={0}
          max={1}
          step={0.05}
          onValueCommit={handleDiceSliderCommit}
        />
        <div class="flex justify-between text-xs text-muted-foreground">
          <span>Off</span>
          <span>Strict (90%+)</span>
        </div>
      </div>
      {/if}
    </div>

    <div class="p-4 border rounded-lg space-y-4">
      <div>
        <div class="font-medium">Highlight color</div>
        <div class="text-sm text-muted-foreground">Color used for hover states on articles</div>
      </div>

      <div class="grid sm:grid-cols-2 gap-4">
        <div class="space-y-2">
          <label for="highlight-light" class="text-sm font-medium">Light mode</label>
          <div class="flex gap-2">
            <input
              type="color"
              id="highlight-light-picker"
              value={highlightColorLight}
              onchange={(e) => {
                highlightColorLight = e.currentTarget.value;
                updateSetting('highlightColorLight', e.currentTarget.value);
              }}
              class="w-10 h-10 rounded border cursor-pointer"
            />
            <Input
              id="highlight-light"
              type="text"
              value={highlightColorLight}
              oninput={(e) => {
                const val = e.currentTarget.value;
                if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                  highlightColorLight = val;
                  updateSetting('highlightColorLight', val);
                } else {
                  highlightColorLight = val;
                }
              }}
              onblur={(e) => {
                const val = e.currentTarget.value;
                if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                  updateSetting('highlightColorLight', val);
                }
              }}
              placeholder="#fef3c7"
              class="flex-1 font-mono"
            />
          </div>
        </div>

        <div class="space-y-2">
          <label for="highlight-dark" class="text-sm font-medium">Dark mode</label>
          <div class="flex gap-2">
            <input
              type="color"
              id="highlight-dark-picker"
              value={highlightColorDark}
              onchange={(e) => {
                highlightColorDark = e.currentTarget.value;
                updateSetting('highlightColorDark', e.currentTarget.value);
              }}
              class="w-10 h-10 rounded border cursor-pointer"
            />
            <Input
              id="highlight-dark"
              type="text"
              value={highlightColorDark}
              oninput={(e) => {
                const val = e.currentTarget.value;
                if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                  highlightColorDark = val;
                  updateSetting('highlightColorDark', val);
                } else {
                  highlightColorDark = val;
                }
              }}
              onblur={(e) => {
                const val = e.currentTarget.value;
                if (/^#[0-9A-Fa-f]{6}$/.test(val)) {
                  updateSetting('highlightColorDark', val);
                }
              }}
              placeholder="#422006"
              class="flex-1 font-mono"
            />
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
