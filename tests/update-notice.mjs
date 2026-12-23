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
  let reloads = 0;
  globalThis.location = { reload: () => reloads++ };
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
  assert.equal(reloads, 0);
  await unmount(instance);
  const next = render();
  button('Reload now').click();
  assert.equal(reloads, 1);
  await unmount(next);
});
