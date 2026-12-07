// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { citedNumbers, renderAnswer, renderMarkdown } from './markdown';

describe('renderMarkdown', () => {
  it('renders Markdown and removes scripts and handlers', () => {
    const html = renderMarkdown(
      '# Title\n\n<img src=x onerror="alert(1)"><script>alert(2)</script>',
    );
    expect(html).toContain('<h1>Title</h1>');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('<script');
  });
});

describe('renderAnswer', () => {
  const sources = [
    { n: 1, itemId: 'a1', name: 'Site Survey.pdf' },
    { n: 2, itemId: 'b2', name: 'Notes <draft>.md' },
  ];

  it('turns known citations into chips that link to the file', () => {
    const html = renderAnswer('The dock needs repair **soon** [1][2].', sources);
    expect(html).toContain('<strong>soon</strong>');
    expect(html).toContain('<a class="cn" href="/file/a1" title="Site Survey.pdf">1</a>');
    expect(html).toContain('title="Notes &lt;draft&gt;.md">2</a>');
  });

  it('leaves unknown citation numbers as text', () => {
    expect(renderAnswer('See [7].', sources)).toContain('See [7].');
  });

  it('lists cited numbers once, in order', () => {
    expect(citedNumbers('a [2] b [1] c [2]')).toEqual([2, 1]);
  });
});
