<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { Input } from '$lib/components/ui/input';
  import { Label } from '$lib/components/ui/label';
  import { toast } from 'svelte-sonner';
  import { suggestedRates, type Usage, type Rates, estimate } from '$lib/event-prices';
  import { untrack } from 'svelte';

  type Method = 'similarity' | 'gpt';
  let {
    groupingMethod = $bindable(),
    gptModel = $bindable(),
    gptKeyConfigured = $bindable()
  }: { groupingMethod: Method; gptModel: string; gptKeyConfigured: boolean } = $props();
  let method = $state(untrack(() => groupingMethod));
  let model = $state(untrack(() => gptModel));
  let key = $state('');
  let removeKey = $state(false);
  let saving = $state(false);
  let status = $state<{
    budget: { limit: number | null; spent: number; unpriced: number; blocked: boolean };
    running: boolean;
    processed: number;
    error: string;
    rates: Record<string, Rates>;
    usage: Record<'last' | 'month' | 'total', Usage>;
  }>();
  const rates = $derived.by(() => {
    const id = model.trim();
    if (status && Object.hasOwn(status.rates, id)) return status.rates[id];
    return Object.hasOwn(suggestedRates, id) ? suggestedRates[id] : undefined;
  });
  let editRates = $state(false);
  let custom = $state<Rates>({ input: 0, cached: 0, output: 0 });
  const periods = [
    ['last', 'Latest API run'],
    ['month', 'This month · UTC'],
    ['total', 'All time']
  ] as const;
  const money = (usd: number) => (usd > 0 && usd < 0.0001 ? '<$0.0001' : '$' + usd.toFixed(4));
  function amount(u: Usage) {
    if (u.unpriced === 0) return money(u.usd);
    return u.unpriced === u.requests ? 'Unpriced' : money(u.usd) + ' + unpriced';
  }
  async function refresh() {
    try {
      const res = await fetch('/api/grouping');
      if (res.ok) status = await res.json();
    } catch {
      status = undefined;
    }
  }
  $effect(() => {
    if (method !== 'gpt') return;
    if (!untrack(() => status)) void refresh();
    const timer = setInterval(
      () => {
        void refresh();
      },
      status?.running ? 3000 : 30000
    );
    return () => clearInterval(timer);
  });
  async function save() {
    saving = true;
    try {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          groupingMethod: method,
          gptRates: method === 'gpt' && editRates ? custom : undefined,
          gptModel: method === 'gpt' ? model.trim() : undefined,
          gptApiKey:
            method === 'similarity' && removeKey
              ? ''
              : method === 'gpt' && key.trim()
                ? key.trim()
                : undefined
        })
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Could not save grouping');
        return;
      }
      groupingMethod = data.groupingMethod;
      gptModel = model = data.gptModel;
      gptKeyConfigured = data.gptKeyConfigured;
      key = '';
      removeKey = false;
      editRates = false;
      toast.success('Grouping settings saved');
      if (groupingMethod === 'gpt') await refresh();
    } catch {
      toast.error('Could not save grouping settings');
    } finally {
      saving = false;
    }
  }
</script>

