import { saveRates } from '$lib/server/event-costs';
import type { Rates } from '$lib/event-prices';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
  getAllSettings,
  getSetting,
  setGptKey,
  getGptKey,
  setSetting,
  isInstapaperConfigured,
  isEmbeddingConfigured,
  type AppSettings
} from '$lib/server/settings';
import { processEvents } from '$lib/server/event-job';
import { isThemeId } from '$lib/themes';

export const GET: RequestHandler = async () => {
  const settings = getAllSettings();
  return json({
    ...settings,
    instapaperEnabled: isInstapaperConfigured(),
    embeddingEnabled: isEmbeddingConfigured()
  });
};

export const PATCH: RequestHandler = async ({ request }) => {
  const updates = (await request.json()) as Partial<AppSettings> & {
    gptApiKey?: string;
    gptRates?: Rates;
  };
  if (
    !updates ||
    typeof updates !== 'object' ||
    [
      updates.embeddingApiKey,
      updates.embeddingApiUrl,
      updates.instapaperPassword,
      updates.instapaperUsername
    ].some((v) => v !== undefined && typeof v !== 'string')
  )
    return json({ error: 'Invalid settings' }, { status: 400 });
  const changedEndpoint =
    updates.embeddingApiUrl !== undefined &&
    updates.embeddingApiUrl !== getSetting('embeddingApiUrl');
  if (updates.embeddingApiUrl) {
    try {
      const endpoint = new URL(updates.embeddingApiUrl);
      if (
        !['https:', 'http:'].includes(endpoint.protocol) ||
        endpoint.username ||
        endpoint.password ||
        endpoint.search ||
        endpoint.hash
      )
        throw Error();
    } catch {
      return json({ error: 'Invalid embedding endpoint' }, { status: 400 });
    }
  }
  if (
    updates.groupingMethod !== undefined &&
    !['similarity', 'gpt'].includes(updates.groupingMethod)
  ) {
    return json({ error: 'Invalid grouping method' }, { status: 400 });
  }
  if (
    updates.gptModel !== undefined &&
    (typeof updates.gptModel !== 'string' || !updates.gptModel.trim())
  ) {
    return json({ error: 'Enter an OpenAI model ID' }, { status: 400 });
  }
  if (updates.gptApiKey !== undefined && typeof updates.gptApiKey !== 'string') {
    return json({ error: 'Invalid API key' }, { status: 400 });
  }
  if (
    updates.gptRates !== undefined &&
    (!updates.gptModel ||
      !updates.gptRates ||
      ![updates.gptRates.input, updates.gptRates.cached, updates.gptRates.output].every(
        (n) => Number.isFinite(n) && n >= 0
      ))
  ) {
    return json({ error: 'Enter three non-negative rates' }, { status: 400 });
  }
  const key =
    updates.gptApiKey === undefined
      ? getGptKey()
      : updates.gptApiKey.trim() || process.env.OPENAI_API_KEY?.trim();
  if (updates.groupingMethod === 'gpt' && !key) {
    return json(
      { error: 'Enter an OpenAI API key or set OPENAI_API_KEY on the server' },
      { status: 400 }
    );
  }

  // Validate before writing anything so a bad theme doesn't leave a partial update
  if (updates.theme !== undefined && !isThemeId(updates.theme)) {
    return json({ error: 'Unknown theme' }, { status: 400 });
  }

  if (updates.gptRates && updates.gptModel) saveRates(updates.gptModel.trim(), updates.gptRates);
  if (updates.gptApiKey !== undefined) setGptKey(updates.gptApiKey.trim());
  if (updates.gptModel !== undefined) setSetting('gptModel', updates.gptModel.trim());
  if (updates.groupingMethod !== undefined) setSetting('groupingMethod', updates.groupingMethod);
  if (updates.groupingMethod === 'gpt') void processEvents();

  if (updates.hideReadArticles !== undefined) {
    setSetting('hideReadArticles', updates.hideReadArticles);
  }

  if (updates.compactListView !== undefined) {
    setSetting('compactListView', updates.compactListView);
  }

  if (updates.autoMarkAsRead !== undefined) {
    setSetting('autoMarkAsRead', updates.autoMarkAsRead);
  }

  if (updates.highlightColorLight !== undefined) {
    setSetting('highlightColorLight', updates.highlightColorLight);
  }

  if (updates.highlightColorDark !== undefined) {
    setSetting('highlightColorDark', updates.highlightColorDark);
  }

  if (updates.instapaperUsername !== undefined) {
    if (
      updates.instapaperUsername !== getSetting('instapaperUsername') &&
      updates.instapaperPassword === undefined
    )
      setSetting('instapaperPassword', '');
    setSetting('instapaperUsername', updates.instapaperUsername);
  }

  if (updates.instapaperPassword !== undefined) {
    setSetting('instapaperPassword', updates.instapaperPassword);
  }

  if (updates.similarityThreshold !== undefined) {
    setSetting('similarityThreshold', updates.similarityThreshold);
  }

  if (updates.similarityThresholdEmbedding !== undefined) {
    setSetting('similarityThresholdEmbedding', updates.similarityThresholdEmbedding);
  }

  if (updates.fontSizeOffset !== undefined) {
    setSetting('fontSizeOffset', updates.fontSizeOffset);
  }

  if (updates.fontSizeOffsetMobile !== undefined) {
    setSetting('fontSizeOffsetMobile', updates.fontSizeOffsetMobile);
  }

  if (updates.skipAgeFilter !== undefined) {
    setSetting('skipAgeFilter', updates.skipAgeFilter);
  }

  if (updates.highlightMode !== undefined) {
    setSetting('highlightMode', updates.highlightMode);
  }

  if (updates.embeddingProvider !== undefined) {
    setSetting('embeddingProvider', updates.embeddingProvider);
  }

  if (updates.embeddingModel !== undefined) {
    setSetting('embeddingModel', updates.embeddingModel);
  }

  if (updates.embeddingApiUrl !== undefined) {
    setSetting('embeddingApiUrl', updates.embeddingApiUrl);
  }

  if (changedEndpoint && updates.embeddingApiKey === undefined) setSetting('embeddingApiKey', '');
  if (updates.embeddingApiKey !== undefined) {
    setSetting('embeddingApiKey', updates.embeddingApiKey);
  }

  if (updates.embeddingRateLimit !== undefined) {
    setSetting('embeddingRateLimit', updates.embeddingRateLimit);
  }

  if (updates.theme !== undefined) {
    setSetting('theme', updates.theme);
  }

  const settings = getAllSettings();
  return json({
    ...settings,
    instapaperEnabled: isInstapaperConfigured(),
    embeddingEnabled: isEmbeddingConfigured()
  });
};
