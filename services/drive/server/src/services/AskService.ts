// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { PassThrough } from 'node:stream';

import type { User } from '../auth/User.js';
import type { DriveItem } from '../domain/DriveItem.js';
import { BadRequestError, NotFoundError, ServiceUnavailableError } from '../errors/errors.js';
import { getLogger } from '../logger.js';
import type { DriveItemRepository } from '../repositories/DriveItemRepository.js';
import { HIT_END, HIT_START } from '../repositories/DriveItemRepository.js';
import type { AuditService } from './AuditService.js';
import type { ChatMessage, ChatModelClient } from './ChatModelClient.js';
import { ModelUnavailableError } from './ChatModelClient.js';

const logger = getLogger(import.meta.url);

const MAX_SOURCES = 6;
const LEAD_CHARS = 1500;
const MAX_HISTORY = 6;

export interface AskTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AskRequest {
  question: string;
  folderId: string | null;
  itemIds: string[];
  history: AskTurn[];
}

/** One numbered source an answer may cite as `[n]`. */
export interface AskSource {
  n: number;
  itemId: string;
  name: string;
  extension: string;
  /** The passage sent to the model; hits wrapped in ⟦ and ⟧ for highlighting. */
  excerpt: string;
}

const SYSTEM_PROMPT = [
  'You are Beacon, the assistant inside Beacon Drive, a file drive.',
  'Answer only from the numbered sources the user provides. Cite each fact with its source number',
  'in square brackets, like [1] or [2][3]. If the sources do not contain the answer, say so plainly',
  'and suggest what file might help. Be concise: short paragraphs or a short list. Never invent',
  'file names, dates or numbers.',
].join(' ');

/** Answers questions from the text of the caller's own files, with numbered citations. */
export class AskService {
  public constructor(
    private readonly items: DriveItemRepository,
    private readonly model: ChatModelClient,
    private readonly audit: AuditService,
    private readonly enabled: boolean,
  ) {}

  /**
   * Validates the scope and finds the sources, then returns a server-sent event stream:
   * `sources`, then `delta` events with answer text, then `done` or `error`.
   */
  public async ask(user: User, req: AskRequest): Promise<PassThrough> {
    if (!this.enabled) {
      throw new ServiceUnavailableError('Ask Beacon is turned off on this drive');
    }
    const question = req.question.trim();
    if (question.length === 0) {
      throw new BadRequestError('Type a question');
    }
    const scopeName = await this.assertScope(user, req);
    const sources = await this.findSources(user, question, req);
    await this.audit.record('ask', { id: req.folderId, name: scopeName }, user);

    const out = new PassThrough();
    const abort = new AbortController();
    out.on('close', () => abort.abort());
    send(out, 'sources', sources);
    void this.streamAnswer(out, abort.signal, question, sources, req.history);
    return out;
  }

  private async streamAnswer(
    out: PassThrough,
    signal: AbortSignal,
    question: string,
    sources: AskSource[],
    history: AskTurn[],
  ): Promise<void> {
    try {
      for await (const text of this.model.stream(
        buildMessages(question, sources, history),
        signal,
      )) {
        send(out, 'delta', { text });
      }
      send(out, 'done', {});
    } catch (err) {
      if (!(err instanceof ModelUnavailableError)) {
        logger.error({ err }, 'ask failed');
      }
      const message =
        err instanceof ModelUnavailableError ? err.message : 'Beacon couldn’t finish that answer.';
      send(out, 'error', { message });
    } finally {
      out.end();
    }
  }

  private async assertScope(user: User, req: AskRequest): Promise<string> {
    if (req.itemIds.length > 0) {
      const found = await this.items.findByIds(user.id, req.itemIds);
      if (found.length !== new Set(req.itemIds).size) {
        throw new NotFoundError();
      }
    }
    if (req.folderId === null) {
      return 'My Drive';
    }
    const folder = await this.items.findById(user.id, req.folderId);
    if (folder?.kind !== 'folder') {
      throw new NotFoundError();
    }
    return folder.name;
  }

  private async findSources(user: User, question: string, req: AskRequest): Promise<AskSource[]> {
    const scope =
      req.itemIds.length > 0 ? { itemIds: req.itemIds } : { folderId: req.folderId ?? undefined };
    const hits = await this.items.search(user.id, {
      query: question,
      match: 'any',
      ...scope,
      limit: MAX_SOURCES,
      snippetWords: 60,
    });
    const picked: { item: DriveItem; excerpt: string }[] = hits
      .filter((h) => h.snippet.length > 0)
      .map((h) => ({ item: h.item, excerpt: h.snippet }));

    // Files the user picked are always in context, even when no word of the question matched.
    const pickedIds = new Set(picked.map((p) => p.item.id));
    const missingSelected = req.itemIds.filter((id) => !pickedIds.has(id));
    const fillScope =
      picked.length === 0
        ? scope
        : missingSelected.length > 0
          ? { itemIds: missingSelected }
          : null;
    if (fillScope) {
      const leads = await this.items.leadingText(user.id, fillScope, MAX_SOURCES, LEAD_CHARS);
      for (const lead of leads) {
        if (picked.length < MAX_SOURCES && !pickedIds.has(lead.item.id)) {
          picked.push({ item: lead.item, excerpt: lead.text });
        }
      }
    }
    return picked.map((p, i) => ({
      n: i + 1,
      itemId: p.item.id,
      name: p.item.name,
      extension: p.item.extension,
      excerpt: p.excerpt,
    }));
  }
}

export function buildMessages(
  question: string,
  sources: AskSource[],
  history: AskTurn[],
): ChatMessage[] {
  const sourceText =
    sources.length === 0
      ? 'No files in scope have searchable text.'
      : sources
          .map(
            (s) =>
              `[${s.n}] ${s.name}\n${s.excerpt.replaceAll(HIT_START, '').replaceAll(HIT_END, '')}`,
          )
          .join('\n\n');
  return [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.slice(-MAX_HISTORY).map((t) => ({ role: t.role, content: t.content })),
    { role: 'user', content: `Sources:\n\n${sourceText}\n\nQuestion: ${question}` },
  ];
}

function send(out: PassThrough, event: string, data: unknown): void {
  if (!out.writableEnded) {
    out.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}
