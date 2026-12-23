<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '$lib/components/ui/button';
  import { Label } from '$lib/components/ui/label';
  import { Input } from '$lib/components/ui/input';
  import { toast } from 'svelte-sonner';
  import { suggestedRates, type Usage } from '$lib/event-prices';
  import type { excerptStatus } from '$lib/server/excerpts';
  type Status = ReturnType<typeof excerptStatus>;
  let { gptKeyConfigured = $bindable() }: { gptKeyConfigured: boolean } = $props();
  let status = $state<Status>();
  let mode = $state<Status['mode']>('off');
  let model = $state('');
  let countedModel = $state('');
  let key = $state('');
  let saving = $state(false);
  let failed = $state(false);
  let serial = 0;
  const rates = $derived.by(() => {
    const id = model.trim();
    if (status && Object.hasOwn(status.rates, id)) return status.rates[id];
    return Object.hasOwn(suggestedRates, id) ? suggestedRates[id] : null;
  });
  const periods = [
    ['last', 'Latest run'],
    ['month', 'This month · UTC'],
    ['total', 'All time']
  ] as const;
  function amount(u: Usage) {
    if (u.unpriced === u.requests && u.requests) return 'Unpriced';
    return '$' + u.usd.toFixed(5) + (u.unpriced ? ' + unpriced' : '');
  }
  async function load(save = false) {
    if (saving) return;
    const id = ++serial;
    const selected = model.trim();
    saving = save;
    try {
      const res = await fetch(
        '/api/excerpts' + (!save && selected ? '?model=' + encodeURIComponent(selected) : ''),
        save
          ? {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode,
                model: mode === 'off' ? status?.model : selected,
                key: key.trim() || undefined
              })
            }
          : {}
      );
      const data = await res.json();
      if (id !== serial) return;
      if (!res.ok) throw Error(data.error || 'Could not load excerpt settings');
      if (!status || save) {
        mode = data.mode;
        model = data.model;
        key = '';
      }
      countedModel = save || !selected ? data.model : selected;
      gptKeyConfigured = data.keyConfigured;
      status = data;
      failed = false;
      if (save) toast.success(mode === 'off' ? 'Excerpts disabled' : 'Excerpt settings saved');
    } catch (err) {
      if (id !== serial) return;
      failed = !save;
      toast.error(err instanceof Error ? err.message : 'Could not load excerpt settings');
    } finally {
      if (id === serial) saving = false;
    }
  }
  onMount(() => {
    void load();
    const timer = setInterval(() => {
      if (status?.running && !failed) void load();
    }, 5000);
    return () => {
      serial++;
      clearInterval(timer);
    };
  });
  $effect(() => {
    if (
      !status ||
      mode === 'off' ||
      saving ||
      failed ||
      !model.trim() ||
      countedModel === model.trim()
    )
      return;
    const timer = setTimeout(() => void load(), 400);
    return () => clearTimeout(timer);
  });
</script>

