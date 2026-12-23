<script lang="ts">
  let { available, reading }: { available: boolean; reading: boolean } = $props();
  let dismissed = $state(false);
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
        onclick={() => location.reload()}>Reload now</button
      >
      <button
        type="button"
        class="rounded-md px-3 py-1.5 font-medium hover:bg-accent hover:text-accent-foreground"
        onclick={() => (dismissed = true)}>Later</button
      >
    </div>
  </aside>
{/if}
