// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { describe, expect, it } from 'vitest';

import { buildMessages } from './AskService.js';

describe('buildMessages', () => {
  const source = {
    n: 1,
    itemId: 'a',
    name: 'Site Survey.pdf',
    extension: 'pdf',
    excerpt: 'The ⟦dock⟧ leveler leaks.',
  };

  it('numbers the sources and strips the highlight markers', () => {
    const messages = buildMessages('What about the dock?', [source], []);
    const last = messages.at(-1);
    expect(last?.role).toBe('user');
    expect(last?.content).toContain('[1] Site Survey.pdf\nThe dock leveler leaks.');
    expect(last?.content).toContain('Question: What about the dock?');
    expect(last?.content).not.toMatch(/[⟦⟧]/);
  });

  it('says so when nothing in scope is searchable', () => {
    expect(buildMessages('Anything?', [], []).at(-1)?.content).toContain('No files in scope');
  });

  it('keeps only the most recent turns of history', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: i % 2 === 0 ? ('user' as const) : ('assistant' as const),
      content: `turn ${i}`,
    }));
    const messages = buildMessages('Next?', [], history);
    expect(messages[0]?.role).toBe('system');
    expect(messages.slice(1, -1).map((m) => m.content)).toEqual([
      'turn 4',
      'turn 5',
      'turn 6',
      'turn 7',
      'turn 8',
      'turn 9',
    ]);
  });
});
