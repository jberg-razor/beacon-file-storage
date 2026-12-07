// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { Injectable, signal } from '@angular/core';

import type { AskBeaconRequest, AskTurnDto } from '../api';
import { messageFor } from '../helpers/errors';
import { SseParser } from '../helpers/sse';
import { API_BASE } from './drive-api.service';

export interface AskSource {
  n: number;
  itemId: string;
  name: string;
  extension: string;
  excerpt: string;
}

export interface AskMessage {
  role: 'user' | 'assistant';
  text: string;
  sources: AskSource[];
  status: 'streaming' | 'done' | 'error';
  error: string | null;
}

/** What a question is about: a folder and everything in it, or a set of picked items. */
export interface AskScope {
  key: string;
  label: string;
  folderId: string | null;
  itemIds: string[];
}

/**
 * Ask Beacon conversations, one per scope and kept while the user browses, as Explorer keeps a
 * folder's view state. The answer streams over SSE; fetch is used because EventSource cannot POST.
 */
@Injectable({ providedIn: 'root' })
export class AskService {
  private readonly aborts = new Map<string, AbortController>();

  public readonly conversations = signal<Record<string, AskMessage[]>>({});

  public isStreaming(scopeKey: string): boolean {
    return (this.conversations()[scopeKey] ?? []).some((m) => m.status === 'streaming');
  }

  public clear(scopeKey: string): void {
    this.aborts.get(scopeKey)?.abort();
    this.conversations.update((all) => {
      const next = { ...all };
      delete next[scopeKey];
      return next;
    });
  }

  public stop(scopeKey: string): void {
    this.aborts.get(scopeKey)?.abort();
  }

  public async ask(scope: AskScope, question: string): Promise<void> {
    const earlier = this.conversations()[scope.key] ?? [];
    const history: AskTurnDto[] = earlier
      .filter((m) => m.status === 'done' && m.text.trim().length > 0)
      .map((m) => ({ role: m.role, content: m.text }));
    this.append(scope.key, {
      role: 'user',
      text: question,
      sources: [],
      status: 'done',
      error: null,
    });
    this.append(scope.key, {
      role: 'assistant',
      text: '',
      sources: [],
      status: 'streaming',
      error: null,
    });

    const abort = new AbortController();
    this.aborts.get(scope.key)?.abort();
    this.aborts.set(scope.key, abort);
    const body: AskBeaconRequest = {
      question,
      folderId: scope.itemIds.length > 0 ? null : scope.folderId,
      itemIds: scope.itemIds.length > 0 ? scope.itemIds : undefined,
      history,
    };
    try {
      const response = await fetch(`${API_BASE}/drive/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        credentials: 'include',
        body: JSON.stringify(body),
        signal: abort.signal,
      });
      if (!response.ok || !response.body) {
        const json: unknown = await response.json().catch(() => ({}));
        const failure = {
          status: response.status,
          body: typeof json === 'object' && json ? json : {},
        };
        this.updateLast(scope.key, {
          status: 'error',
          error: messageFor(failure, 'Beacon couldn’t answer that.'),
        });
        return;
      }
      await this.readStream(scope.key, response.body);
    } catch (err) {
      const aborted = err instanceof DOMException && err.name === 'AbortError';
      this.updateLast(scope.key, {
        status: aborted ? 'done' : 'error',
        error: aborted
          ? null
          : 'Beacon Drive can’t reach the server. Check your connection and try again.',
      });
    } finally {
      if (this.aborts.get(scope.key) === abort) {
        this.aborts.delete(scope.key);
      }
    }
  }

  private async readStream(scopeKey: string, body: ReadableStream<Uint8Array>): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const parser = new SseParser();
    let finished = false;
    const handle = (event: string, data: string): void => {
      const payload = parse(data);
      if (event === 'sources' && Array.isArray(payload)) {
        this.updateLast(scopeKey, { sources: payload as AskSource[] });
      } else if (event === 'delta' && isRecord(payload) && typeof payload['text'] === 'string') {
        const text = payload['text'];
        this.updateLast(scopeKey, (m) => ({ text: m.text + text }));
      } else if (event === 'done') {
        finished = true;
        this.updateLast(scopeKey, { status: 'done' });
      } else if (event === 'error') {
        finished = true;
        const message =
          isRecord(payload) && typeof payload['message'] === 'string'
            ? payload['message']
            : 'Beacon couldn’t finish that answer.';
        this.updateLast(scopeKey, { status: 'error', error: message });
      }
    };
    for (;;) {
      const { done, value } = await reader.read();
      const events = done ? parser.end() : parser.feed(decoder.decode(value, { stream: true }));
      for (const e of events) {
        handle(e.event, e.data);
      }
      if (done) {
        break;
      }
    }
    if (!finished) {
      this.updateLast(scopeKey, { status: 'done' });
    }
  }

  private append(scopeKey: string, message: AskMessage): void {
    this.conversations.update((all) => ({
      ...all,
      [scopeKey]: [...(all[scopeKey] ?? []), message],
    }));
  }

  private updateLast(
    scopeKey: string,
    changes: Partial<AskMessage> | ((m: AskMessage) => Partial<AskMessage>),
  ): void {
    this.conversations.update((all) => {
      const list = all[scopeKey];
      if (!list || list.length === 0) {
        return all;
      }
      const last = list[list.length - 1];
      const patch = typeof changes === 'function' ? changes(last) : changes;
      return { ...all, [scopeKey]: [...list.slice(0, -1), { ...last, ...patch }] };
    });
  }
}

function parse(data: string): unknown {
  try {
    return JSON.parse(data);
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
