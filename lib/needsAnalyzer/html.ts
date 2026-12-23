// A small HTML reader for the website check. A site's markup is untrusted and can
// be 2 MB a page, so everything here makes one forward pass: no pattern that
// rescans the rest of the document when something is left unclosed.

export interface Tag {
  name: string;
  closing: boolean;
  /** The tag as written, "<" to ">". */
  raw: string;
  start: number;
  end: number;
}

export interface Parsed {
  html: string;
  tags: Tag[];
  /** Contents of <script>, <style>, <noscript>, <template> and <svg>. */
  blocks: { name: string; open: Tag; body: string }[];
  /** Spans that aren't visible text: comments, blocks and the tags themselves. */
  hidden: [number, number][];
}

const RAW = new Set(["script", "style", "noscript", "template", "svg"]);

// Far more than a real page has; past it the rest is ignored, to bound memory.
const MAX_TAGS = 50_000;

// The closing ">" of the tag opening at `at`, or -(where to resume) when it isn't a
// tag after all. Stops at the next "<" that could open a tag, so no character is
// looked at twice. Any other "<" (as in "under <$50") is ordinary text.
function tagEnd(html: string, at: number): number {
  let quote = "";
  for (let i = at + 1; i < html.length; i++) {
    const c = html[i];
    if (c === "<" && /[a-z!/]/i.test(html[i + 1] ?? "")) return -i;
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") {
      if (html[i - 1] === "=" || html[i - 1] === " ") quote = c;
    } else if (c === ">") return i;
  }
  return -html.length;
}

function read(html: string): Parsed {
  const out: Parsed = { html, tags: [], blocks: [], hidden: [] };
  let at = html.indexOf("<");
  while (at >= 0 && at < html.length) {
    if (out.tags.length >= MAX_TAGS) {
      out.hidden.push([at, html.length]);
      break;
    }
    if (html.startsWith("<!--", at)) {
      const close = html.indexOf("-->", at + 4);
      const end = close < 0 ? html.length : close + 3;
      out.hidden.push([at, end]);
      at = html.indexOf("<", end);
      continue;
    }
    const head = /^<(\/?)([a-z][a-z0-9-]{0,40}|!)/i.exec(html.slice(at, at + 44));
    if (!head) {
      at = html.indexOf("<", at + 1);
      continue;
    }
    const close = tagEnd(html, at);
    if (close < 0) {
      at = html.indexOf("<", -close);
      continue;
    }
    const tag: Tag = { name: head[2].toLowerCase(), closing: head[1] === "/", raw: html.slice(at, close + 1), start: at, end: close + 1 };
    out.tags.push(tag);
    let next = tag.end;
    if (!tag.closing && RAW.has(tag.name) && !tag.raw.endsWith("/>")) {
      // A search from here, not a lowercased copy: lowercasing can change positions.
      const closer = new RegExp(`</${tag.name}`, "gi");
      closer.lastIndex = tag.end;
      const found = closer.exec(html)?.index ?? -1;
      const stop = found < 0 ? html.length : found;
      out.blocks.push({ name: tag.name, open: tag, body: html.slice(tag.end, stop) });
      const after = found < 0 ? -1 : html.indexOf(">", found);
      next = after < 0 ? html.length : after + 1;
      out.hidden.push([tag.start, next]);
    } else out.hidden.push([tag.start, tag.end]);
    at = html.indexOf("<", next);
  }
  return out;
}

const cache = new Map<string, Parsed>();

/** Frees the parsed pages once a check is done. */
export const clearHtmlCache = () => cache.clear();

export function parseHtml(html: string): Parsed {
  let p = cache.get(html);
  if (!p) {
    if (cache.size >= 30) cache.clear();
    cache.set(html, (p = read(html)));
  }
  return p;
}

/** Visible text between two positions (the whole document by default), entities left as written. */
export function visibleBetween(p: Parsed, from = 0, to = p.html.length): string {
  // First hidden span that could overlap, found by halving: callers ask often.
  let lo = 0;
  let hi = p.hidden.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.hidden[mid][1] <= from) lo = mid + 1;
    else hi = mid;
  }
  let out = "";
  let at = from;
  for (let i = lo; i < p.hidden.length && p.hidden[i][0] < to; i++) {
    if (p.hidden[i][0] > at) out += `${p.html.slice(at, p.hidden[i][0])} `;
    at = Math.max(at, p.hidden[i][1]);
  }
  if (at < to) out += p.html.slice(at, to);
  return out;
}

export interface Element {
  name: string;
  open: Tag;
  /** Where the closing tag starts and ends. */
  close: number;
  end: number;
}

/** Elements with these names that are actually closed, in document order. Outside script and style only. */
export function elements(p: Parsed, names: string[]): Element[] {
  const want = new Set(names);
  const open = new Map<string, Tag>();
  const out: Element[] = [];
  for (const t of p.tags) {
    if (!want.has(t.name)) continue;
    if (!t.closing) open.set(t.name, t);
    else {
      const o = open.get(t.name);
      if (o) out.push({ name: t.name, open: o, close: t.start, end: t.end });
      open.delete(t.name);
    }
  }
  return out.sort((a, b) => a.open.start - b.open.start);
}

/** Addresses in links, iframes, scripts and widget attributes, including ones written inside inline scripts. */
export function linkedUrls(html: string): string[] {
  const p = parseHtml(html);
  const out: string[] = [];
  for (const t of p.tags) {
    if (t.closing) continue;
    for (const m of t.raw.matchAll(/\s(?:href|src|data-url|data-cal-link|data-src)\s?=\s?(?:"([^"]*)"|'([^']*)')/gi)) out.push((m[1] ?? m[2]).trim());
  }
  for (const b of p.blocks) {
    if (b.name !== "script") continue;
    for (const m of b.body.replace(/\\\//g, "/").matchAll(/["'`](https?:\/\/[^"'`\s]+)/gi)) out.push(m[1]);
  }
  return out;
}
