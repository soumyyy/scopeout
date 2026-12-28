import { NodeHtmlMarkdown } from "node-html-markdown";
import { findPages } from "./agent/model";
import { publicHttpsUrl, safeRequest } from "./net";

export type SearchHit = { title: string; url: string; snippet: string };
export type Page = { url: string; title: string; text: string };

const REDIRECTOR = "vertexaisearch.cloud.google.com";

/** Google returns its own redirect links, so each one is resolved to the real page address. */
async function realUrl(raw: string): Promise<string | null> {
  const url = publicHttpsUrl(raw);
  if (!url) return null;
  if (url.hostname !== REDIRECTOR) return url.href;
  const res = await safeRequest(url.href, { timeoutMs: 6000 }).catch(() => null);
  return res?.location ? (publicHttpsUrl(res.location)?.href ?? null) : null;
}

export async function search(query: string): Promise<SearchHit[]> {
  const found = await findPages(query);
  const hits = await Promise.all(found.map(async (f) => ({ ...f, url: await realUrl(f.url) })));
  const unique = new Map<string, SearchHit>();
  for (const h of hits) {
    if (h.url && !unique.has(h.url)) unique.set(h.url, { title: h.title, url: h.url, snippet: h.snippet });
  }
  return [...unique.values()].slice(0, 10);
}

const markdown = new NodeHtmlMarkdown({ ignore: ["script", "style", "noscript", "svg", "nav", "footer", "iframe", "template"] });
const wordCount = (s: string) => s.split(/\s+/).length;

/** Our own request: https only, public addresses only, every redirect checked again. */
async function readDirect(start: string): Promise<Page | null> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    const res = await safeRequest(url, { accept: "text/markdown, text/html;q=0.9, text/plain;q=0.8", timeoutMs: 12_000, maxBytes: 3_000_000 });
    if (res.status >= 300 && res.status < 400 && res.location) {
      url = new URL(res.location, url).href;
      continue;
    }
    if (res.status !== 200) return null;
    if (/markdown|text\/plain/.test(res.type)) {
      const title = /^title:\s*["']?(.+?)["']?\s*$/m.exec(res.body.slice(0, 1500))?.[1] ?? /^#\s+(.+)$/m.exec(res.body)?.[1] ?? url;
      return { url, title, text: res.body };
    }
    if (!/html/.test(res.type)) return null;
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(res.body)?.[1]?.trim() || url;
    return { url, title: decode(title), text: markdown.translate(res.body) };
  }
  return null;
}

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&#0?39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");

/** Pages that only appear once a browser has run their scripts. */
async function readRendered(url: string): Promise<Page | null> {
  if (process.env.TINYFISH_API_KEY) {
    const res = await fetch("https://api.fetch.tinyfish.ai", {
      method: "POST",
      headers: { "X-API-Key": process.env.TINYFISH_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ urls: [url], format: "markdown", ttl: 86_400, per_url_timeout_ms: 25_000 }),
      signal: AbortSignal.timeout(30_000),
    }).catch(() => null);
    const page = res?.ok ? ((await res.json()) as { results?: { final_url?: string; title?: string | null; text?: string | null }[] }).results?.[0] : null;
    if (page?.text) return { url: page.final_url ?? url, title: page.title ?? url, text: page.text };
  }
  const res = await fetch(`https://r.jina.ai/${url}`, {
    headers: { Accept: "application/json", "X-Return-Format": "markdown", "X-Timeout": "20" },
    signal: AbortSignal.timeout(28_000),
  }).catch(() => null);
  if (!res?.ok) return null;
  const { data } = (await res.json().catch(() => ({}))) as { data?: { title?: string; url?: string; content?: string } };
  return data?.content ? { url: publicHttpsUrl(data.url ?? "")?.href ?? url, title: data.title || url, text: data.content } : null;
}

async function readPage(url: string): Promise<Page | null> {
  const direct = await readDirect(url).catch(() => null);
  if (direct && wordCount(direct.text) >= 120) return direct;
  const rendered = await readRendered(url).catch(() => null);
  if (rendered && wordCount(rendered.text) >= 60) return rendered;
  // A short page is still a page. An empty shell waiting for a browser is not.
  return direct && direct.text.trim().length >= 200 ? direct : null;
}

export async function readPages(urls: string[]): Promise<{ asked: string; page: Page | null }[]> {
  return Promise.all(urls.map(async (asked) => ({ asked, page: await readPage(asked).catch(() => null) })));
}
