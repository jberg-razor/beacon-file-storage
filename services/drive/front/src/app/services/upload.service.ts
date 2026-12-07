// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { computed, inject, Injectable, signal } from '@angular/core';

import { extensionOf, formatSize } from '../helpers/format';
import { API_BASE } from './drive-api.service';
import { DriveStore } from './drive-store.service';
import { SessionService } from './session.service';

export type UploadPhase =
  'queued' | 'uploading' | 'conflict' | 'done' | 'failed' | 'skipped' | 'cancelled';
export type ConflictChoice = 'replace' | 'keepBoth' | 'skip';

export interface UploadEntry {
  id: number;
  batchId: number;
  file: File;
  name: string;
  extension: string;
  parentId: string | null;
  folderName: string;
  phase: UploadPhase;
  loaded: number;
  total: number;
  /** Why it failed, or how a conflict was settled. */
  message: string;
  /** Set once a choice is made, and sent with the retried upload. */
  conflict: 'fail' | 'replace' | 'keepBoth';
  existingItemId: string | null;
  resultId: string | null;
}

interface Batch {
  /** "Do this for all": the choice to apply to the batch's later conflicts. */
  choiceForAll: ConflictChoice | null;
}

const PARALLEL = 3;
const FINISHED: UploadPhase[] = ['done', 'failed', 'skipped', 'cancelled'];

/**
 * Uploads files with XHR, which, unlike fetch, reports upload progress. Runs a few at a time,
 * and parks name clashes for the Replace-or-Skip dialog without stopping the rest of the batch.
 */
@Injectable({ providedIn: 'root' })
export class UploadService {
  private readonly store = inject(DriveStore);
  private readonly session = inject(SessionService);
  private readonly requests = new Map<number, XMLHttpRequest>();
  private readonly batches = new Map<number, Batch>();
  private nextId = 1;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;

  public readonly entries = signal<UploadEntry[]>([]);
  public readonly trayOpen = signal(false);
  public readonly trayCollapsed = signal(false);

  /** The clash to ask about now; the dialog works through them one at a time. */
  public readonly pendingConflict = computed(
    () => this.entries().find((e) => e.phase === 'conflict') ?? null,
  );
  public readonly conflictCount = computed(
    () => this.entries().filter((e) => e.phase === 'conflict').length,
  );
  public readonly active = computed(() =>
    this.entries().filter((e) => e.phase === 'queued' || e.phase === 'uploading'),
  );
  public readonly bytesLeft = computed(() =>
    this.active().reduce((sum, e) => sum + Math.max(0, e.total - e.loaded), 0),
  );

  public upload(files: readonly File[], parentId: string | null, folderName: string): void {
    if (files.length === 0) {
      return;
    }
    const batchId = this.nextId++;
    this.batches.set(batchId, { choiceForAll: null });
    const settings = this.session.settings();
    const added = files.map((file): UploadEntry => {
      const extension = extensionOf(file.name);
      const entry: UploadEntry = {
        id: this.nextId++,
        batchId,
        file,
        name: file.name,
        extension,
        parentId,
        folderName,
        phase: 'queued',
        loaded: 0,
        total: file.size,
        message: '',
        conflict: 'fail',
        existingItemId: null,
        resultId: null,
      };
      if (extension && settings.blockedExtensions.includes(extension)) {
        return {
          ...entry,
          phase: 'failed',
          message: `Blocked by your administrator: .${extension} files can’t be uploaded`,
        };
      }
      if (settings.maxUploadBytes > 0 && file.size > settings.maxUploadBytes) {
        return {
          ...entry,
          phase: 'failed',
          message: `Larger than the ${formatSize(settings.maxUploadBytes)} this drive allows`,
        };
      }
      return entry;
    });
    this.entries.update((list) => [...list, ...added]);
    this.trayOpen.set(true);
    this.trayCollapsed.set(false);
    this.pump();
  }

  public resolveConflict(entryId: number, choice: ConflictChoice, forAll: boolean): void {
    const entry = this.entries().find((e) => e.id === entryId);
    if (!entry) {
      return;
    }
    if (forAll) {
      const batch = this.batches.get(entry.batchId);
      if (batch) {
        batch.choiceForAll = choice;
      }
      for (const other of this.entries()) {
        if (other.batchId === entry.batchId && other.phase === 'conflict') {
          this.applyChoice(other.id, choice);
        }
      }
    } else {
      this.applyChoice(entryId, choice);
    }
    this.pump();
  }

