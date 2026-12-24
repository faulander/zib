import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { compile } from 'svelte/compiler';

test('activation leaves tabs alone and version checks bypass the cache', async () => {
  const handlers = new Map();
  const deleted = [];
  runInNewContext(readFileSync('static/sw.js', 'utf8'), {
    URL,
    self: {
      addEventListener: (type, cb) => handlers.set(type, cb),
      clients: { claim() {}, matchAll: () => assert.fail('worker must not navigate open tabs') }
    },
    caches: {
      keys: () => ['zib-v1', 'other-app'],
      delete: (key) => deleted.push(key)
    }
  });
  let active;
  handlers.get('activate')({
    waitUntil: (promise) => {
      active = promise;
    }
  });
  await active;
  assert.deepEqual(deleted, ['zib-v1']);
  handlers.get('fetch')({
    request: new Request('https://example.test/_app/version.json'),
    respondWith: () => assert.fail('version checks should go to the network')
  });
});

test('updates wait for the article reader, Later persists, and only Reload now reloads', async (t) => {
  const { window } = new JSDOM('<body></body>');
  t.after(() => window.close());
  for (const key of [
    'window',
    'document',
    'Element',
    'Node',
    'Text',
    'HTMLElement',
    'Comment',
    'Event',
    'CustomEvent'
  ]) {
    globalThis[key] = window[key];
  }
  const reloads = [];
  globalThis.location = {
    href: 'https://example.test/settings?tab=feeds#list',
    replace: (url) => reloads.push(url)
  };
  const { mount, flushSync, unmount } = await import('svelte');
  const { SvelteMap } = await import('svelte/reactivity');
  const filename = 'src/lib/components/update-notice.svelte';
  const { js } = compile(readFileSync(filename, 'utf8'), { filename });
  const code = js.code.replace(/(['"])(svelte\/internal\/[^'"]+)\1/g, (_, quote, path) =>
    JSON.stringify(import.meta.resolve(path))
  );
  const { default: Notice } = await import('data:text/javascript,' + encodeURIComponent(code));
  const state = new SvelteMap([
    ['available', false],
    ['reading', false]
  ]);
  const props = {
    buildId: 'old-build',
    get available() {
      return state.get('available');
    },
    get reading() {
      return state.get('reading');
    }
  };
  const render = () => mount(Notice, { target: document.body, props });
  const button = (label) =>
    [...document.querySelectorAll('button')].find((el) => el.textContent === label);
  const instance = render();
  assert.equal(button('Reload now'), undefined);
  flushSync(() => {
    state.set('reading', true);
    state.set('available', true);
  });
  assert.equal(button('Reload now'), undefined);
  flushSync(() => state.set('reading', false));
  assert.ok(button('Reload now'));
  flushSync(() => button('Later').click());
  flushSync(() => state.set('reading', true));
  flushSync(() => state.set('reading', false));
  assert.equal(button('Later'), undefined);
  assert.equal(reloads.length, 0);
  await unmount(instance);
  const next = render();
  flushSync(() => button('Reload now').click());
  assert.equal(reloads.length, 1);
  const target = new URL(reloads[0]);
  assert.match(target.searchParams.get('__zib_update'), /^old-build\.\d+$/);
  target.searchParams.delete('__zib_update');
  assert.equal(target.href, location.href);
  assert.equal(document.querySelector('a[target="_blank"]').href, reloads[0]);
  flushSync(() => button('Reload now').click());
  assert.equal(reloads.length, 2);
  await unmount(next);
});

test('update navigations bypass stale HTML and refresh the ordinary offline page', async () => {
  let handle;
  let offline = false;
  const cached = new Map();
  runInNewContext(readFileSync('static/sw.js', 'utf8'), {
    URL,
    Response,
    self: {
      addEventListener(type, cb) {
        if (type === 'fetch') handle = cb;
      }
    },
    caches: {
      open: async () => ({ put: (url, response) => cached.set(url, response) }),
      match: async (request) => cached.get(request.url)
    },
    fetch: async (request, options) => {
      if (offline) throw Error('offline');
      return new Response(options.cache);
    }
  });
  const navigate = (url) =>
    new Promise((resolve) =>
      handle({
        request: { url, method: 'GET', mode: 'navigate' },
        respondWith: resolve
      })
    );
  const page = 'https://example.test/?feed=2';
  const update = page + '&__zib_update=old.123';
  assert.equal(await (await navigate(update)).text(), 'no-store');
  assert.deepEqual([...cached.keys()], [page]);
  offline = true;
  assert.equal((await navigate(update)).type, 'error');
  assert.equal(await (await navigate(page)).text(), 'no-store');
});
