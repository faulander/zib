<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { SvelteSet } from 'svelte/reactivity';
  import { invalidateAll } from '$app/navigation';
  import type { ReplacementPreview } from '$lib/server/opml-replace';
  let { busy = $bindable(), onComplete }: { busy: boolean; onComplete: () => Promise<void> } =
    $props();
  let picker: HTMLInputElement;
  let file = $state<File>();
  let plan = $state<ReplacementPreview>();
  let choices = $state<(number | null)[]>([]);
  let agreed = $state(false);
  let refresh = $state(true);
  let error = $state('');
  let complete = $state('');
  const current = $derived(new Map(plan?.current.map((f) => [f.id, f])));
  const fixed = $derived(new Set(plan?.incoming.map((f) => f.exact)));
  const options = $derived(plan?.current.filter((f) => !fixed.has(f.id)) ?? []);
  const selected = $derived(new Set(choices));
  const removed = $derived(options.filter((f) => !selected.has(f.id)));
  const totals = $derived(
    removed.reduce(
      (s, f) => ({
        articles: s.articles + f.articles,
        unread: s.unread + f.unread,
        saved: s.saved + f.saved,
        starred: s.starred + f.starred
      }),
      { articles: 0, unread: 0, saved: 0, starred: 0 }
    )
  );
  const rows = $derived(
    plan?.incoming.map((feed, i) => ({ ...feed, i, old: current.get(choices[i] ?? -1) })) ?? []
  );
  const changes = $derived(rows.filter((r) => !r.exact));
  const added = $derived(changes.filter((r) => !r.old));
  const moved = $derived(rows.filter((r) => r.old && r.old.folder !== r.folder));
  const renamed = $derived(rows.filter((r) => r.old && r.old.title !== r.title));
  function reset() {
    file = undefined;
    plan = undefined;
    choices = [];
    agreed = false;
    error = '';
    complete = '';
  }
  async function submit(preview: boolean) {
    if (!file || (!preview && (!agreed || !plan))) return;
    if (file.size > 5 * 1024 * 1024) {
      error = 'Choose a file up to 5 MB.';
      return;
    }
    busy = true;
    error = '';
    try {
      const data = new FormData();
      data.append('file', file);
      if (!preview && plan) {
        data.append('revision', plan.revision);
        data.append('choices', JSON.stringify(choices));
        data.append('confirm', 'replace');
      }
      const res = await fetch(
        '/api/import/opml?mode=replace&preview=' + preview + '&refresh=' + (!preview && refresh),
        { method: 'POST', body: data }
      );
      const result = await res.json();
      if (!res.ok) {
        if (res.status === 409) plan = undefined;
        throw Error(result.error || 'Replacement failed.');
      }
      if (preview) {
        plan = result as ReplacementPreview;
        const used = new SvelteSet<number>();
        choices = plan.incoming.map((f) => {
          const id = f.exact ?? f.suggestion;
          if (!id || used.has(id)) return null;
          used.add(id);
          return id;
        });
      } else {
        reset();
        complete =
          'Replaced subscriptions with ' +
          result.feeds +
          ' feeds in ' +
          result.folders +
          ' folders. Backup saved as ' +
          result.backup +
          '.';
        void onComplete();
        window.dispatchEvent(new CustomEvent('reload-data'));
        void invalidateAll().catch(
          () => (error = 'Replacement complete. Reload Settings to see the new list.')
        );
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not read the server response.';
    } finally {
      agreed = false;
      busy = false;
    }
  }
</script>

<fieldset disabled={busy} class="min-w-0 space-y-4 rounded-lg border p-4 text-sm">
  <legend class="sr-only">Replace subscriptions</legend>
  <div class="space-y-1">
    <h3 class="font-medium text-base">Replace subscriptions</h3>
    <p class="text-muted-foreground">
      Match your library to the file, including folder names and order. Feeds left out and their
      articles will be deleted. ZiB creates a database backup before applying changes.
    </p>
  </div>
  <input
    type="file"
    class="hidden"
    bind:this={picker}
    accept=".opml,.xml"
    onchange={() => {
      const chosen = picker.files?.[0];
      picker.value = '';
      if (chosen) {
        reset();
        file = chosen;
        void submit(true);
      }
    }}
  />
  <div class="flex flex-wrap gap-2 items-center">
    <Button variant="outline" onclick={() => picker.click()}
      >{file ? 'Change file' : 'Choose file'}</Button
    >
    {#if file}<span class="break-all">{file.name}</span>{/if}
    {#if file && !plan && !busy}<Button onclick={() => submit(true)}>Preview again</Button>{/if}
  </div>
  {#if complete}<p class="break-words" role="status">{complete}</p>{/if}
  {#if busy && !plan}<p role="status">Reading file…</p>{/if}
  {#if plan}
    <div class="rounded-md bg-muted/50 p-3 space-y-1" role="status">
      <p class="font-medium">
        {rows.length} feeds · {plan.folders.length} folders after replacement
      </p>
      <p>
        {added.length} new · {changes.length - added.length} URL changes · {moved.length} moved · {renamed.length}
        renamed · {removed.length} removed
      </p>
    </div>
    {#if changes.length}
      <details open>
        <summary class="cursor-pointer font-medium"
          >Review new feeds and URL changes ({changes.length})</summary
        >
        <p class="mt-2 text-muted-foreground">
          Check the suggested matches. Select an existing feed to keep its articles and read status,
          or choose “New feed” to start fresh.
        </p>
        <ul class="mt-2 max-h-80 overflow-y-auto divide-y">
          {#each changes as row (row.i)}
            <li class="space-y-1 py-3 pr-2">
              <p class="font-medium break-words">{row.title} · {row.folder ?? 'Unfiled'}</p>
              <p class="break-all text-xs text-muted-foreground">{row.url}</p>
              <select
                aria-label={'Keep history for ' + row.title}
                class="w-full rounded-md border bg-background p-2"
                style="color-scheme:light dark"
                bind:value={choices[row.i]}
                onchange={() => {
                  agreed = false;
                }}
              >
                <option value={null}>New feed</option>
                {#each options as old (old.id)}
                  <option value={old.id} disabled={selected.has(old.id) && row.old?.id !== old.id}
                    >Keep history · {old.title} ({old.articles}) · {old.url}</option
                  >
                {/each}
              </select>
              {#if row.old}<p class="text-xs text-muted-foreground break-all">
                  Previous URL · {row.old.url}
                </p>{/if}
            </li>
          {/each}
        </ul>
      </details>
    {/if}
    <details>
      <summary class="cursor-pointer font-medium">Folder and title changes</summary>
      <div class="mt-2 max-h-56 overflow-y-auto space-y-1 break-words">
        <p>New folders · {plan.newFolders.join(', ') || 'None'}</p>
        <p>Removed folders · {plan.removedFolders.join(', ') || 'None'}</p>
        {#each moved as row (row.i)}<p>
            {row.title} · {row.old?.folder ?? 'Unfiled'} → {row.folder ?? 'Unfiled'}
          </p>{/each}
        {#each renamed as row (row.i)}<p>{row.old?.title} → {row.title}</p>{/each}
      </div>
    </details>
    {#if removed.length}
      <div class="rounded-md border border-destructive/50 p-3 space-y-2">
        <h4 class="font-medium">
          Deleting {removed.length} feeds and {totals.articles.toLocaleString()} articles
        </h4>
        <p>{totals.unread} unread · {totals.saved} saved · {totals.starred} starred</p>
        <ul class="max-h-48 overflow-y-auto divide-y">
          {#each removed as old (old.id)}
            <li class="py-1 break-words">
              {old.title} · {old.articles.toLocaleString()} articles
              <p class="break-all text-xs text-muted-foreground">{old.url}</p>
              {#if old.saved || old.starred || old.unread}
                <p class="text-xs">
                  {old.unread} unread · {old.saved} saved · {old.starred} starred
                </p>
              {/if}
            </li>
          {/each}
        </ul>
      </div>
    {/if}
    {#if changes.length}
      <label class="flex gap-2 items-start"
        ><input type="checkbox" class="mt-1" bind:checked={refresh} />Fetch new and changed feeds
        immediately. Enabled GPT features may incur charges.</label
      >
    {/if}
    <label class="flex gap-2 items-start"
      ><input type="checkbox" class="mt-1" bind:checked={agreed} />I reviewed the matches and
      approve replacing my subscriptions and deleting the listed feeds and articles.</label
    >
    <div class="flex flex-wrap gap-2">
      <Button variant="destructive" disabled={!agreed || busy} onclick={() => submit(false)}
        >{busy ? 'Backing up and replacing…' : 'Back up and replace'}</Button
      >
      <Button variant="outline" onclick={reset}>Cancel</Button>
    </div>
  {/if}
  {#if error}<p role="alert" class="text-destructive">{error}</p>{/if}
</fieldset>
