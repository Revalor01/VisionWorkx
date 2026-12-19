import { marked } from "marked";

export interface TocItem { id: string; title: string }

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** Markdown (our own, trusted text) to HTML with an id on every h2, plus a table of contents. */
export function renderLegal(markdown: string): { html: string; toc: TocItem[] } {
  const toc: TocItem[] = [];
  let html = marked.parse(markdown, { async: false, gfm: true }) as string;
  html = html.replace(/<h2>(.*?)<\/h2>/g, (_m, inner: string) => {
    const title = inner.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"');
    const id = slug(title);
    toc.push({ id, title });
    return `<h2 id="${id}">${inner}</h2>`;
  });
  return { html, toc };
}
