// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

/** The markers the server wraps around each search hit. */
export const HIT_START = '⟦';
export const HIT_END = '⟧';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);
}

/**
 * HTML for a search snippet: every hit becomes <mark>, and everything else is escaped, so file
 * text can never inject markup. An unclosed hit is closed at the end; a stray end marker is dropped.
 */
export function snippetToHtml(snippet: string): string {
  let html = '';
  let open = false;
  let run = '';
  const flush = (): void => {
    html += escapeHtml(run);
    run = '';
  };
  for (const ch of snippet) {
    if (ch === HIT_START) {
      flush();
      if (!open) {
        html += '<mark>';
        open = true;
      }
    } else if (ch === HIT_END) {
      flush();
      if (open) {
        html += '</mark>';
        open = false;
      }
    } else {
      run += ch;
    }
  }
  flush();
  if (open) {
    html += '</mark>';
  }
  return html;
}

/** The snippet as plain text, markers removed. */
export function snippetText(snippet: string): string {
  return snippet.replaceAll(HIT_START, '').replaceAll(HIT_END, '');
}
