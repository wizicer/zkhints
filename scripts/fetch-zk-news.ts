import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface SourceConfig {
  id: string;
  name: string;
  category: string;
  type: "rss" | "atom" | "discourse" | "html";
  url: string;
  tags?: string[];
  enabled?: boolean;
}

interface NewsItem {
  sourceId: string;
  sourceName: string;
  category: string;
  title: string;
  url: string;
  publishedAt: string; // YYYY-MM-DD
  publishedIso: string;
  snippet?: string;
}

interface SourceError {
  sourceId: string;
  url: string;
  error: string;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_SOURCES_PATH = path.join(__dirname, "zk-sources.json");
const REQUEST_TIMEOUT_MS = 12_000;
const CONCURRENCY = 6;

const ZK_KEYWORDS = [
  "zk",
  "zero-knowledge",
  "zero knowledge",
  "snark",
  "stark",
  "zkvm",
  "zkevm",
  "plonk",
  "groth16",
  "sumcheck",
  "sum-check",
  "folding",
  "lookup",
  "fri",
  "whir",
  "binius",
  "stwo",
  "jolt",
  "sp1",
  "openvm",
  "risc0",
  "risc zero",
  "noir",
  "cairo",
  "circom",
  "halo2",
  "leanvm",
  "leanpcs",
  "leansphincs",
  "post-quantum",
  "post quantum",
  "lattice",
  "mpc",
  "fhe",
  "homomorphic",
  "bn254",
  "poseidon",
  "privacy",
  "shielded",
  "signature",
  "cryptograph",
  "formal verification",
  "soundness"
];

function decodeEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTags(input: string): string {
  return decodeEntities(input).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function formatDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateSafe(raw: string | undefined): Date | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim();
  if (!cleaned) return undefined;
  const ts = Date.parse(cleaned);
  if (Number.isNaN(ts)) return undefined;
  return new Date(ts);
}

function extractTag(block: string, tagNames: string[]): string | undefined {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "i"));
    if (match?.[1]) return stripTags(match[1]);
  }
  return undefined;
}

function extractLink(block: string, baseUrl: string): string | undefined {
  const hrefMatch = block.match(/<link[^>]+href=["']([^"']+)["'][^>]*>/i);
  if (hrefMatch?.[1]) {
    return new URL(decodeEntities(hrefMatch[1].trim()), baseUrl).toString();
  }
  const textLink = extractTag(block, ["link", "guid"]);
  if (textLink && /^https?:\/\//i.test(textLink)) {
    return textLink;
  }
  if (textLink && textLink.startsWith("/")) {
    return new URL(textLink, baseUrl).toString();
  }
  return undefined;
}

function parseFeedXml(xml: string, source: SourceConfig, limit: number): NewsItem[] {
  const items: NewsItem[] = [];
  const itemMatches = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) ?? [];
  for (const block of itemMatches) {
    const title = extractTag(block, ["title"]);
    const url = extractLink(block, source.url);
    const dateStr = extractTag(block, ["pubDate", "published", "updated", "dc:date"]);
    const parsedDate = parseDateSafe(dateStr);
    if (!title || !url || !parsedDate) continue;
    const rawDesc = extractTag(block, ["description", "summary", "content:encoded", "content"]);
    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      title,
      url,
      publishedAt: formatDate(parsedDate),
      publishedIso: parsedDate.toISOString(),
      snippet: rawDesc ? rawDesc.slice(0, 200) : undefined
    });
    if (items.length >= limit) break;
  }
  return items;
}

function parseDiscourseJson(rawJson: string, source: SourceConfig, limit: number): NewsItem[] {
  const data = JSON.parse(rawJson) as {
    topic_list?: {
      topics?: Array<{
        id: number;
        slug: string;
        title?: string;
        created_at?: string;
        bumped_at?: string;
        tags?: string[];
      }>;
    };
  };
  const origin = new URL(source.url).origin;
  const topics = data.topic_list?.topics ?? [];
  const items: NewsItem[] = [];
  for (const topic of topics) {
    if (!topic.title || !topic.slug) continue;
    const parsedDate = parseDateSafe(topic.created_at ?? topic.bumped_at);
    if (!parsedDate) continue;
    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      title: topic.title.trim(),
      url: `${origin}/t/${topic.slug}/${topic.id}`,
      publishedAt: formatDate(parsedDate),
      publishedIso: parsedDate.toISOString(),
      snippet: topic.tags?.length ? `tags: ${topic.tags.join(", ")}` : undefined
    });
    if (items.length >= limit) break;
  }
  return items;
}

