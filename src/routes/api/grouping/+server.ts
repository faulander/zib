import { customRates, usageSummary, monthlyBudget } from '$lib/server/event-costs';
import { json } from '@sveltejs/kit';
import { eventStatus } from '$lib/server/event-job';
export const GET = () =>
  json(
    { ...eventStatus(), budget: monthlyBudget(), usage: usageSummary(), rates: customRates() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
