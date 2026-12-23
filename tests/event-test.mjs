import { JSDOM } from 'jsdom';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveGroups, run } from '../scripts/event-test.mjs';
import { report } from '../scripts/event-report.mjs';
test('one article cannot bridge two established events', () => {
  const rows = ['A', 'B', 'C', 'D', 'E', 'A'].map((title) => ({ title }));
  const batches = [
    [
      [0, 2],
      [1, 3]
    ],
    [
      [2, 4],
      [3, 4]
    ]
  ];
  assert.deepEqual(
    resolveGroups(rows, batches, [
      { p0: true, p1: true },
      { p0: true, p1: true }
    ]).anchors,
    [0, 1, 0, 1, 0, 0]
  );
});
test('conflicting or missing votes leave a story separate', () => {
  const rows = ['A', 'B', 'C', 'D'].map((title) => ({ title }));
  const batches = [
    [
      [0, 1],
      [0, 2],
      [1, 2],
      [2, 3]
    ]
  ];
  assert.deepEqual(
    resolveGroups(rows, batches, [{ p0: true, p1: true, p2: false }]).anchors,
    [0, 0, 2, 3]
  );
});
test('dry run, resume, escaped review and no repeated charges', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'events-'));
  const old = process.env.OPENAI_API_KEY;
  const mask = process.umask();
  t.after(() => {
    rmSync(dir, { recursive: true });
    process.umask(mask);
    if (old === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = old;
  });
  process.env.OPENAI_API_KEY = 'mock';
  const file = join(dir, 'day.json');
  writeFileSync(
    file,
    JSON.stringify({
      articles: Array.from({ length: 41 }, (_, id) => ({
        id,
        date: '2026-01-01',
        title: '<script>unsafe</script> news ' + id,
        source: 'PRIVATE SOURCE',
        excerpt: 'sample'
      }))
    })
  );
  const dry = await run(file, false, assert.fail);
  assert.equal(dry.state.anchors.length, 0);
  let calls = 0;
  await assert.rejects(
    run(file, true, async (body) => {
      assert.equal(body.store, false);
      assert.ok(!body.input.includes('PRIVATE SOURCE'));
      if (calls++ === 1) throw Error('interrupted');
      return { groups: { p0: true }, input: 100, output: 20 };
    }),
    /interrupted/
  );
  const result = await run(file, true, async (body) => {
    assert.ok(JSON.parse(body.input).p0);
    return { groups: {}, input: 200, output: 10 };
  });
  assert.equal(result.state.input, 700);
  assert.equal(result.state.anchors[1], 0);
  report(result);
  assert.ok(readFileSync(result.base + '.html', 'utf8').includes('&lt;script&gt;unsafe'));
  const dom = new JSDOM(readFileSync(result.base + '.html', 'utf8'), { runScripts: 'dangerously' });
  const doc = dom.window.document;
  const filter = doc.querySelector('select');
  filter.selectedIndex = 1;
  filter.onchange();
  assert.equal(doc.querySelectorAll('details:not([hidden])').length, 1);
  const search = doc.querySelector('input');
  search.value = 'news 1';
  search.oninput();
  assert.equal(doc.querySelectorAll('details[open]').length, 1);
  dom.window.close();
  await run(file, true, assert.fail);
});
