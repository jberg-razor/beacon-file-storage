// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { snippetText, snippetToHtml } from './snippet';

describe('snippetToHtml', () => {
  it('marks each hit', () => {
    expect(snippetToHtml('the ⟦dock⟧ ⟦leveler⟧ leaks')).toBe(
      'the <mark>dock</mark> <mark>leveler</mark> leaks',
    );
  });

  it('escapes everything outside the markers', () => {
    expect(snippetToHtml('<img src=x onerror=alert(1)> & ⟦"hit"⟧')).toBe(
      '&lt;img src=x onerror=alert(1)&gt; &amp; <mark>&quot;hit&quot;</mark>',
    );
  });

  it('escapes markup inside a hit', () => {
    expect(snippetToHtml('⟦<b>⟧')).toBe('<mark>&lt;b&gt;</mark>');
  });

  it('closes an unclosed hit and drops a stray end marker', () => {
    expect(snippetToHtml('a ⟦open')).toBe('a <mark>open</mark>');
    expect(snippetToHtml('stray⟧ end')).toBe('stray end');
    expect(snippetToHtml('⟦⟦nested⟧')).toBe('<mark>nested</mark>');
  });

  it('strips markers for plain text', () => {
    expect(snippetText('a ⟦b⟧ c')).toBe('a b c');
  });
});
