import { Database } from 'bun:sqlite';
import { getDb } from './db';
import {
  mkdirSync,
  existsSync,
  readdirSync,
  unlinkSync,
  statSync,
  renameSync,
  rmSync
} from 'node:fs';
import { join, dirname } from 'node:path';

const DB_PATH = process.env.DATABASE_PATH || 'data/rss.db';
const BACKUP_DIR = join(dirname(DB_PATH), 'backups');

let active: { path: string; started: number; estimatedBytes: number } | undefined;

export function backupProgress() {
  if (!active) return null;
  const { path, started, estimatedBytes } = active;
  const bytes = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
  return { elapsed: Math.floor((Date.now() - started) / 1000), bytes, estimatedBytes };
}

// A separate SQLite connection can snapshot the WAL while the server keeps serving requests.
// Pass paths as arguments so even unusual filenames never become executable code.
const worker = `
 import {Database} from 'bun:sqlite';
 const [source,target]=process.argv.slice(-2);
 const db=new Database(source,{readonly:true});
 db.run('PRAGMA busy_timeout=5000');
 db.prepare('VACUUM INTO ?').run(target);
 db.close();
`;

export async function createBackup(redact = false): Promise<string> {
  if (active) throw Error('A database backup is already running.');
  const db = getDb();
  mkdirSync(BACKUP_DIR, { recursive: true });
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 23);
  const destination = join(BACKUP_DIR, 'rss_backup_' + timestamp + '.db');
  const path = destination + '.partial';
  const { size } = db
    .prepare(
      'SELECT (page_count-freelist_count)*page_size size FROM pragma_page_count,pragma_freelist_count,pragma_page_size'
    )
    .get() as { size: number };
  active = { path, started: Date.now(), estimatedBytes: size };
  try {
    if (DB_PATH === ':memory:') {
      // In-memory databases are only accessible in their owning process.
      db.prepare('VACUUM INTO ?').run(path);
    } else {
      const child = Bun.spawn([process.execPath, '-e', worker, '--', DB_PATH, path], {
        stdout: 'ignore',
        stderr: 'ignore'
      });
      if ((await child.exited) !== 0)
        throw Error('Could not write the SQLite snapshot. Check disk space and permissions.');
    }
    if (redact) {
      const copy = new Database(path);
      try {
        copy.run('PRAGMA journal_mode=DELETE');
        copy.run('PRAGMA secure_delete=ON');
        copy.run(
          "DELETE FROM settings WHERE key IN ('instapaperPassword','embeddingApiKey','gptApiKey')"
        );
      } finally {
        copy.close();
      }
    }
    renameSync(path, destination);
    return destination;
  } finally {
    active = undefined;
    rmSync(path, { force: true });
    rmSync(path + '-journal', { force: true });
  }
}

export function getBackupList(): { name: string; size: number; created_at: string }[] {
  if (!existsSync(BACKUP_DIR)) return [];

  return readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.db'))
    .map((name) => {
      const fullPath = join(BACKUP_DIR, name);
      const stat = statSync(fullPath);
      return {
        name,
        size: stat.size,
        created_at: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function cleanOldBackups(keepCount: number = 5): number {
  const backups = getBackupList();
  let deleted = 0;

  for (let i = keepCount; i < backups.length; i++) {
    try {
      unlinkSync(join(BACKUP_DIR, backups[i].name));
      deleted++;
    } catch {
      // Ignore deletion errors
    }
  }

  return deleted;
}
