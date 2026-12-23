import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { repeatStatus, saveRepeats, undoRepeat } from '$lib/server/repeats';
import { getGptKey } from '$lib/server/settings';

export const GET: RequestHandler = () =>
  json(repeatStatus(), { headers: { 'Cache-Control': 'no-store' } });
export const PUT: RequestHandler = async ({ request }) => {
  const d = await request.json().catch(() => null);
  if (
    !['off', 'badge', 'auto'].includes(d?.mode) ||
    ![1, 3, 7, 14].includes(d.days) ||
    ![1, 2, 3, 5].includes(d.threshold) ||
    typeof d.model !== 'string' ||
    !d.model.trim() ||
    (d.key !== undefined && typeof d.key !== 'string')
  )
    return json({ error: 'Invalid previously read story settings.' }, { status: 400 });
  if (d.mode !== 'off' && !getGptKey() && !d.key?.trim())
    return json({ error: 'Configure an OpenAI API key.' }, { status: 400 });
  saveRepeats({ ...d, model: d.model.trim() }, d.key?.trim());
  return json(repeatStatus());
};
export const DELETE: RequestHandler = async ({ request }) => {
  const d = await request.json().catch(() => null);
  if (!Number.isSafeInteger(d?.id) || !undoRepeat(d.id))
    return json({ error: 'This article has already changed.' }, { status: 409 });
  return json(repeatStatus());
};
