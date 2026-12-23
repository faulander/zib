import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { excerptStatus, saveExcerpts } from '$lib/server/excerpts';
import { getGptKey } from '$lib/server/settings';

export const GET: RequestHandler = ({ url }) =>
  json(excerptStatus(url.searchParams.get('model')?.trim() || undefined), {
    headers: { 'Cache-Control': 'no-store' }
  });
export const PUT: RequestHandler = async ({ request }) => {
  const data = await request.json().catch(() => null);
  if (
    !['off', 'clickbait', 'all'].includes(data?.mode) ||
    typeof data.model !== 'string' ||
    !data.model.trim() ||
    (data.key !== undefined && typeof data.key !== 'string')
  ) {
    return json({ error: 'Choose a mode and enter a model ID.' }, { status: 400 });
  }
  const key = data.key?.trim();
  if (data.mode !== 'off' && !getGptKey() && !key)
    return json({ error: 'Configure an OpenAI API key.' }, { status: 400 });
  saveExcerpts(data.mode, data.model.trim(), data.mode !== 'off' && !getGptKey() ? key : undefined);
  return json(excerptStatus());
};
