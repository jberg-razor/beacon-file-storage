// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { getLogger } from '../logger.js';

const logger = getLogger(import.meta.url);

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** A failure worded for the user: no provider names, keys or stack detail. */
export class ModelUnavailableError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ModelUnavailableError';
  }
}

/** Streams completions from an OpenAI-compatible `/chat/completions` endpoint, such as Ollama's. */
export class ChatModelClient {
  public constructor(
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly apiKey: string | undefined,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  public async *stream(messages: ChatMessage[], signal: AbortSignal): AsyncGenerator<string> {
    let res: Response;
    try {
      res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({ model: this.model, messages, stream: true }),
        signal,
      });
    } catch (err) {
      if (signal.aborted) {
        return;
      }
      logger.warn({ err }, 'model endpoint unreachable');
      throw new ModelUnavailableError('Beacon can’t reach its model right now. Try again shortly.');
    }
    if (!res.ok || !res.body) {
      logger.warn({ status: res.status }, 'model endpoint refused the request');
      throw new ModelUnavailableError(
        res.status === 429 || res.status === 503
          ? 'Beacon is busy right now. Try again in a moment.'
          : 'Beacon’s model isn’t available. Ask an administrator to check its configuration.',
      );
    }
    for await (const data of sseData(res.body)) {
      if (data === '[DONE]') {
        return;
      }
      const text = deltaText(data);
      if (text) {
        yield text;
      }
    }
  }
}

/** The `data:` payloads of a server-sent event stream. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    buffer += decoder.decode(chunk, { stream: true });
    let newline: number;
    while ((newline = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, newline).replace(/\r$/, '');
      buffer = buffer.slice(newline + 1);
      if (line.startsWith('data:')) {
        yield line.slice(5).trim();
      }
    }
  }
  if (buffer.startsWith('data:')) {
    yield buffer.slice(5).trim();
  }
}

function deltaText(data: string): string {
  try {
    const parsed = JSON.parse(data) as { choices?: { delta?: { content?: unknown } }[] };
    const content = parsed.choices?.[0]?.delta?.content;
    return typeof content === 'string' ? content : '';
  } catch {
    return '';
  }
}
