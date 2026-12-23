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
  const rates = Object.hasOwn(custom, model)
    ? custom[model]
    : Object.hasOwn(suggestedRates, model)
      ? suggestedRates[model]
      : null;
  const usd = rates ? estimate(rates, input, cached, output) : null;
  getDb()
    .prepare('INSERT INTO event_usage(run,model,input,cached,output,usd) VALUES(?,?,?,?,?,?)')
    .run(run, model, input, cached, output, usd);
}
export function usageSummary(kind: 'grouping' | 'topics' | 'excerpts' | 'repeats' = 'grouping') {
  const scope = {
    grouping: "run NOT LIKE 'topics:%' AND run NOT LIKE 'excerpts:%' AND run NOT LIKE 'repeats:%'",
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
