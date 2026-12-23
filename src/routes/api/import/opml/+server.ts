import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { importOPML, maxBytes, OpmlError } from '$lib/server/opml';
import { previewReplacement, replaceOPML, StalePreview } from '$lib/server/opml-replace';
import { refreshAllFeeds } from '$lib/server/feed-fetcher';
import { processGrouping } from '$lib/server/event-job';
import { EVENTS, serverEvents } from '$lib/server/events';

async function refreshImported(ids: number[]) {
  const result = await refreshAllFeeds(ids);
  serverEvents.emit(EVENTS.FEEDS_REFRESHED, { added: result.total_added });
  await processGrouping();
}

export const POST: RequestHandler = async ({ request, url, platform }) => {
  const replacing = url.searchParams.get('mode') === 'replace';
  let form: FormData | undefined;
  const preview = url.searchParams.get('preview') === 'true';
  const refresh = url.searchParams.get('refresh') === 'true';
  if (Number(request.headers.get('content-length')) > maxBytes + 65536)
    return json({ error: 'The OPML file exceeds 5 MB.' }, { status: 413 });
  let xml: string;
  try {
    if (request.headers.get('content-type')?.includes('multipart/form-data')) {
      form = await request.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string')
        return json({ error: 'Choose an OPML file.' }, { status: 400 });
      if (file.size > maxBytes)
        return json({ error: 'The OPML file exceeds 5 MB.' }, { status: 413 });
      xml = await file.text();
    } else xml = await request.text();
  } catch {
    return json({ error: 'Unable to read the uploaded file.' }, { status: 400 });
  }
  try {
    if (replacing) {
      const headers = { 'Cache-Control': 'no-store' };
      if (preview) return json(previewReplacement(xml), { headers });
      if (form?.get('confirm') !== 'replace' || typeof form.get('revision') !== 'string')
        throw new OpmlError('Preview and confirm the replacement first.');
      let choices: unknown;
      try {
        choices = JSON.parse(String(form.get('choices')));
      } catch {
        throw new OpmlError('Invalid feed matches.');
      }
      // A full SQLite snapshot can take longer than Bun's idle connection timeout.
      (
        platform as
          { server?: { timeout?: (request: Request, seconds: number) => void } } | undefined
      )?.server?.timeout?.(request, 0);
      const { refreshIds, ...result } = replaceOPML(xml, String(form.get('revision')), choices);
      serverEvents.emit(EVENTS.FEEDS_REFRESHED, { added: 0 });
      if (refresh && refreshIds.length)
        void refreshImported(refreshIds).catch(() =>
          console.error('Could not refresh replaced feeds')
        );
      return json(result, { headers });
    }
    const { newIds, ...result } = importOPML(xml, preview);
    if (newIds.length && refresh)
      void refreshImported(newIds).catch(() => console.error('Could not refresh imported feeds'));
    return json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof StalePreview) return json({ error: error.message }, { status: 409 });
    if (error instanceof OpmlError) return json({ error: error.message }, { status: 400 });
    return json({ error: 'Import failed. No subscriptions were changed.' }, { status: 500 });
  }
};
