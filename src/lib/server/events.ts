import { EventEmitter } from 'events';

// Shared event emitter for server-side events
export const serverEvents = new EventEmitter();

// Event types
export const EVENTS = {
  EXCERPT_PROGRESS: 'excerpt-progress',
  FEEDS_REFRESHED: 'feeds-refreshed',
  ARTICLES_UPDATED: 'articles-updated'
} as const;
