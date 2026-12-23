<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { suggestedRates, type Usage } from '$lib/event-prices';
  import type { repeatStatus, RepeatConfig } from '$lib/server/repeats';
  let { gptKeyConfigured = $bindable() }: { gptKeyConfigured: boolean } = $props();
  let status = $state<ReturnType<typeof repeatStatus>>();
  let form = $state<RepeatConfig>({ mode: 'off', days: 7, threshold: 3, model: '' });
  let key = $state('');
  let busy = $state(false);
  let failed = $state(false);
  let requestId = 0;
  const selectClass = 'h-9 w-full rounded-md border border-input bg-background px-3 text-sm';
  function price(u: Usage) {
    if (u.unpriced && u.unpriced === u.requests) return 'Unpriced';
    return '$' + u.usd.toFixed(5) + (u.unpriced ? ' + unpriced' : '');
  }
  async function load(method = 'GET', id?: number) {
    if (busy) return;
    const token = ++requestId;
    busy = method !== 'GET';
    try {
      const res = await fetch('/api/repeats', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body:
          method === 'GET'
            ? undefined
            : JSON.stringify(
                method === 'DELETE'
                  ? { id }
                  : {
                      ...form,
                      model: form.model.trim() || status?.model,
                      key: form.mode !== 'off' && !gptKeyConfigured ? key.trim() : undefined
                    }
              )
      });
      const data = await res.json();
      if (token !== requestId) return;
      if (!res.ok) throw Error(data.error || 'Could not load previous story settings');
      if (!status || method === 'PUT') {
        const { mode, days, threshold, model } = data;
        form = { mode, days, threshold, model };
        key = '';
      }
      status = data;
      if (method === 'PUT') {
        gptKeyConfigured = data.keyConfigured;
        toast.success('Previously read story settings saved');
      }
      if (method === 'DELETE') toast.success('Article restored to Unread');
      failed = false;
    } catch (e) {
      if (token !== requestId) return;
      failed = true;
      toast.error(e instanceof Error ? e.message : 'Could not load previous story settings');
    } finally {
      if (token === requestId) busy = false;
    }
  }
  onMount(() => {
    void load();
    const timer = setInterval(() => {
      if (status?.mode !== 'off' && !failed) void load();
    }, 10000);
    return () => {
      requestId++;
      clearInterval(timer);
    };
  });
</script>

<section class="mb-6 space-y-3">
  <h2 class="text-lg font-semibold">Previously read stories</h2>
  {#if failed}<Button variant="outline" onclick={() => load()}>Retry</Button>{/if}
  {#if status}
    <fieldset disabled={busy} class="space-y-4 rounded-lg border p-4">
      <div class="space-y-1.5">
        <Label for="repeat-mode">When another article covers a story you’ve read</Label>
        <select
          id="repeat-mode"
          class={selectClass}
          style="color-scheme:light dark"
          bind:value={form.mode}
        >
          <option value="off">Show normally (off)</option>
          <option value="badge">Show an “Already read” badge</option>
          <option value="auto">Automatically mark as read</option>
        </select>
        <p class="text-xs text-muted-foreground">
          Checks new arrivals against articles marked read across all feeds, including bulk actions.
          Automatically dismissed articles never count.
        </p>
      </div>
      {#if form.mode !== 'off'}
        <div class="grid gap-3 sm:grid-cols-2">
          <div class="space-y-1.5">
            <Label for="repeat-days">Look back</Label>
            <select
              id="repeat-days"
              class={selectClass}
              style="color-scheme:light dark"
              bind:value={form.days}
            >
              {#each [1, 3, 7, 14] as days (days)}<option value={days}
                  >{days === 1 ? '24 hours' : days + ' days'}</option
                >{/each}
            </select>
          </div>
          <div class="space-y-1.5">
            <Label for="repeat-count">Minimum articles marked read</Label>
            <select
              id="repeat-count"
              class={selectClass}
              style="color-scheme:light dark"
              bind:value={form.threshold}
            >
              {#each [1, 2, 3, 5] as n (n)}<option value={n}>{n}</option>{/each}
            </select>
          </div>
        </div>
        <div class="space-y-1.5">
          <Label for="repeat-model">OpenAI model</Label>
          <Input id="repeat-model" bind:value={form.model} placeholder="Enter a model ID" />
          <div class="flex flex-wrap gap-2">
            {#each Object.keys(suggestedRates) as suggestion (suggestion)}
              <Button
                size="sm"
                variant={form.model === suggestion ? 'secondary' : 'outline'}
                onclick={() => (form.model = suggestion)}>{suggestion}</Button
              >
            {/each}
          </div>
          <p class="text-xs text-muted-foreground">
            Choose a suggestion or enter a Responses API model with structured output support.
          </p>
        </div>
        {#if !gptKeyConfigured}
          <Label for="repeat-key">Shared OpenAI API key</Label>
          <Input type="password" id="repeat-key" autocomplete="new-password" bind:value={key} />
        {/if}
        <p class="text-sm text-muted-foreground">
          ZiB sends shortlisted headlines, dates and short RSS snippets to OpenAI. Matches get a
          second review and a separate check for new developments. Each request can cost money.
        </p>
        {#if form.mode === 'auto'}<p class="text-sm">
            AI can miss updates. You can restore recent matches below or mark them unread in All
            Items. Switching off leaves earlier read marks in place.
          </p>{/if}
      {/if}
      <Button
        disabled={busy ||
          (form.mode !== 'off' && (!form.model.trim() || (!gptKeyConfigured && !key.trim())))}
        onclick={() => load('PUT')}>Save story settings</Button
      >
      {#if status.error}<p role="alert" class="text-sm text-destructive">
          {status.error}
        </p>{:else if status.running}<p role="status" class="text-sm">
          Checking new arrivals…
        </p>{/if}
      {#if status.mode !== 'off' || status.usage.total.requests}
        <div class="border-t pt-3 text-sm">
          <h3 class="font-medium">Estimated costs for previously read stories · USD</h3>
          <div class="mt-2 grid gap-2 sm:grid-cols-3">
            {#each ['last', 'month', 'total'] as period, i (period)}
              {@const usage = status.usage[period as keyof typeof status.usage]}
              <div>
                <p class="text-xs text-muted-foreground">
                  {['Latest run', 'This month · UTC', 'All time'][i]}
                </p>
                <p class="font-semibold">{price(usage)}</p>
                <p class="text-xs text-muted-foreground">
                  {usage.requests} requests · {(usage.input + usage.output).toLocaleString()} tokens
                </p>
              </div>
            {/each}
          </div>
        </div>
      {/if}
      {#if status.recent.length}
        <details>
          <summary class="cursor-pointer text-sm font-medium"
            >Recent matches ({status.recent.length})</summary
          >
          <ul class="mt-2 divide-y">
            {#each status.recent as item (item.id)}
              <li class="flex items-center gap-3 py-2 text-sm">
                <div class="flex-1">
                  {item.title}
                  <p class="text-xs text-muted-foreground">
                    {item.matches} previously read · {item.automatic ? 'Marked read' : 'Badge'}
                  </p>
                </div>
                {#if item.automatic}<Button
                    variant="outline"
                    size="sm"
                    onclick={() => load('DELETE', item.id)}>Undo</Button
                  >{/if}
              </li>
            {/each}
          </ul>
        </details>
      {/if}
    </fieldset>
  {:else if !failed}<p class="text-sm text-muted-foreground">Loading story settings…</p>{/if}
</section>