function parseHtmlArticles(html: string, source: SourceConfig, limit: number): NewsItem[] {
  const items: NewsItem[] = [];
  const seen = new Set<string>();
  const baseUrl = new URL(source.url);

  // First check if the page embeds JSON-LD or Next.js/Astro serialized dates near links
  const anchorRegex = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const href = match[1];
    const anchorHtml = match[2];
    if (!href || href.startsWith("mailto:") || href.startsWith("javascript:")) continue;
    let absUrl: string;
    try {
      absUrl = new URL(decodeEntities(href), baseUrl).toString();
    } catch {
      continue;
    }
    const parsedUrl = new URL(absUrl);
    if (parsedUrl.origin !== baseUrl.origin) continue;
    if (parsedUrl.pathname === baseUrl.pathname || parsedUrl.pathname === "/") continue;
    if (seen.has(absUrl)) continue;

    // Look in a window around the anchor for a date string
    const start = Math.max(0, match.index - 400);
    const end = Math.min(html.length, match.index + match[0].length + 400);
    const context = html.slice(start, end);
    const dateMatch =
      context.match(/datetime=["']([^"']+)["']/i)?.[1] ??
      context.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1] ??
      context.match(/\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s+20\d{2})\b/i)?.[1];
    const parsedDate = parseDateSafe(dateMatch);
    if (!parsedDate) continue;

    // Prefer heading inside anchor, else stripped anchor text
    const heading = anchorHtml.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i)?.[1];
    const title = stripTags(heading ?? anchorHtml);
    if (title.length < 8 || title.length > 220) continue;

    seen.add(absUrl);
    items.push({
      sourceId: source.id,
      sourceName: source.name,
      category: source.category,
      title,
      url: absUrl,
      publishedAt: formatDate(parsedDate),
      publishedIso: parsedDate.toISOString()
    });
    if (items.length >= limit) break;
  }
  return items;
}