<section class="space-y-4">
  <div>
    <h2 class="text-lg font-semibold">Anti-clickbait</h2>
    <p class="text-sm text-muted-foreground">
      Show one sentence below the headline in list view, in the headline’s language.
    </p>
  </div>
  {#if failed}
    <Button variant="outline" onclick={() => load()}>Retry loading settings</Button>
  {:else if !status}
    <p class="text-sm text-muted-foreground">Loading excerpt settings…</p>
  {/if}
  {#if status}
    <fieldset disabled={saving} class="space-y-4 rounded-lg border p-4">
      <div class="space-y-2">
        <Label for="excerpt-mode">Generate excerpts for</Label>
        <select
          id="excerpt-mode"
          bind:value={mode}
          class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          style="color-scheme:light dark"
        >
          <option value="off">Off</option>
          <option value="clickbait">Clickbait headlines only</option>
          <option value="all">All articles</option>
        </select>
        {#if mode === 'clickbait'}
          <p class="text-xs text-muted-foreground">
            ZiB looks for questions, cliffhangers and common teaser phrases in German and English.
            This step runs locally.
          </p>
        {/if}
      </div>
      <div class="rounded-md bg-muted/50 p-3">
        <p class="mb-1 text-xs text-muted-foreground">List preview</p>
        <div class="text-sm font-semibold">
          The Rings of Power: Wer steht in Staffel 4 im Fokus?
        </div>
        {#if mode !== 'off'}<p class="mt-0.5 text-xs text-muted-foreground">
            König Ar-Pharazôn dürfte in Staffel 4 im Mittelpunkt stehen.
          </p>{/if}
      </div>
      {#if mode !== 'off'}
        <div class="space-y-2">
          <Label for="excerpt-model">OpenAI model</Label>
          <Input id="excerpt-model" bind:value={model} placeholder="Enter a model ID" />
          <div class="flex flex-wrap gap-2">
            {#each Object.keys(suggestedRates) as suggestion (suggestion)}
              <Button
                size="sm"
                variant={model === suggestion ? 'secondary' : 'outline'}
                onclick={() => (model = suggestion)}>{suggestion}</Button
              >
            {/each}
          </div>
          <p class="text-xs text-muted-foreground">
            Choose a suggestion or enter a Responses API model with structured output support.
          </p>
          <p class="text-xs text-muted-foreground">
            {#if rates}USD per million tokens · Input ${rates.input} · Cached ${rates.cached} · Output
              ${rates.output}{:else}Unknown rates. Token usage will still be recorded.{/if}
          </p>
        </div>
        {#if !gptKeyConfigured}
          <Label for="excerpt-key">OpenAI API key</Label>
          <Input
            id="excerpt-key"
            type="password"
            autocomplete="new-password"
            bind:value={key}
            placeholder="sk-…"
          />
          <p class="text-xs text-muted-foreground">
            Stored in SQLite and shared with GPT grouping and filtering.
          </p>
        {/if}
        <div class="space-y-1 text-sm">
          <p class="font-medium">
            {#if countedModel === model.trim()}{status.pending[mode].toLocaleString()} eligible articles
              published or imported in the past 24 hours{:else}Checking eligibility…{/if}
          </p>
          <p class="text-muted-foreground">
            Saving starts paid processing and checks new arrivals after refreshes. ZiB may fetch
            publisher pages and sends the headline and up to 6,000 characters to OpenAI. Cached
            results are reused per model.
          </p>
          <p class="text-muted-foreground">
            When no supporting passage can be verified, the line stays blank. AI answers can still
            be wrong.
          </p>
        </div>
      {/if}
      <Button
        disabled={saving ||
          (mode !== 'off' &&
            (!model.trim() || model.trim() !== countedModel || (!gptKeyConfigured && !key.trim())))}
        onclick={() => load(true)}
        >{saving
          ? 'Saving…'
          : mode === 'off'
            ? 'Save settings'
            : 'Save and generate excerpts'}</Button
      >
      {#if status.mode !== 'off'}
        <p role="status" class="text-sm text-muted-foreground">
          {status.error ||
            (status.running ? 'Processing… ' : 'Last run · ') +
              status.checked +
              ' checked · ' +
              status.generated +
              ' excerpts'}
        </p>
      {/if}
    </fieldset>
    {#if mode !== 'off' || status.usage.total.requests}
      <div class="space-y-3 rounded-lg border p-4">
        <h3 class="font-medium">Estimated excerpt costs · USD</h3>
        <div class="grid gap-3 sm:grid-cols-3">
          {#each periods as [period, label] (period)}
            {@const usage = status.usage[period]}
            <div>
              <p class="text-xs text-muted-foreground">{label}</p>
              <p class="font-semibold tabular-nums">{amount(usage)}</p>
              <p class="text-xs text-muted-foreground">
                {usage.requests} requests · {(usage.input + usage.output).toLocaleString()} tokens
              </p>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  {/if}
</section>
