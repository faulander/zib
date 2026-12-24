import { getDb } from './db';
import { estimate, suggestedRates, type Rates, type Usage } from '../event-prices';

export function customRates(): Record<string, Rates> {
  const rows = getDb().prepare('SELECT * FROM event_prices').all() as (Rates & { model: string })[];
  return Object.fromEntries(rows.map(({ model, ...rates }) => [model, rates]));
}
export function saveRates(model: string, rates: Rates) {
  const db = getDb();
  db.transaction(() => {
    db.prepare(
      'INSERT OR REPLACE INTO event_prices(model,input,cached,output) VALUES (?,?,?,?)'
    ).run(model, rates.input, rates.cached, rates.output);
    db.prepare(
      `UPDATE event_usage SET usd=((input-cached)*? + cached*? + output*?)/1000000.0 WHERE model=? AND usd IS NULL`
    ).run(rates.input, rates.cached, rates.output, model);
  })();
}
export function recordUsage(
  run: string,
  model: string,
  input: number,
  cached: number,
  output: number
) {
  const custom = customRates();
  const defaults = run.startsWith('embeddings:') ? embeddingRates : suggestedRates;
  const rates = Object.hasOwn(custom, model)
    ? custom[model]
    : Object.hasOwn(defaults, model)
      ? defaults[model]
      : null;
  const usd = rates ? estimate(rates, input, cached, output) : null;
  getDb()
    .prepare('INSERT INTO event_usage(run,model,input,cached,output,usd) VALUES(?,?,?,?,?,?)')
    .run(run, model, input, cached, output, usd);
}
export function usageSummary(kind: 'grouping' | 'topics' | 'excerpts' | 'repeats' = 'grouping') {
  const scope = {
    grouping:
      "run NOT LIKE 'topics:%' AND run NOT LIKE 'excerpts:%' AND run NOT LIKE 'repeats:%' AND run NOT LIKE 'embeddings:%'",
    repeats: "run LIKE 'repeats:%'",
    topics: "run LIKE 'topics:%'",
    excerpts: "run LIKE 'excerpts:%'"
  }[kind];
  const db = getDb();
  const summarize = (where: string) =>
    db
      .prepare(
        `SELECT count(*) requests,coalesce(sum(input),0) input,coalesce(sum(cached),0) cached,coalesce(sum(output),0) output,coalesce(sum(usd),0) usd,count(*)-count(usd) unpriced FROM event_usage WHERE ${scope} ${where}`
      )
      .get() as Usage;
  return {
    last: summarize(
      `AND run=(SELECT run FROM event_usage WHERE ${scope} ORDER BY rowid DESC LIMIT 1)`
    ),
    month: summarize("AND created_at>=datetime('now','start of month')"),
    total: summarize('')
  };
}

const embeddingRates: Record<string, Rates> = {
  'text-embedding-3-small': { input: 0.02, cached: 0, output: 0 },
  'text-embedding-3-large': { input: 0.13, cached: 0, output: 0 },
  'text-embedding-ada-002': { input: 0.1, cached: 0, output: 0 }
};

export function monthlyBudget() {
  const raw = process.env.ZIB_MONTHLY_USD?.trim();
  const limit = raw ? Number(raw) : null;
  const { spent, unpriced } = getDb()
    .prepare(
      "SELECT coalesce(sum(usd),0) spent,count(*)-count(usd) unpriced FROM event_usage WHERE created_at>=datetime('now','start of month')"
    )
    .get() as { spent: number; unpriced: number };
  const blocked = limit !== null && (!Number.isFinite(limit) || spent >= limit || unpriced > 0);
  return { limit, spent, unpriced, blocked };
}

export function checkBudget(model: string, embedding = false) {
  if (!process.env.ZIB_MONTHLY_USD?.trim()) return;
  if (monthlyBudget().blocked) throw Error('Monthly budget blocked');
  if (
    !Object.hasOwn(customRates(), model) &&
    !Object.hasOwn(embedding ? embeddingRates : suggestedRates, model)
  )
    throw Error('Missing model price');
}