async function fetchSource(source: SourceConfig, limit: number): Promise<NewsItem[]> {
  const response = await fetch(source.url, {
    headers: {
      "user-agent": "Mozilla/5.0 (compatible; zkhint-news-fetcher/1.0)",
      accept: "application/rss+xml,application/atom+xml,application/json,text/html,*/*"
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const body = await response.text();
  if (source.type === "discourse") {
    return parseDiscourseJson(body, source, limit);
  }
  if (source.type === "rss" || source.type === "atom") {
    if (body.trimStart().startsWith("<!DOCTYPE html") || body.trimStart().startsWith("<html")) {
      return parseHtmlArticles(body, source, limit);
    }
    return parseFeedXml(body, source, limit);
  }
  // If an HTML blog page actually exposes an RSS/Atom link, auto-follow it once
  const altFeed = body.match(/<link[^>]+type=["']application\/(?:rss|atom)\+xml["'][^>]+href=["']([^"']+)["']/i)?.[1];
  if (altFeed) {
    const feedUrl = new URL(decodeEntities(altFeed), source.url).toString();
    const feedRes = await fetch(feedUrl, {
      headers: { "user-agent": "Mozilla/5.0 (compatible; zkhint-news-fetcher/1.0)" },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    });
    if (feedRes.ok) {
      const feedBody = await feedRes.text();
      const feedItems = parseFeedXml(feedBody, { ...source, url: feedUrl }, limit);
      if (feedItems.length > 0) return feedItems;
    }
  }
  return parseHtmlArticles(body, source, limit);
}

function matchesZkKeywords(item: NewsItem): boolean {
  const hay = `${item.title} ${item.snippet ?? ""}`.toLowerCase();
  return ZK_KEYWORDS.some((kw) => hay.includes(kw));
}

function parseCliArgs(argv: string[]) {
  const opts = {
    from: "",
    to: "",
    days: 3,
    hasExplicitRange: false,
    categories: new Set<string>(),
    sources: new Set<string>(),
    zkOnly: false,
    json: false,
    limit: 50
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--from" && argv[i + 1]) {
      opts.from = argv[++i]!;
      opts.hasExplicitRange = true;
    } else if (arg === "--to" && argv[i + 1]) {
      opts.to = argv[++i]!;
      opts.hasExplicitRange = true;
    } else if (arg === "--days" && argv[i + 1]) {
      opts.days = Number.parseInt(argv[++i]!, 10);
    } else if (arg === "--category" && argv[i + 1]) {
      argv[++i]!.split(",").map((s) => s.trim()).filter(Boolean).forEach((s) => opts.categories.add(s));
    } else if (arg === "--source" && argv[i + 1]) {
      argv[++i]!.split(",").map((s) => s.trim()).filter(Boolean).forEach((s) => opts.sources.add(s));
    } else if (arg === "--limit" && argv[i + 1]) {
      opts.limit = Number.parseInt(argv[++i]!, 10);
    } else if (arg === "--zk-only") {
      opts.zkOnly = true;
    } else if (arg === "--json") {
      opts.json = true;
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage: npm run news:fetch -- [options]
  --days <n>           Look back N days from today (default: 3)
  --from <YYYY-MM-DD>  Start date (inclusive)
  --to <YYYY-MM-DD>    End date (inclusive, default: today)
  --category <list>    Filter by category (paper,forum,security,zkvm,blog,github)
  --source <list>      Filter by source id (comma-separated)
  --zk-only            Keep only items matching ZK/cryptography/PQ keywords
  --limit <n>          Max items parsed per source (default: 50)
  --json               Output structured JSON`);
      process.exit(0);
    }
  }
  const today = new Date();
  const toDate = opts.to || formatDate(today);
  let fromDate = opts.from;
  if (!fromDate) {
    const start = new Date(`${toDate}T00:00:00Z`);
    start.setUTCDate(start.getUTCDate() - Math.max(0, opts.days - 1));
    fromDate = formatDate(start);
  }
  return { ...opts, fromDate, toDate };
}

async function run() {
  const opts = parseCliArgs(process.argv.slice(2));
  const rawSources = JSON.parse(fs.readFileSync(DEFAULT_SOURCES_PATH, "utf8")) as SourceConfig[];
  const activeSources = rawSources.filter((s) => {
    if (s.enabled === false) return false;
    if (opts.categories.size > 0 && !opts.categories.has(s.category)) return false;
    if (opts.sources.size > 0 && !opts.sources.has(s.id)) return false;
    return true;
  });

  const allItems: NewsItem[] = [];
  const errors: SourceError[] = [];
  let cursor = 0;

  async function worker() {
    while (cursor < activeSources.length) {
      const source = activeSources[cursor++]!;
      try {
        const items = await fetchSource(source, opts.limit);
        allItems.push(...items);
      } catch (err) {
        errors.push({
          sourceId: source.id,
          url: source.url,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, activeSources.length) }, () => worker()));

  const seenUrls = new Set<string>();
  const filtered = allItems
    .filter((item) => item.publishedAt >= opts.fromDate && item.publishedAt <= opts.toDate)
    .filter((item) => (!opts.zkOnly ? true : matchesZkKeywords(item)))
    .filter((item) => {
      if (seenUrls.has(item.url)) return false;
      seenUrls.add(item.url);
      return true;
    })
    .sort((a, b) => b.publishedIso.localeCompare(a.publishedIso));

  if (opts.json) {
    console.log(
      JSON.stringify(
        {
          range: { from: opts.fromDate, to: opts.toDate },
          sourcesQueried: activeSources.length,
          total: filtered.length,
          errors,
          items: filtered
        },
        null,
        2
      )
    );
    return;
  }

  console.log(`ZK/Crypto News (${opts.fromDate} ~ ${opts.toDate}) | sources: ${activeSources.length} | matched: ${filtered.length}\n`);
  if (filtered.length === 0) {
    console.log("No items found in this date range.");
  } else {
    let currentDate = "";
    for (const item of filtered) {
      if (item.publishedAt !== currentDate) {
        currentDate = item.publishedAt;
        console.log(`## ${currentDate}`);
      }
      console.log(`- [${item.category}/${item.sourceId}] ${item.title}`);
      console.log(`  ${item.url}`);
    }
  }

  if (errors.length > 0) {
    console.log(`\nSkipped/Failed sources (${errors.length}):`);
    for (const e of errors) {
      console.log(`- ${e.sourceId}: ${e.error}`);
    }
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
