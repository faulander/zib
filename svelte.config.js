import adapter from 'svelte-adapter-bun';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  // Consult https://svelte.dev/docs/kit/integrations
  // for more information about preprocessors
  preprocess: vitePreprocess(),

  kit: {
    adapter: adapter(),
    csp: { directives: { 'script-src': ['self'], 'object-src': ['none'] } },
    // Poll /_app/version.json so open tabs learn about new deployments
    version: {
      pollInterval: 60_000
    }
  }
};

export default config;
