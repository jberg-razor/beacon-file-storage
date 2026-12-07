// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { computed, inject, Injectable, signal } from '@angular/core';

import type { FolderNodeDto } from '../api';
import { DriveApi } from './drive-api.service';
import { SessionService } from './session.service';

export interface FolderTreeNode {
  id: string;
  name: string;
  children: FolderTreeNode[];
}

/**
 * Drive-wide state every view reads: the folder tree, and a change counter that views watch to
 * reload after any write, wherever it was made (upload tray, dialogs, another view).
 */
@Injectable({ providedIn: 'root' })
export class DriveStore {
  private readonly api = inject(DriveApi);
  private readonly session = inject(SessionService);

  public readonly changes = signal(0);
  public readonly folders = signal<FolderNodeDto[]>([]);

  public readonly folderById = computed(() => new Map(this.folders().map((f) => [f.id, f])));

  public readonly tree = computed<FolderTreeNode[]>(() => {
    const byParent = new Map<string | null, FolderNodeDto[]>();
    for (const folder of this.folders()) {
      const siblings = byParent.get(folder.parentId) ?? [];
      siblings.push(folder);
      byParent.set(folder.parentId, siblings);
    }
    const build = (parentId: string | null): FolderTreeNode[] =>
      (byParent.get(parentId) ?? [])
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
        .map((f) => ({ id: f.id, name: f.name, children: build(f.id) }));
    return build(null);
  });

  /** Ids of a folder and its ancestors, nearest first. */
  public ancestorsOf(folderId: string | null): string[] {
    const byId = this.folderById();
    const out: string[] = [];
    let cur = folderId ? byId.get(folderId) : undefined;
    while (cur && !out.includes(cur.id)) {
      out.push(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return out;
  }

  public async loadFolders(): Promise<void> {
    this.folders.set(await this.api.views.listDriveFolderTree());
  }

  /** Call after any write: views reload, and the tree and storage meter refresh. */
  public notifyChanged(): void {
    this.changes.update((n) => n + 1);
    void this.loadFolders().catch(() => undefined);
    void this.session.load().catch(() => undefined);
  }
}
