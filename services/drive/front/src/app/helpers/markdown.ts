// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import DOMPurify from 'dompurify';
import { marked } from 'marked';

import { escapeHtml } from './snippet';

/** Markdown to HTML that is safe to put in the page: scripts, handlers and frames are removed. */
export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false, gfm: true, breaks: false });
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true } });
}

/** A source an answer may cite as [n]. */
export interface CitedSource {
  n: number;
  itemId: string;
  name: string;
}

// Invisible separators survive Markdown untouched, so a citation can be found again after it.
const MARK = '⁣';
const CITATION = /\[(\d{1,2})\]/g;
const PLACEHOLDER = new RegExp(`${MARK}cite:(\\d+)${MARK}`, 'g');

/**
 * Beacon's answer as safe HTML, each [n] that names a known source turned into a citation chip
 * linking to the file. Unknown numbers stay as text, so a model's slip never links anywhere.
 */
export function renderAnswer(markdown: string, sources: readonly CitedSource[]): string {
  const byNumber = new Map(sources.map((s) => [s.n, s]));
  const marked = markdown.replace(CITATION, (whole, n: string) =>
    byNumber.has(Number(n)) ? `${MARK}cite:${n}${MARK}` : whole,
  );
  const html = renderMarkdown(marked);
  return html.replace(PLACEHOLDER, (_whole, n: string) => {
    const source = byNumber.get(Number(n));
    if (!source) {
      return `[${n}]`;
    }
    const id = encodeURIComponent(source.itemId);
    return `<a class="cn" href="/file/${id}" title="${escapeHtml(source.name)}">${source.n}</a>`;
  });
}

/** The source numbers an answer cites, in the order they first appear. */
export function citedNumbers(markdown: string): number[] {
  const seen: number[] = [];
  for (const match of markdown.matchAll(CITATION)) {
    const n = Number(match[1]);
    if (!seen.includes(n)) {
      seen.push(n);
    }
  }
  return seen;
}
