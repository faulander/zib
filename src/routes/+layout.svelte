<script lang="ts">
  import './layout.css';
  import favicon from '$lib/assets/favicon.svg';
  import { Toaster } from '$lib/components/ui/sonner';
  import { appStore } from '$lib/stores/app.svelte';
  import { onMount, tick } from 'svelte';
  import { toast } from 'svelte-sonner';
  import { version as appVersion } from '../../package.json';
  import { replaceState } from '$app/navigation';
  import { browser, version } from '$app/environment';
  import { page, updated } from '$app/state';
  import UpdateNotice from '$lib/components/update-notice.svelte';

  let { children } = $props();

  onMount(async () => {
    const url = new URL(location.href);
    const previous = url.searchParams.get('__zib_update');
    if (!previous) return;
    url.searchParams.delete('__zib_update');
    await tick();
    replaceState(url, page.state);
    if (previous.slice(0, previous.lastIndexOf('.')) === version) {
      toast.error('The previous ZiB build is still active. Please try again in a minute.');
    } else {
      toast.success(`ZiB updated to v${appVersion}.`);
    }
  });

  // Initialize theme from localStorage or system preference
  if (browser) {
    const stored = localStorage.getItem('theme');
    let isDark: boolean;
    if (stored) {
      isDark = stored === 'dark';
    } else {
      isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    }
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }

  // Register service worker for PWA support. updateViaCache 'none' makes the
  // browser always revalidate sw.js, so new deployments reach open tabs.
  if (browser && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      // SW registration failed, app works fine without it
    });
  }
</script>

<svelte:head><link rel="icon" href={favicon} /></svelte:head>
<div
  style="--highlight-color-light: {appStore.highlightColorLight}; --highlight-color-dark: {appStore.highlightColorDark};"
>
  {@render children()}
</div>
<UpdateNotice buildId={version} available={updated.current} reading={appStore.articleModalOpen} />
<Toaster />
