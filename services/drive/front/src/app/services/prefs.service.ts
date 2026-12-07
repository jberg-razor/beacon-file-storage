// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { effect, Injectable, signal } from '@angular/core';

export type ViewMode = 'details' | 'tiles';
export type RightPane = 'details' | 'ask' | null;
export type SortKey = 'name' | 'modified' | 'type' | 'size';

export interface SortOrder {
  key: SortKey;
  dir: 1 | -1;
}

const PREFIX = 'beacon-drive.';

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Private browsing can refuse storage; the preference then lasts for this visit only.
  }
}

/** Explorer preferences that persist across visits, like Explorer's per-user view settings. */
@Injectable({ providedIn: 'root' })
export class PrefsService {
  public readonly view = signal<ViewMode>(read('view', 'details'));
  public readonly rightPane = signal<RightPane>(read('rightPane', 'details'));
  public readonly sort = signal<SortOrder>(read('sort', { key: 'name', dir: 1 }));
  public readonly dark = signal<boolean>(read('dark', false));

  public constructor() {
    effect(() => write('view', this.view()));
    effect(() => write('rightPane', this.rightPane()));
    effect(() => write('sort', this.sort()));
    effect(() => {
      const dark = this.dark();
      write('dark', dark);
      document.documentElement.classList.toggle('app-dark', dark);
    });
  }

  /** Shows a pane, or hides it when it is already the one showing. */
  public togglePane(pane: Exclude<RightPane, null>): void {
    this.rightPane.update((current) => (current === pane ? null : pane));
  }

  public sortBy(key: SortKey): void {
    this.sort.update((s) => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : 1 }));
  }
}