<section class="mb-6 space-y-3">
  <h2 class="text-lg font-semibold">Article grouping</h2>
  {#if status?.budget}
    <p class="text-sm text-muted-foreground">
      OpenAI this month (UTC) · ${status.budget.spent.toFixed(5)} estimated across all features
      {#if status.budget.limit !== null} of ${status.budget.limit} monthly budget{/if}
      {#if status.budget.unpriced} · {status.budget.unpriced} unpriced requests{/if}
      {#if status.budget.blocked}<strong> · Paid requests paused. Check budget and pricing.</strong>{/if}
    </p>
  {/if}
  <fieldset disabled={saving} class="space-y-4 rounded-lg border p-4">
    <div class="space-y-1.5">
      <Label for="group-method">Group articles by</Label>
      <select
        id="group-method"
        bind:value={method}
        class="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
        style="color-scheme:light dark"
      >
        <option value="similarity">Similarity · Ollama, other embeddings or titles</option>
        <option value="gpt">Same news event · OpenAI GPT</option>
      </select>
    </div>
    {#if method === 'gpt'}
      <div class="space-y-1.5">
        <Label for="gpt-model">OpenAI model</Label>
        <Input
          id="gpt-model"
          bind:value={model}
          oninput={() => (editRates = false)}
          placeholder="Enter a model ID"
        />
        <div class="flex flex-wrap gap-2">
          {#each Object.keys(suggestedRates) as id (id)}
            <Button
              size="sm"
              variant="outline"
              onclick={() => {
                model = id;
                editRates = false;
              }}>{id}</Button
            >
          {/each}
        </div>
        <p class="text-xs text-muted-foreground">
          Choose a suggestion or enter any model ID that supports structured JSON output in the
          Responses API.
        </p>
      </div>
      <div class="space-y-2 text-sm">
        <div class="font-medium">Model rates · USD per million tokens</div>
        {#if rates}
          <div class="text-muted-foreground">
            Input ${rates.input} · Cached input ${rates.cached} · Output ${rates.output}
          </div>
        {:else}
          <p class="text-muted-foreground">Unknown rates. Token usage will still be recorded.</p>
        {/if}
        <label class="flex items-center gap-2"
          ><input
            type="checkbox"
            checked={editRates}
            onchange={(e) => {
              editRates = e.currentTarget.checked;
              custom = { ...(rates ?? { input: 0, cached: 0, output: 0 }) };
            }}
          />Enter custom rates</label
        >
        {#if editRates}
          <div class="grid sm:grid-cols-3 gap-2">
            {#each ['input', 'cached', 'output'] as name (name)}
              <label class="capitalize"
                >{name}<input
                  class="mt-1 h-9 w-full rounded-md border bg-background px-2"
                  type="number"
                  step="any"
                  min="0"
                  bind:value={custom[name as keyof Rates]}
                /></label
              >
            {/each}
          </div>
        {/if}
        {#if status?.usage.last.requests && rates && !editRates}
          {@const last = status.usage.last}
          <p class="text-muted-foreground">
            At these rates, the latest run’s token volume would cost {money(
              estimate(rates, last.input, last.cached, last.output)
            )}.
          </p>
        {/if}
      </div>
      {#if status}
        <div class="space-y-3 rounded-lg bg-muted/50 p-3">
          <div class="text-sm font-medium">Estimated GPT grouping costs · all models</div>
          <div class="grid gap-3 sm:grid-cols-3">
            {#each periods as [period, label] (period)}
              {@const usage = status.usage[period]}
              <div>
                <div class="text-xs text-muted-foreground">{label}</div>
                <div class="font-semibold tabular-nums">{amount(usage)}</div>
                <div class="text-xs text-muted-foreground">
                  {usage.requests} requests · {(usage.input + usage.output).toLocaleString()} tokens
                </div>
              </div>
            {/each}
          </div>
          <p class="text-xs text-muted-foreground">
            Based on reported token usage, including cached input. Actual OpenAI charges may vary.
          </p>
          {#if status.usage.total.unpriced}
            <p class="text-xs">
              {status.usage.total.unpriced} requests have no price. Save rates for their model to include
              them.
            </p>
          {/if}
        </div>
      {/if}
      <div class="space-y-1.5">
        <Label for="gpt-key">OpenAI API key</Label>
        <Input
          id="gpt-key"
          type="password"
          autocomplete="new-password"
          bind:value={key}
          placeholder={gptKeyConfigured ? 'Configured · leave blank to keep' : 'sk-…'}
        />
        <p class="text-xs text-muted-foreground">
          Stored in the server database. You can also set OPENAI_API_KEY on the server.
        </p>
      </div>
      <p class="text-sm text-muted-foreground">
        Saving starts paid processing of the last 24 hours. Candidate headlines and short RSS
        excerpts go to OpenAI after each refresh. Changing models can incur new charges. Automatic
        embeddings pause while GPT is active.
      </p>
    {:else if gptKeyConfigured}
      <label class="flex gap-2 text-sm"
        ><input type="checkbox" bind:checked={removeKey} />Remove saved GPT key from the database</label
      >
    {/if}
    <Button
      onclick={save}
      disabled={saving ||
        (method === 'gpt' && (!model.trim() || (!gptKeyConfigured && !key.trim())))}
      >{saving ? 'Saving…' : method === 'gpt' ? 'Save and group articles' : 'Save grouping'}</Button
    >
    {#if groupingMethod === 'gpt' && status}
      <p role="status" class="text-sm text-muted-foreground">
        {status.error ||
          (status.running
            ? 'Grouping articles…'
            : `Last run processed ${status.processed} articles`)}
      </p>
    {/if}
  </fieldset>
</section>
