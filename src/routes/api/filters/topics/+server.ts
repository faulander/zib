import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { getGptKey } from '$lib/server/settings';
import { saveTopics, topicStatus } from '$lib/server/topic-filter';
export const GET: RequestHandler = () =>
  json(topicStatus(), { headers: { 'Cache-Control': 'no-store' } });
export const PUT: RequestHandler = async ({ request }) => {
  const data = await request.json().catch(() => null);
  if (
    typeof data?.enabled !== 'boolean' ||
    typeof data.archive !== 'boolean' ||
    typeof data.topics !== 'string' ||
    typeof data.model !== 'string' ||
    (data.key !== undefined && typeof data.key !== 'string')
  )
    return json({ error: 'Invalid topic settings' }, { status: 400 });
  const settings = {
    archive: data.archive,
    enabled: data.enabled,
    topics: data.topics.trim(),
    model: data.model.trim()
  };
  const key = data.key?.trim();
  if (settings.enabled && (!settings.topics || !settings.model || !(getGptKey() || key)))
    return json({ error: 'Provide a topic, model and OpenAI key.' }, { status: 400 });
  saveTopics(settings, settings.enabled && !getGptKey() ? key : undefined);
  return json(topicStatus());
};
