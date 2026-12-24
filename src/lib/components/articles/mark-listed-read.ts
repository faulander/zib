import { READ_WRITE_HEADERS } from '../../client-version';

export async function markListedRead(requests: Record<string, unknown>[], timeoutMs = 15000) {
  let marked = 0;
  for (const body of requests) {
    // Bound both the request and response body. Never retry a bulk write
    // automatically, as new articles may have arrived in the meantime.
    const response = await fetch('/api/mark-read', {
      method: 'POST',
      headers: READ_WRITE_HEADERS,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!response.ok) throw new Error('Failed to mark articles as read');
    marked += (await response.json()).marked_count;
  }
  return marked;
}
