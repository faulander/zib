import { customRates, usageSummary } from '$lib/server/event-costs';
import { json } from '@sveltejs/kit';
import { eventStatus } from '$lib/server/event-job';
export const GET = () =>
  json(
    { ...eventStatus(), usage: usageSummary(), rates: customRates() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
