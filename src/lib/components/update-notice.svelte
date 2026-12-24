<script lang="ts">
  let { available, reading, buildId }: { available: boolean; reading: boolean; buildId: string } =
    $props();
  let dismissed = $state(false);
  let retryUrl = $state('');

  function reload() {
    const url = new URL(location.href);
    url.searchParams.set('__zib_update', buildId + '.' + Date.now());
    // Keep an alternative available if the browser cancels the navigation.
    retryUrl = url.href;
    location.replace(url.href);
  }
</script>

{#if available && !reading && !dismissed}
  <aside
    aria-label="ZiB update"
    class="fixed bottom-4 left-1/2 z-50 flex w-max max-w-[calc(100%-2rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-lg border bg-popover p-3 text-sm text-popover-foreground shadow-lg"
  >
    <p role="status">A new version of ZiB is available.</p>
    <div class="flex items-center gap-1">
      <button
        type="button"
        class="rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:bg-primary/90"
        onclick={reload}>Reload now</button
      >
      {#if retryUrl}
        <a href={retryUrl} target="_blank" rel="noopener" class="px-2 underline">Open in new tab</a>
      {/if}
      <button
        type="button"
        class="rounded-md px-3 py-1.5 font-medium hover:bg-accent hover:text-accent-foreground"
        onclick={() => (dismissed = true)}>Later</button
      >
    </div>
  </aside>
{/if}
