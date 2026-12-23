import { JSDOM } from 'jsdom';
import { getDb } from './db';
import { getAllFolders } from './folders';
import { getAllFeeds } from './feeds';
import type { OPMLOutline } from '$lib/types';

export const maxBytes = 5 * 1024 * 1024;
export class OpmlError extends Error {}

export function parseOPML(xml: string): OPMLOutline[] {
  if (!xml.trim()) throw new OpmlError('Choose a non-empty OPML file.');
  if (Buffer.byteLength(xml) > maxBytes) throw new OpmlError('The OPML file exceeds 5 MB.');
  if (/<!DOCTYPE/i.test(xml)) throw new OpmlError('Remove the XML document type before importing.');
  let dom: JSDOM;
  try {
    dom = new JSDOM(xml, { contentType: 'text/xml' });
  } catch {
    throw new OpmlError('Invalid XML. Check the file and try again.');
  }
  try {
    const root = dom.window.document.documentElement;
    const body = Array.from(root.children).find((el) => el.localName === 'body');
    if (root.localName !== 'opml' || !body)
      throw new OpmlError('Expected an OPML document with a body.');
    function outlines(parent: Element, depth: number): OPMLOutline[] {
      if (depth > 64) throw new OpmlError('Too many nested folders.');
      return Array.from(parent.childNodes)
        .filter((node): node is Element => node.nodeType === 1)
        .filter((el) => el.localName === 'outline' && el.getAttribute('isComment') !== 'true')
        .map((el) => {
          const attr = (name: string) => el.getAttribute(name)?.trim();
          const type = attr('type')?.toLowerCase();
          const xmlUrl = attr('xmlUrl') ?? attr('xmlurl') ?? attr('xmlURL');
          const htmlUrl = attr('htmlUrl') || attr('htmlurl') || attr('htmlURL');
          const title =
            attr('title') ||
            attr('text') ||
            (xmlUrl && urlKey(xmlUrl) ? new URL(xmlUrl).hostname : 'Untitled');
          const children = outlines(el, depth + 1);
          const feed = xmlUrl !== undefined || type === 'rss' || type === 'atom' || type === 'feed';
          if (feed)
            return {
              title,
              xmlUrl: xmlUrl ?? '',
              htmlUrl,
              description: attr('description'),
              children
            };
          if (!children.length && (attr('url') || type === 'link' || type === 'include' || htmlUrl))
            return { title, xmlUrl: '' };
          return { title, children };
        });
    }
    return outlines(body, 0);
  } finally {
    dom.window.close();
  }
}

export function urlKey(url: string) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    parsed.hash = '';
    return parsed.href;
  } catch {
    return null;
  }
}

export interface ImportResult {
  feeds_created: number;
  folders_created: number;
  feeds_skipped: number;
  errors: string[];
  folders: string[];
  feeds: { title: string; host: string; folder: string | null; duplicate: boolean }[];
}

export function importOPML(xml: string, preview = false) {
  const tree = parseOPML(xml);
  const db = getDb();
  return db.transaction(() => {
    const folders = new Map(getAllFolders().map((f) => [f.name, f.id]));
    const urls = new Set(getAllFeeds().map((f) => urlKey(f.feed_url)));
    const newIds: number[] = [];
    const result: ImportResult = {
      feeds_created: 0,
      folders_created: 0,
      feeds_skipped: 0,
      errors: [],
      folders: [],
      feeds: []
    };
    const insertFolder = db.prepare(
      'INSERT INTO folders(name,position) SELECT ?,coalesce(max(position),-1)+1 FROM folders'
    );
    const insertFeed =
      db.prepare(`INSERT INTO feeds(folder_id,title,feed_url,site_url,description,position)
      SELECT ?,?,?,?,?,coalesce(max(position),-1)+1 FROM feeds WHERE folder_id IS ?`);
    function visit(outline: OPMLOutline, folder: string | null) {
      const { title, xmlUrl, htmlUrl, description } = outline;
      if (xmlUrl === undefined) {
        folder = folder ? folder + ' / ' + title : title;
        if (!folders.has(folder)) {
          const id = preview ? 0 : Number(insertFolder.run(folder).lastInsertRowid);
          folders.set(folder, id);
          result.folders.push(folder);
          result.folders_created++;
        }
      } else {
        const key = urlKey(xmlUrl);
        if (!key) result.errors.push(title + ' — missing or invalid HTTP(S) feed URL');
        else {
          const duplicate = urls.has(key);
          result.feeds.push({ title, folder, host: new URL(key).host, duplicate });
          if (duplicate) result.feeds_skipped++;
          else {
            urls.add(key);
            result.feeds_created++;
            const id = folder ? folders.get(folder)! : null;
            if (!preview)
              newIds.push(
                Number(
                  insertFeed.run(
                    id,
                    title,
                    xmlUrl,
                    htmlUrl && urlKey(htmlUrl) ? htmlUrl : null,
                    description || null,
                    id
                  ).lastInsertRowid
                )
              );
          }
        }
      }
      for (const child of outline.children ?? []) visit(child, folder);
    }
    for (const node of tree) visit(node, null);
    return { ...result, newIds };
  })();
}

function escapeXml(s: string) {
  return s
    .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('\n', '&#10;')
    .replaceAll('\r', '&#13;')
    .replaceAll('\t', '&#9;');
}
export function generateOPML(title = 'ZiB subscriptions') {
  const groups = new Map<number | null, string[]>();
  for (const feed of getAllFeeds()) {
    const name = escapeXml(feed.title);
    const attrs = [
      'type="rss"',
      'text="' + name + '"',
      'title="' + name + '"',
      'xmlUrl="' + escapeXml(feed.feed_url) + '"'
    ];
    if (feed.site_url) attrs.push('htmlUrl="' + escapeXml(feed.site_url) + '"');
    if (feed.description) attrs.push('description="' + escapeXml(feed.description) + '"');
    const lines = groups.get(feed.folder_id) ?? [];
    lines.push('<outline ' + attrs.join(' ') + '/>');
    groups.set(feed.folder_id, lines);
  }
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    '    <title>' + escapeXml(title) + '</title>',
    '    <dateCreated>' + new Date().toUTCString() + '</dateCreated>',
    '  </head>',
    '  <body>'
  ];
  for (const feed of groups.get(null) ?? []) lines.push('    ' + feed);
  for (const folder of getAllFolders()) {
    const name = escapeXml(folder.name);
    lines.push('    <outline text="' + name + '" title="' + name + '">');
    for (const feed of groups.get(folder.id) ?? []) lines.push('      ' + feed);
    lines.push('    </outline>');
  }
  return [...lines, '  </body>', '</opml>', ''].join('\n');
}
