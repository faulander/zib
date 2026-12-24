import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { createBackup, getBackupList, cleanOldBackups, backupProgress } from '$lib/server/backup';
function allowLongRequest({ request, platform }: Parameters<RequestHandler>[0]) {
  (
    platform as { server?: { timeout?: (request: Request, seconds: number) => void } } | undefined
  )?.server?.timeout?.(request, 0);
}

// GET — list backups or download a specific one
export const GET: RequestHandler = async (event) => {
  const { url } = event;
  const download = url.searchParams.get('download');

  if (download === 'latest') {
    try {
      allowLongRequest(event);
      const backupPath = await createBackup(true);
      const data = Bun.file(backupPath);
      cleanOldBackups(5);

      return new Response(data, {
        headers: {
          'Content-Type': 'application/x-sqlite3',
          'Content-Disposition': `attachment; filename="zib_backup_${new Date().toISOString().slice(0, 10)}.db"`,
          'Content-Length': String(data.size)
        }
      });
    } catch (err) {
      return json(
        { error: 'Failed to create backup: ' + (err instanceof Error ? err.message : String(err)) },
        { status: 500 }
      );
    }
  }

  // List backups
  const backups = getBackupList();
  return json(
    { backups, progress: backupProgress() },
    { headers: { 'Cache-Control': 'no-store' } }
  );
};

// POST — create a backup
export const POST: RequestHandler = async (event) => {
  try {
    allowLongRequest(event);
    const backupPath = await createBackup();
    cleanOldBackups(5);
    const backups = getBackupList();
    return json({ success: true, path: backupPath, backups });
  } catch (err) {
    return json(
      { error: 'Backup failed: ' + (err instanceof Error ? err.message : String(err)) },
      { status: 500 }
    );
  }
};
