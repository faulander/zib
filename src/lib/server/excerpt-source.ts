import { lookup } from 'node:dns/promises';
import { isIPv4 } from 'node:net';
import { Readability } from '@mozilla/readability';
import { JSDOM, VirtualConsole } from 'jsdom';

// Automatic fetching follows feed-controlled links. Pin a public address for
// each hop, preserving the publisher's Host and TLS name.
export function publicAddress(ip: string) {
  if (!isIPv4(ip)) return false;
  const [a, b, c] = ip.split('.').map(Number);
  return !(
    [0, 10, 127].includes(a) ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  );
}

async function publisherText(url: string) {
  const signal = AbortSignal.timeout(10000);
  let target = new URL(url);
  for (let redirects = 0; redirects <= 3; redirects++) {
    if (
      !['https:', 'http:'].includes(target.protocol) ||
      target.username ||
      target.password ||
      target.port ||
      target.hostname.includes(':')
    )
      return '';
    const host = target.hostname;
    const { address } = await lookup(host, { family: 4 });
    if (!publicAddress(address)) return '';
    const pinned = new URL(target);
    pinned.hostname = address;
    const res = await fetch(pinned, {
      signal,
      redirect: 'manual',
      headers: { Host: host, 'User-Agent': 'Mozilla/5.0 (compatible; RSSReader/1.0)' },
      tls: { serverName: host }
    });
    const next = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && next) {
      await res.body?.cancel();
      target = new URL(next, target);
      continue;
    }
    if (
      !res.ok ||
      !res.body ||
      !res.headers.get('content-type')?.toLowerCase().includes('text/html')
    ) {
      await res.body?.cancel();
      return '';
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0,
      html = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 3000000) {
        await reader.cancel();
        return '';
      }
      html += decoder.decode(value, { stream: true });
    }
    const dom = new JSDOM(html + decoder.decode(), {
      url: target.href,
      virtualConsole: new VirtualConsole()
    });
    try {
      const article = new Readability(dom.window.document).parse();
      const text = article?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      if (
        /haben sie ein pur-abo|sie haben ein pur-abo|enable javascript and cookies to continue|verify you are human/i.test(
          text
        )
      )
        return '';
      return text;
    } finally {
      dom.window.close();
    }
  }
  return '';
}

function plain(html: string | null) {
  if (!html) return '';
  const doc = JSDOM.fragment(html.slice(0, 80000));
  doc.querySelectorAll('script,style,noscript').forEach((el) => el.remove());
  return (doc.textContent || '').replace(/\s+/g, ' ').trim();
}

export async function excerptSource(row: {
  url: string | null;
  full_content: string | null;
  rss_content: string | null;
}) {
  const full = plain(row.full_content);
  const rss = plain(row.rss_content);
  let text = full.length > rss.length ? full : rss;
  if (!full && row.url && rss.length < 6000) {
    const extracted = await publisherText(row.url).catch(() => '');
    if (extracted.length > text.length) text = extracted;
  }
  return text.slice(0, 6000);
}
