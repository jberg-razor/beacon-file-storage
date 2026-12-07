// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { describe, expect, it } from 'vitest';

import { ChatModelClient, ModelUnavailableError, sseData } from './ChatModelClient.js';

function streamOf(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller): void {
      chunks.forEach((c) => controller.enqueue(encoder.encode(c)));
      controller.close();
    },
  });
}

async function collect<T>(iter: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const v of iter) {
    out.push(v);
  }
  return out;
}

function delta(text: string): string {
  return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
}

describe('sseData', () => {
  it('joins data lines split across chunks', async () => {
    const lines = await collect(sseData(streamOf(['data: {"a"', ':1}\r\n\ndata: [DONE]\n'])));
    expect(lines).toEqual(['{"a":1}', '[DONE]']);
  });
});

describe('ChatModelClient', () => {
  const ok =
    (body: string[]): typeof fetch =>
    async () =>
      new Response(streamOf(body), { status: 200 });

  it('yields answer text and stops at [DONE]', async () => {
    const client = new ChatModelClient(
      'http://model/v1',
      'm',
      undefined,
      ok([
        delta('The dock '),
        ': keep-alive\n\n',
        delta('leaks [1].'),
        'data: [DONE]\n\n',
        delta('ignored'),
      ]),
    );
    const text = await collect(client.stream([], new AbortController().signal));
    expect(text.join('')).toBe('The dock leaks [1].');
  });

  it.each([
    [429, 'busy'],
    [503, 'busy'],
    [404, 'isn’t available'],
  ])('words an HTTP %d for the user', async (status, wording) => {
    const client = new ChatModelClient(
      'http://model/v1',
      'm',
      'secret-key',
      async () => new Response('provider detail', { status }),
    );
    const run = collect(client.stream([], new AbortController().signal));
    await expect(run).rejects.toThrow(ModelUnavailableError);
    await expect(run).rejects.toThrow(wording);
    await expect(run).rejects.not.toThrow('secret-key');
  });

  it('words a network failure for the user', async () => {
    const client = new ChatModelClient('http://model/v1', 'm', undefined, async () => {
      throw new TypeError('fetch failed: ECONNREFUSED 127.0.0.1:11434');
    });
    await expect(collect(client.stream([], new AbortController().signal))).rejects.toThrow(
      'can’t reach its model',
    );
  });

  it('sends the bearer key only when one is configured', async () => {
    const seen: (string | null)[] = [];
    const capture = (key: string | undefined): ChatModelClient =>
      new ChatModelClient('http://model/v1', 'm', key, async (_url, init) => {
        seen.push(new Headers(init?.headers).get('authorization'));
        return new Response(streamOf(['data: [DONE]\n\n']), { status: 200 });
      });
    await collect(capture(undefined).stream([], new AbortController().signal));
    await collect(capture('k').stream([], new AbortController().signal));
    expect(seen).toEqual([null, 'Bearer k']);
  });
});
