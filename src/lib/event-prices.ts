export type Rates = { input: number; cached: number; output: number };
// Standard Responses API rates in USD per million tokens.
// https://developers.openai.com/api/docs/pricing
export const suggestedRates: Record<string, Rates> = {
  'gpt-5.4-mini': { input: 0.75, cached: 0.075, output: 4.5 },
  'gpt-5.4-nano': { input: 0.2, cached: 0.02, output: 1.25 },
  'gpt-5.4': { input: 2.5, cached: 0.25, output: 15 }
};
export function estimate(rates: Rates, input: number, cached: number, output: number) {
  return ((input - cached) * rates.input + cached * rates.cached + output * rates.output) / 1e6;
}
export type Usage = {
  requests: number;
  input: number;
  cached: number;
  output: number;
  usd: number;
  unpriced: number;
};
