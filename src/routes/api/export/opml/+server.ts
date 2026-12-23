import type { RequestHandler } from './$types';
import { generateOPML } from '$lib/server/opml';

export const GET: RequestHandler = async () => {
  const opml = generateOPML();

  return new Response(opml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Disposition': 'attachment; filename="feeds.opml"'
    }
  });
};
