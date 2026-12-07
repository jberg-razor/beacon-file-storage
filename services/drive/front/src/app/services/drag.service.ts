// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { inject, Injectable, signal } from '@angular/core';

import type { DriveItemDto } from '../api';
import { ItemActionsService } from './item-actions.service';
import { UploadService } from './upload.service';

/** Marks a drag that carries drive items, as opposed to files from the desktop. */
export const ITEM_DRAG_TYPE = 'application/x-beacon-drive-items';

/**
 * Drag and drop between the file list, the folder tree and the breadcrumbs. The dragged items
 * live here because a drag's dataTransfer can only be read on drop, never while hovering.
 */
@Injectable({ providedIn: 'root' })
export class DragService {
  private readonly actions = inject(ItemActionsService);
  private readonly uploads = inject(UploadService);

  public readonly dragging = signal<DriveItemDto[] | null>(null);

  public start(event: DragEvent, items: DriveItemDto[]): void {
    this.dragging.set(items);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData(ITEM_DRAG_TYPE, items.map((i) => i.id).join(','));
      event.dataTransfer.setData('text/plain', items.map((i) => i.name).join('\n'));
    }
  }

  public end(): void {
    this.dragging.set(null);
  }

  /** Whether a hover over this folder should show it as a drop target. */
  public accepts(event: DragEvent, folderId: string | null): boolean {
    const types = event.dataTransfer?.types ?? [];
    if (types.includes('Files')) {
      return true;
    }
    const items = this.dragging();
    if (!types.includes(ITEM_DRAG_TYPE) || !items) {
      return false;
    }
    return items.every((i) => i.id !== folderId) && items.some((i) => i.parentId !== folderId);
  }

  /** Moves dragged items, or uploads desktop files, into the folder. */
  public drop(event: DragEvent, folderId: string | null, folderName: string): void {
    event.preventDefault();
    const files = event.dataTransfer?.files;
    const items = this.dragging();
    const movable = items !== null && this.accepts(event, folderId);
    this.dragging.set(null);
    if (files && files.length > 0) {
      this.uploads.upload(Array.from(files), folderId, folderName);
    } else if (items && movable) {
      void this.actions.move(items, folderId, folderName);
    }
  }
}
