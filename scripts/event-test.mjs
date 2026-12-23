import {
  contexts,
  batch,
  instructions,
  request,
  payload,
  resolveGroups
} from '../src/lib/server/event-matching.ts';
export { resolveGroups };
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const model = 'gpt-5.4-mini',
  outputLimit = 1200,
  budget = 0.24;
const cost = (input, output) => (input * 0.75 + output * 4.5) / 1e6;
export async function run(file, live, send = request) {
  process.umask(0o077);
  const raw = readFileSync(file, 'utf8'),
    sample = JSON.parse(raw),
    rows = sample.articles;
  if (rows.length > 1000) throw Error('Use a smaller sample (max 1000 articles)');
  if (!rows.length) throw Error('Empty sample');
  const hash = createHash('sha256')
    .update(raw + instructions + model + batch)
    .digest('hex');
  const base = file + '.' + hash.slice(0, 12),
    checkpoint = base + '.json';
  const state = existsSync(checkpoint)
    ? JSON.parse(readFileSync(checkpoint, 'utf8'))
    : { hash, model, results: {}, anchors: [], input: 0, output: 0, reserved: 0 };
  if (state.hash !== hash) throw Error('Sample mismatch');
  const batches = contexts(rows);
  const pending = batches.map((_, i) => i).filter((i) => !state.results[i]);
  const estimate = pending.reduce(
    (sum, i) =>
      sum +
      cost(
        Buffer.byteLength(JSON.stringify(payload(batches[i], rows, model, outputLimit))) / 3,
        600
      ),
    0
  );
  console.log(
    rows.length,
    'articles,',
    pending.length,
    'pending batches. Estimated remaining $' + estimate.toFixed(4)
  );
  if (live && pending.length) {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) throw Error('Set OPENAI_API_KEY to run the test');
    const save = () => writeFileSync(checkpoint, JSON.stringify(state));
    for (const i of pending) {
      const body = payload(batches[i], rows, model, outputLimit);
      const reserve = cost(Buffer.byteLength(JSON.stringify(body)) + 2048, outputLimit);
      if (cost(state.input, state.output) + state.reserved + reserve > budget)
        throw Error('Test budget reached');
      state.reserved += reserve;
      save();
      const result = await send(body, key);
      state.input += result.input;
      state.output += result.output;
      state.reserved -= reserve;
      state.results[i] = result.groups;
      save();
      console.log(i + 1, 'of', batches.length, '$' + cost(state.input, state.output).toFixed(5));
    }
  }
  if (Object.keys(state.results).length === batches.length) {
    Object.assign(state, resolveGroups(rows, batches, state.results));
  }
  return { sample, state, base, usd: cost(state.input, state.output) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = await run(
    process.argv.slice(2).find((arg) => arg !== '--run') || 'data/event-test/day.json',
    process.argv.includes('--run')
  );
  if (result.state.anchors.length === result.sample.articles.length) {
    const { report } = await import('./event-report.mjs');
    report(result);
  }
}
