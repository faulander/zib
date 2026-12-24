<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '$lib/components/ui/button';
  import { Switch } from '$lib/components/ui/switch';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { suggestedRates, type Usage } from '$lib/event-prices';
  import type { topicStatus } from '$lib/server/topic-filter';
  let { gptKeyConfigured = $bindable() }: { gptKeyConfigured: boolean } = $props();
  type Status = ReturnType<typeof topicStatus>;
  const example =
    'Association football (soccer) in any language, including match reports, clubs, players, transfers, coaches, tournaments and governing bodies. Keep American football and other sports.';
  let status = $state<Status>();
  let enabled = $state(false);
  let archive = $state(false);
  let topics = $state('');
  let model = $state('');
  let key = $state('');
  let saving = $state(false);
  let failed = $state(false);
  const changed = $derived(
    status && (status.topics !== topics.trim() || status.model !== model.trim())
  );
  const rates = $derived.by(() => {
    const id = model.trim();
    if (status && Object.hasOwn(status.rates, id)) return status.rates[id];
    return Object.hasOwn(suggestedRates, id) ? suggestedRates[id] : null;
  });
  function amount(usage: Usage) {
    if (usage.unpriced && usage.unpriced === usage.requests) return 'Unpriced';
    return '$' + usage.usd.toFixed(5) + (usage.unpriced ? ' + unpriced' : '');
  }
  let active: AbortController | undefined;
  async function load(save = false) {
    if (saving || (active && !save)) return;
    active?.abort();
    const controller = new AbortController();
    active = controller;
    const timeout = setTimeout(() => controller.abort(), 15000);
    failed = false;
    if (save) saving = true;
    try {
      const res = await fetch(
        '/api/filters/topics',
        save
          ? {
              signal: controller.signal,
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                enabled,
                archive,
                topics,
                model,
                key: key.trim() || undefined
              })
            }
          : { signal: controller.signal }
      );
      const data = await res.json();
      if (active !== controller) return;
      if (!res.ok) throw Error(data.error || 'Could not load topic filter');
      if (!status || save) {
        enabled = data.enabled;
        archive = data.archive;
        topics = data.topics;
        model = data.model;
        key = '';
      }
      status = data;
      gptKeyConfigured = data.keyConfigured;
      failed = false;
      if (save) toast.success(enabled ? 'Topic filter saved' : 'Topic filter disabled');
    } catch (err) {
      if (active !== controller) return;
      failed = true;
      if (save) toast.error(err instanceof Error ? err.message : 'Could not save filter');
    } finally {
      clearTimeout(timeout);
      if (active === controller) {
        active = undefined;
        saving = false;
      }
    }
  }
  onMount(() => {
    void load();
    const timer = setInterval(() => {
      if (status?.running && !saving && !failed) void load();
    }, 4000);
    return () => {
      active?.abort();
      active = undefined;
      clearInterval(timer);
    };
  });
</script>

<section class="mb-6 space-y-3">
  <h2 class="text-lg font-semibold">Filters</h2>
  {#if failed}
    <p role="alert" class="text-sm text-muted-foreground">Could not refresh topic filter settings.</p>
    <Button variant="outline" onclick={() => load()}>Retry loading topic filter</Button>
  {:else if !status}
    <p class="text-sm text-muted-foreground">Loading topic filter…</p>
  {/if}
  {#if status}
    <fieldset disabled={saving} class="space-y-4 rounded-lg border p-4">
      <div class="flex items-center justify-between gap-4">
        <div class="space-y-1">
          <Label for="topic-toggle">GPT topic filter</Label>
          <p class="text-sm text-muted-foreground">
            Hide stories by subject, even when the headline uses different words or another
            language.
          </p>
        </div>
        <Switch id="topic-toggle" bind:checked={enabled} />
      </div>
      {#if enabled}
        <div class="space-y-2">
          <Label for="topics">What should ZiB hide?</Label>
          <textarea
            id="topics"
            rows="4"
            class="w-full rounded-md border bg-background p-3 text-sm"
            placeholder={example}
            bind:value={topics}
          ></textarea>
          {#if !topics.trim()}
            <Button size="sm" variant="outline" onclick={() => (topics = example)}
              >Use soccer example</Button
            >
          {/if}
        </div>
        <div class="space-y-2">
          <Label for="topic-model">OpenAI model</Label>
          <Input id="topic-model" bind:value={model} />
          <div class="flex flex-wrap gap-2">
            {#each Object.keys(suggestedRates) as suggestion (suggestion)}
              <Button size="sm" variant="outline" onclick={() => (model = suggestion)}
                >{suggestion}</Button
              >
            {/each}
          </div>
          <p class="text-xs text-muted-foreground">
            {#if rates}USD per million tokens · Input ${rates.input} · Cached ${rates.cached} · Output
              ${rates.output}{:else}Unknown rates. Token usage will still be recorded.{/if}
          </p>
        </div>
        {#if !gptKeyConfigured}
          <Label for="topic-key">OpenAI API key</Label>
          <Input
            id="topic-key"
            type="password"
            autocomplete="new-password"
            bind:value={key}
            placeholder="sk-…"
          />
          <p class="text-xs text-muted-foreground">
            Saved in the server database and shared with GPT grouping.
          </p>
        {/if}
        <label class="flex items-center gap-2 text-sm"
          ><input type="checkbox" bind:checked={archive} />Include older read articles ({status.archiveSize.toLocaleString()}
          articles in the full library)</label
        >
        <p class="text-sm text-muted-foreground">
          Saving sends up to {(archive
            ? status.archiveSize - (changed ? 0 : status.checked)
            : changed
              ? status.eligible
              : status.pending
          ).toLocaleString()} headlines and short RSS excerpts to OpenAI, then checks new arrivals. API
          charges apply. Proposed matches get a second paid check before hiding.
          {#if archive}Changing topics or model rechecks the full library.{:else}Changing topics or
            model rechecks unread articles and the past 24 hours.{/if}
        </p>
      {:else if status.enabled}
        <p class="text-sm text-muted-foreground">
          Save to restore hidden articles without changing their read status.
        </p>
      {/if}
      {#if enabled || status.enabled}
        <Button
          disabled={saving ||
            (enabled && (!topics.trim() || !model.trim() || (!gptKeyConfigured && !key.trim())))}
          onclick={() => load(true)}
          >{saving ? 'Saving…' : enabled ? 'Save topic filter' : 'Disable topic filter'}</Button
        >
      {/if}
      {#if status.enabled}
        <p role="status" class="text-sm">
          {status.error ||
            (status.running ? 'Checking articles… ' : '') +
              status.checked.toLocaleString() +
              ' checked · ' +
              status.hidden.toLocaleString() +
              ' hidden'}
        </p>
        {#if status.recent.length}
          <details class="text-sm">
            <summary class="cursor-pointer">Recent hidden articles</summary>
            <ul class="divide-y">
              {#each status.recent as article (article.id)}<li class="py-2">
                  {article.title} <span class="text-muted-foreground">· {article.source}</span>
                </li>{/each}
            </ul>
          </details>
        {/if}
      {/if}
      {#if enabled || status.usage.total.requests}
        <p class="text-xs text-muted-foreground">
          Estimated filtering costs · Latest run {amount(status.usage.last)} · This month (UTC) {amount(
            status.usage.month
          )} · All time {amount(status.usage.total)}
        </p>
      {/if}
    </fieldset>
  {/if}
</section>
