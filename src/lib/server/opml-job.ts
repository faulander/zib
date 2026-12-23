import { backupProgress } from './backup';
import { prepareReplacement, StalePreview } from './opml-replace';
import { OpmlError } from './opml';
import { refreshAllFeeds } from './feed-fetcher';
import { serverEvents, EVENTS } from './events';
import { processGrouping } from './event-job';

type Job = {
  id: string;
  stage: 'backup' | 'applying' | 'refreshing' | 'done' | 'failed';
  result?: { feeds: number; folders: number; removed: number; backup: string };
  total: number;
  fetched: number;
  failures: number;
  error?: string;
};
let latest: Job | null = null;

export function importStatus() {
  return { job: latest, backup: backupProgress() };
}
export type ImportStatus = ReturnType<typeof importStatus>;

export function replacementRunning() {
  return !!latest && latest.stage !== 'done' && latest.stage !== 'failed';
}

export function startReplacement(
  xml: string,
  revision: string,
  choices: unknown,
  refresh: boolean
) {
  if (replacementRunning() || backupProgress())
    throw new OpmlError('A backup or replacement is already running.');
  const apply = prepareReplacement(xml, revision, choices);
  const job: Job = { id: crypto.randomUUID(), stage: 'backup', total: 0, fetched: 0, failures: 0 };
  latest = job;
  void (async () => {
    try {
      const { refreshIds, ...result } = await apply(() => {
        job.stage = 'applying';
      });
      job.result = result;
      serverEvents.emit(EVENTS.FEEDS_REFRESHED, { added: 0 });
      if (refresh && refreshIds.length) {
        job.total = refreshIds.length;
        job.stage = 'refreshing';
        const fetched = await refreshAllFeeds(refreshIds, (failed) => {
          job.fetched++;
          if (failed) job.failures++;
        });
        serverEvents.emit(EVENTS.FEEDS_REFRESHED, { added: fetched.total_added });
        void processGrouping().catch(() => console.error('Grouping failed after replacement'));
      }
      job.stage = 'done';
    } catch (error) {
      job.stage = 'failed';
      job.error = job.result
        ? 'Subscriptions were replaced, but the refresh stopped early.'
        : error instanceof StalePreview || error instanceof OpmlError
          ? error.message
          : 'Replacement failed. No subscriptions were changed.';
    }
  })();
  return importStatus();
}