  public retry(entryId: number): void {
    this.patch(entryId, { phase: 'queued', loaded: 0, message: '' });
    this.pump();
  }

  public cancel(entryId: number): void {
    const xhr = this.requests.get(entryId);
    if (xhr) {
      xhr.abort();
    } else {
      this.patch(entryId, { phase: 'cancelled', message: 'Cancelled' });
    }
  }

  public cancelAll(): void {
    for (const entry of this.entries()) {
      if (!FINISHED.includes(entry.phase)) {
        this.cancel(entry.id);
      }
    }
  }

  /** Closes the tray and forgets finished uploads; ones still running keep going. */
  public closeTray(): void {
    this.entries.update((list) => list.filter((e) => !FINISHED.includes(e.phase)));
    this.trayOpen.set(this.entries().length > 0);
  }

  private applyChoice(entryId: number, choice: ConflictChoice): void {
    if (choice === 'skip') {
      this.patch(entryId, {
        phase: 'skipped',
        message: 'Skipped: a file with this name is already there',
      });
    } else {
      this.patch(entryId, { phase: 'queued', conflict: choice, loaded: 0 });
    }
  }

  private pump(): void {
    let running = this.entries().filter((e) => e.phase === 'uploading').length;
    for (const entry of this.entries()) {
      if (running >= PARALLEL) {
        break;
      }
      if (entry.phase === 'queued') {
        running++;
        this.send(entry);
      }
    }
  }

  private send(entry: UploadEntry): void {
    const form = new FormData();
    if (entry.parentId) {
      form.append('parentId', entry.parentId);
    }
    form.append('conflict', entry.conflict);
    form.append('name', entry.name);
    form.append('file', entry.file, entry.name);

    const xhr = new XMLHttpRequest();
    this.requests.set(entry.id, xhr);
    this.patch(entry.id, { phase: 'uploading', loaded: 0 });
    xhr.open('POST', `${API_BASE}/drive/items/files`);
    xhr.withCredentials = true;
    xhr.responseType = 'text';
    xhr.upload.onprogress = (e): void => {
      if (e.lengthComputable) {
        // The request body is slightly larger than the file; scale so the bar ends at the file size.
        this.patch(entry.id, { loaded: Math.round((e.loaded / e.total) * entry.total) });
      }
    };
    xhr.onload = (): void => this.finish(entry.id, xhr);
    xhr.onerror = (): void =>
      this.end(entry.id, { phase: 'failed', message: 'Network connection lost' });
    xhr.onabort = (): void => this.end(entry.id, { phase: 'cancelled', message: 'Cancelled' });
    xhr.send(form);
  }

  private finish(entryId: number, xhr: XMLHttpRequest): void {
    const body = parseJson(xhr.responseText);
    if (xhr.status >= 200 && xhr.status < 300) {
      const entry = this.entries().find((e) => e.id === entryId);
      const id = typeof body['id'] === 'string' ? body['id'] : null;
      const replaced = entry?.conflict === 'replace';
      this.end(entryId, {
        phase: 'done',
        loaded: entry?.total ?? 0,
        resultId: id,
        message: replaced ? 'Replaced; the old file is kept as a version' : '',
      });
      this.scheduleRefresh();
      return;
    }
    const message = typeof body['message'] === 'string' ? body['message'] : '';
    if (xhr.status === 409 && body['code'] === 'name-taken') {
      const entry = this.entries().find((e) => e.id === entryId);
      const forAll = entry ? this.batches.get(entry.batchId)?.choiceForAll : null;
      const existingItemId =
        typeof body['existingItemId'] === 'string' ? body['existingItemId'] : null;
      this.end(entryId, { phase: 'conflict', existingItemId, message });
      if (forAll) {
        this.applyChoice(entryId, forAll);
        this.pump();
      }
      return;
    }
    const fallback =
      xhr.status === 413
        ? 'Larger than this drive allows'
        : xhr.status === 404
          ? 'The folder no longer exists'
          : 'The upload didn’t finish';
    this.end(entryId, { phase: 'failed', message: message || fallback });
  }

  private end(entryId: number, changes: Partial<UploadEntry>): void {
    this.requests.delete(entryId);
    this.patch(entryId, changes);
    this.pump();
  }

  private patch(entryId: number, changes: Partial<UploadEntry>): void {
    this.entries.update((list) => list.map((e) => (e.id === entryId ? { ...e, ...changes } : e)));
  }

  /** One refresh for a burst of finished uploads instead of one per file. */
  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) {
      return;
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      this.store.notifyChanged();
    }, 300);
  }
}

function parseJson(text: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}
