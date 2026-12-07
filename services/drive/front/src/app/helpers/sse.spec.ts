// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { SseParser } from './sse';

describe('SseParser', () => {
  it('parses named events', () => {
    const parser = new SseParser();
    const events = parser.feed(
      'event: sources\ndata: [{"n":1}]\n\nevent: delta\ndata: {"text":"Hi"}\n\n',
    );
    expect(events).toEqual([
      { event: 'sources', data: '[{"n":1}]' },
      { event: 'delta', data: '{"text":"Hi"}' },
    ]);
  });

  it('keeps a partial event until the rest arrives', () => {
    const parser = new SseParser();
    expect(parser.feed('event: del')).toEqual([]);
    expect(parser.feed('ta\ndata: {"te')).toEqual([]);
    expect(parser.feed('xt":"a"}\n')).toEqual([]);
    expect(parser.feed('\n')).toEqual([{ event: 'delta', data: '{"text":"a"}' }]);
  });

  it('handles CRLF split across chunks, comments and multi-line data', () => {
    const parser = new SseParser();
    expect(parser.feed(': keep-alive\r\nevent: done\r')).toEqual([]);
    expect(parser.feed('\ndata: one\r\ndata: two\r\n\r\n')).toEqual([
      { event: 'done', data: 'one\ntwo' },
    ]);
  });

  it('defaults the event name and flushes at the end of the stream', () => {
    const parser = new SseParser();
    expect(parser.feed('data: last')).toEqual([]);
    expect(parser.end()).toEqual([{ event: 'message', data: 'last' }]);
  });

  it('ignores events without data', () => {
    const parser = new SseParser();
    expect(parser.feed('event: ping\n\n')).toEqual([]);
  });
});
