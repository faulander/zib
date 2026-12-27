<script lang="ts">
  import { Button } from '$lib/components/ui/button';
  import { Upload, Download, Database, HardDrive } from '@lucide/svelte';
  import { toast } from 'svelte-sonner';
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import type { ImportResult } from '$lib/server/opml';

  import type { ImportStatus } from '$lib/server/opml-job';
  import ReplaceOpml from './replace-opml.svelte';
  let mode = $state('merge');
  let file = $state<File>();
  let result = $state<ImportResult>();
  let refresh = $state(true);
  let error = $state('');
  let picker = $state<HTMLInputElement>();

  let isImporting = $state(false);
  let isBackingUp = $state(false);
  let backups = $state<{ name: string; size: number; created_at: string }[]>([]);

  let status = $state<ImportStatus>();
  let disconnected = $state(false);
  let dismissed = $state('');
  const job = $derived(status?.job);
  const running = $derived(!!job && job.stage !== 'done' && job.stage !== 'failed');
  const backup = $derived(status?.backup);
  let version = 0;
  let polling = false;
  function showStatus(next: ImportStatus) {
    version++;
    disconnected = false;
    const finished = status && next.job?.result && (!job?.result || job.id !== next.job.id);
    if ((backup && !next.backup) || finished) void loadBackups();
    status = next;
    if (finished) {
      window.dispatchEvent(new CustomEvent('reload-data'));
      void invalidateAll().catch(() =>
        toast.error('Reload Settings to see the new subscriptions.')
      );
    }
  }
  async function poll() {
    if (polling) return;
    polling = true;
    const token = version;
    try {
      const res = await fetch('/api/import/opml', { signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw Error();
      const next = await res.json();
      if (token === version) showStatus(next);
    } catch {
      if (token === version) disconnected = true;
    } finally {
      polling = false;
    }
  }
  onMount(() => {
    void loadBackups();
    void poll();
    let ticks = 0;
    const timer = setInterval(() => {
      // Also discover jobs started in another tab or after a lost submit response.
      if (running || isBackingUp || backup || disconnected || ++ticks % 7 === 0) void poll();
    }, 1500);
    return () => {
      version++;
      clearInterval(timer);
    };
  });

  async function loadBackups() {
    try {
      const res = await fetch('/api/backup');
      const data = await res.json();
      backups = data.backups || [];
    } catch {
      /* ignore */
    }
  }

  async function handleBackup() {
    isBackingUp = true;
    try {
      const res = await fetch('/api/backup', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        toast.success('Backup created successfully');
        backups = data.backups || [];
      } else {
        toast.error(data.error || 'Backup failed');
      }
    } catch {
      toast.error('Backup failed');
    } finally {
      isBackingUp = false;
    }
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(1) + ' MB';
  }

  async function submit(selected: File, preview: boolean) {
    error = '';
    isImporting = true;
    try {
      if (selected.size > 5 * 1024 * 1024) throw Error('Choose a file up to 5 MB.');
      const body = new FormData();
      body.append('file', selected);
      const response = await fetch(
        '/api/import/opml?preview=' + preview + '&refresh=' + (!preview && refresh),
        { method: 'POST', body }
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.error || 'Unable to import this file.');
      result = data;
      if (preview) file = selected;
      else {
        file = undefined;
        window.dispatchEvent(new CustomEvent('reload-data'));
        void invalidateAll().catch(() =>
          toast.error('Import complete. Reload Settings to see the new feeds.')
        );
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not import subscriptions.';
    } finally {
      isImporting = false;
    }
  }
  function reset() {
    file = undefined;
    result = undefined;
    error = '';
  }
</script>

<section class="space-y-4">
  <div>
    <h2 class="text-lg font-semibold">Import / Export</h2>
    <p class="text-sm text-muted-foreground">
      Move subscriptions between ZiB and other feed readers.
    </p>
  </div>
  {#if backup}
    <div class="space-y-2 rounded-lg border p-4 text-sm">
      <div class="flex justify-between gap-2">
        <strong>Backing up the database</strong><span class="tabular-nums"
          >{Math.floor(backup.elapsed / 60)}m {backup.elapsed % 60}s</span
        >
      </div>
      <progress
        aria-label="Estimated backup progress"
        class="w-full accent-primary"
        max="100"
        value={Math.min(99, (100 * backup.bytes) / Math.max(1, backup.estimatedBytes))}
      ></progress>
      <p class="text-muted-foreground">
        {formatBytes(backup.bytes)} written · estimated size {formatBytes(backup.estimatedBytes)}.
        You can continue reading.
      </p>
    </div>
  {/if}
  {#if job && job.id !== dismissed}
    <div class="space-y-2 rounded-lg bg-muted/50 p-4 text-sm" role="status">
      {#if job.stage === 'backup'}
        <p>
          Replacement will start after the backup. You can leave this page and return to check
          progress.
        </p>
      {:else if job.stage === 'applying'}
        <p>Applying the new subscription list…</p>
      {/if}
      {#if job.result}
        <p class="font-medium">
          Replaced subscriptions · {job.result.feeds} feeds in {job.result.folders} folders
        </p>
        <p class="break-all text-muted-foreground">Backup saved as {job.result.backup}</p>
      {/if}
      {#if job.total}
        <p>
          {job.stage === 'refreshing' ? 'Refreshing feeds' : 'Feeds checked'} · {job.fetched} of {job.total}{job.failures
            ? ' · ' + job.failures + ' failed'
            : ''}
        </p>
        <progress
          aria-label="Feeds checked"
          class="w-full accent-primary"
          max={job.total}
          value={job.fetched}
        ></progress>
      {/if}
      {#if job.error}<p class="text-destructive">{job.error}</p>{/if}
      {#if !running}<Button variant="outline" onclick={() => (dismissed = job.id)}>Dismiss</Button
        >{/if}
    </div>
  {/if}
  {#if disconnected}<p role="alert" class="text-sm">
      Reconnecting to check progress. Please don’t submit again.
    </p>{/if}
  {#if !running}
    <div class="flex flex-wrap gap-2" role="group" aria-label="OPML import mode">
      {#each ['merge', 'replace'] as choice (choice)}
        <Button
          variant={mode === choice ? 'default' : 'outline'}
          aria-pressed={mode === choice}
          disabled={isImporting}
          onclick={() => {
            reset();
            mode = choice;
          }}>{choice === 'merge' ? 'Merge' : 'Replace'}</Button
        >
      {/each}
    </div>
    {#if mode === 'replace'}
      <ReplaceOpml bind:busy={isImporting} onStarted={showStatus} />
    {:else}
      <div class="space-y-4 rounded-lg border p-4">
        <div class="flex flex-wrap items-center gap-3">
          <div class="min-w-40 flex-1">
            <h3 class="font-medium">Import OPML</h3>
            <p class="text-sm text-muted-foreground">
              Preview a .opml or .xml file up to 5 MB before adding feeds.
            </p>
          </div>
          <input
            type="file"
            class="hidden"
            bind:this={picker}
            accept=".opml,.xml"
            onchange={() => {
              const selected = picker?.files?.[0];
              if (picker) picker.value = '';
              if (selected) {
                reset();
                void submit(selected, true);
              }
            }}
          />
          <Button
            variant={file ? 'outline' : 'default'}
            disabled={isImporting}
            onclick={() => picker?.click()}
          >
            <Upload class="mr-2 size-4" />{isImporting && !file
              ? 'Reading…'
              : file
                ? 'Change file'
                : 'Choose file'}
          </Button>
        </div>
        {#if error}<p role="alert" class="text-sm text-destructive">{error}</p>{/if}
        {#if result}
          <div role="status" class="space-y-2 rounded-md bg-muted/50 p-3 text-sm">
            <p class="font-medium break-all">{file ? file.name : 'Import complete'}</p>
            <p>
              {result.feeds_created} new feeds · {result.folders_created} new folders · {result.feeds_skipped}
              duplicates · {result.errors.length} invalid
            </p>
            {#if file}
              <p class="text-muted-foreground">
                Existing subscriptions stay in place. Nested folders use names like News / Europe.
              </p>
            {:else if refresh && result.feeds_created}
              <p class="text-muted-foreground">New feeds are refreshing in the background.</p>
            {/if}
          </div>
          {#if result.errors.length}
            <details class="text-sm">
              <summary class="cursor-pointer">Skipped entries ({result.errors.length})</summary>
              <ul class="mt-2 max-h-40 overflow-auto text-muted-foreground">
                {#each result.errors as issue, i (i)}<li class="break-words">{issue}</li>{/each}
              </ul>
            </details>
          {/if}
          {#if result.folders.length}
            <details class="text-sm">
              <summary class="cursor-pointer">New folders ({result.folders.length})</summary>
              <ul class="mt-2 max-h-40 overflow-auto">
                {#each result.folders as folder (folder)}<li class="break-words">
                    {folder}
                  </li>{/each}
              </ul>
            </details>
          {/if}
          {#if result.feeds.length}
            <details open={!!file} class="text-sm">
              <summary class="cursor-pointer">Subscriptions ({result.feeds.length})</summary>
              <ul class="mt-2 max-h-56 divide-y overflow-auto">
                {#each result.feeds as feed, i (i)}
                  <li class="flex items-center justify-between gap-2 py-2 pr-2">
                    <div class="min-w-0 break-words">
                      {feed.title}
                      <p class="text-xs text-muted-foreground">
                        {feed.host} · {feed.folder ?? 'Unfiled'}
                      </p>
                    </div>
                    <span class="text-xs text-muted-foreground"
                      >{feed.duplicate ? 'Duplicate' : file ? 'New' : 'Added'}</span
                    >
                  </li>
                {/each}
              </ul>
            </details>
          {/if}
          {#if file && result.feeds_created}
            <label class="flex items-start gap-2 text-sm"
              ><input type="checkbox" class="mt-1" disabled={isImporting} bind:checked={refresh} />
              <span
                >Fetch new feeds immediately<span class="block text-xs text-muted-foreground"
                  >Otherwise ZiB waits for scheduled refresh. Enabled GPT features may incur charges
                  when articles arrive.</span
                ></span
              >
            </label>
          {/if}
          <div class="flex flex-wrap gap-2">
            {#if file && (result.feeds_created || result.folders_created)}
              <Button disabled={isImporting} onclick={() => file && submit(file, false)}
                >{isImporting ? 'Importing…' : 'Confirm import'}</Button
              >
            {:else if file}<p class="self-center text-sm text-muted-foreground">
                Nothing new to import.
              </p>{/if}
            <Button variant="outline" onclick={reset} disabled={isImporting}
              >{file ? 'Cancel' : 'Done'}</Button
            >
          </div>
        {/if}
      </div>
    {/if}
  {/if}
  <div class="flex flex-wrap items-center gap-3 rounded-lg border p-4">
    <div class="min-w-40 flex-1">
      <h3 class="font-medium">Export OPML</h3>
      <p class="text-sm text-muted-foreground">
        Download all feeds and folders. Keep this file private if your feed URLs contain access
        tokens.
      </p>
    </div>
    <Button href="/api/export/opml" download="feeds.opml" variant="outline"
      ><Download class="mr-2 size-4" />Export OPML</Button
    >
  </div>
</section>

<section class="mt-8">
  <div class="mb-4">
    <h2 class="text-lg font-semibold">Database Backup</h2>
    <p class="text-sm text-muted-foreground">Create and download SQLite database backups</p>
  </div>

  <div class="space-y-3">
    <div class="flex flex-col sm:flex-row sm:items-center gap-4 p-4 border rounded-lg">
      <div class="flex-1">
        <div class="font-medium">Create Backup</div>
        <div class="text-sm text-muted-foreground">Create a backup of the current database</div>
      </div>
      <Button onclick={handleBackup} disabled={isBackingUp || !!backup || running}>
        <Database class="h-4 w-4 mr-2" />
        {isBackingUp ? 'Backing up...' : 'Backup'}
      </Button>
    </div>

    <div class="flex flex-col sm:flex-row sm:items-center gap-4 p-4 border rounded-lg">
      <div class="flex-1">
        <div class="font-medium">Download Backup</div>
        <div class="text-sm text-muted-foreground">Download a fresh database backup file</div>
      </div>
      <Button
        href="/api/backup?download=latest"
        download
        disabled={isBackingUp || !!backup || running}
        onclick={() => setTimeout(() => void poll(), 300)}
        variant="outline"
      >
        <Download class="h-4 w-4 mr-2" />
        Download
      </Button>
    </div>

    {#if backups.length > 0}
      <div class="p-4 border rounded-lg">
        <div class="font-medium mb-2">Recent Backups</div>
        <div class="space-y-1">
          {#each backups as backup (backup.name)}
            <div class="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <HardDrive class="h-3 w-3" />
              <span class="flex-1">{backup.name}</span>
              <span>{formatBytes(backup.size)}</span>
              <span>{new Date(backup.created_at).toLocaleDateString()}</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>
</section>
