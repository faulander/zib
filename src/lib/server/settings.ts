import type { ThemeId } from '$lib/themes';
import { getDb } from './db';

export interface AppSettings {
  hideReadArticles: boolean;
  compactListView: boolean;
  autoMarkAsRead: boolean;
  highlightColorLight: string;
  highlightColorDark: string;
  // Instapaper integration
  instapaperUsername: string;
  instapaperPassword: string;
  groupingMethod: 'similarity' | 'gpt';
  gptModel: string;
  excerptMode: 'off' | 'clickbait' | 'all';
  excerptModel: string;
  // Similar articles grouping
  similarityThreshold: number;
  similarityThresholdEmbedding: number;
  // Font size offset for list view (-2 to +2)
  fontSizeOffset: number;
  // Font size offset for mobile screens (-2 to +2)
  fontSizeOffsetMobile: number;
  // Skip age filter when refreshing feeds (allow old articles)
  skipAgeFilter: boolean;
  // Highlight mode for prioritized feeds
  highlightMode: 'sort-first' | 'typographic' | 'both';
  // Embedding provider for semantic similarity
  embeddingProvider: 'none' | 'ollama' | 'openai' | 'openai-compatible';
  embeddingModel: string;
  embeddingApiUrl: string;
  embeddingApiKey: string;
  embeddingRateLimit: number;
  // Color theme (palette); light/dark mode is a separate per-device toggle
  theme: ThemeId;
}

const DEFAULTS: AppSettings = {
  hideReadArticles: false,
  compactListView: false,
  autoMarkAsRead: false,
  highlightColorLight: '#fef3c7', // amber-100
  highlightColorDark: '#422006', // amber-950
  instapaperUsername: '',
  instapaperPassword: '',
  groupingMethod: 'similarity',
  gptModel: 'gpt-5.4-mini',
  excerptMode: 'off',
  excerptModel: 'gpt-5.4-mini',
  similarityThreshold: 0.65,
  similarityThresholdEmbedding: 0.92,
  fontSizeOffset: 0,
  fontSizeOffsetMobile: 0,
  skipAgeFilter: false,
  highlightMode: 'typographic',
  embeddingProvider: 'none',
  embeddingModel: '',
  embeddingApiUrl: '',
  embeddingApiKey: '',
  embeddingRateLimit: 60,
  theme: 'default'
};

export function getSetting<K extends keyof AppSettings>(key: K): AppSettings[K] {
  const db = getDb();
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    { value: string } | undefined;

  if (!row) {
    return DEFAULTS[key];
  }

  // Parse based on type
  const defaultValue = DEFAULTS[key];
  if (typeof defaultValue === 'boolean') {
    return (row.value === 'true') as AppSettings[K];
  }
  if (typeof defaultValue === 'number') {
    return parseFloat(row.value) as AppSettings[K];
  }

  return row.value as AppSettings[K];
}

export function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value));
}

// The GPT credential is write-only in the UI and never part of serialized settings.
export function getGptKey(): string {
  const row = getDb().prepare("SELECT value FROM settings WHERE key='gptApiKey'").get() as {
    value: string;
  } | null;
  return row?.value || process.env.OPENAI_API_KEY?.trim() || '';
}

export function setGptKey(value: string) {
  getDb().prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('gptApiKey',?)").run(value);
}

export function getAllSettings() {
  return {
    hideReadArticles: getSetting('hideReadArticles'),
    compactListView: getSetting('compactListView'),
    autoMarkAsRead: getSetting('autoMarkAsRead'),
    highlightColorLight: getSetting('highlightColorLight'),
    highlightColorDark: getSetting('highlightColorDark'),
    instapaperUsername: getSetting('instapaperUsername'),
    instapaperPasswordConfigured: Boolean(getSetting('instapaperPassword')),
    groupingMethod: getSetting('groupingMethod'),
    gptModel: getSetting('gptModel'),
    excerptMode: getSetting('excerptMode'),
    excerptModel: getSetting('excerptModel'),
    gptKeyConfigured: Boolean(getGptKey()),
    similarityThreshold: getSetting('similarityThreshold'),
    similarityThresholdEmbedding: getSetting('similarityThresholdEmbedding'),
    fontSizeOffset: getSetting('fontSizeOffset'),
    fontSizeOffsetMobile: getSetting('fontSizeOffsetMobile'),
    skipAgeFilter: getSetting('skipAgeFilter'),
    highlightMode: getSetting('highlightMode'),
    embeddingProvider: getSetting('embeddingProvider'),
    embeddingModel: getSetting('embeddingModel'),
    embeddingApiUrl: getSetting('embeddingApiUrl'),
    embeddingKeyConfigured: Boolean(getSetting('embeddingApiKey') || process.env.EMBEDDING_API_KEY),
    embeddingRateLimit: getSetting('embeddingRateLimit'),
    theme: getSetting('theme')
  };
}

/**
 * Check if Instapaper is configured
 */
export function isInstapaperConfigured(): boolean {
  const username = getSetting('instapaperUsername');
  return username !== '';
}

/**
 * Check if an embedding provider is configured
 */
export function isEmbeddingConfigured(): boolean {
  const provider = getSetting('embeddingProvider');
  return provider !== 'none';
}
