// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';

import type { DriveItemDto, MarkingDto } from '../api';
import { errorMessage } from '../helpers/errors';
import { plural, uniqueName } from '../helpers/format';
import { DriveApi } from './drive-api.service';
import { DriveStore } from './drive-store.service';
import { SessionService } from './session.service';

/** Data on a toast that offers one action, such as Undo. */
export interface ToastAction {
  label: string;
  run: () => void;
}

function quoted(name: string): string {
  return `“${name}”`;
}

function describe(items: readonly DriveItemDto[]): string {
  return items.length === 1 ? quoted(items[0].name) : plural(items.length, 'item');
}

/**
 * The writes every view offers (Explorer, preview, details pane), each reporting its outcome
 * in a toast and refreshing the drive, so all views behave the same way.
 */
@Injectable({ providedIn: 'root' })
export class ItemActionsService {
  private readonly api = inject(DriveApi);
  private readonly store = inject(DriveStore);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);
  private readonly messages = inject(MessageService);
  private readonly confirmation = inject(ConfirmationService);

  public info(summary: string, action?: ToastAction): void {
    this.messages.add({ severity: 'contrast', summary, life: action ? 6000 : 3500, data: action });
  }

  public error(summary: string): void {
    this.messages.add({ severity: 'error', summary, life: 6000 });
  }

  public async reportError(err: unknown, fallback: string): Promise<void> {
    this.error(await errorMessage(err, fallback));
  }

  public open(item: DriveItemDto): void {
    void this.router.navigate(item.kind === 'folder' ? ['/folder', item.id] : ['/file', item.id]);
  }

  public edit(item: DriveItemDto): void {
    void this.router.navigate(['/file', item.id, 'edit']);
  }

  public canEdit(item: DriveItemDto): boolean {
    return item.kind === 'file' && this.session.isEditable(item.extension);
  }

  public download(items: readonly DriveItemDto[]): void {
    const files = items.filter((i) => i.kind === 'file');
    files.forEach((file, i) => {
      // Spaced out because browsers drop several downloads started in the same instant.
      setTimeout(() => {
        const link = document.createElement('a');
        link.href = this.api.contentUrl(file.id, { download: true });
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
      }, i * 400);
    });
    if (files.length < items.length) {
      this.info('Folders can’t be downloaded yet. Download the files inside them instead.');
    }
  }

  public async delete(items: readonly DriveItemDto[]): Promise<boolean> {
    if (items.length === 0) {
      return false;
    }
    const deleted: DriveItemDto[] = [];
    try {
      for (const item of items) {
        await this.api.items.deleteDriveItem({ id: item.id });
        deleted.push(item);
      }
    } catch (err) {
      await this.reportError(err, 'The item couldn’t be deleted.');
    }
    if (deleted.length > 0) {
      this.store.notifyChanged();
      this.info(`Moved ${describe(deleted)} to the Recycle Bin`, {
        label: 'Undo',
        run: () => void this.restore(deleted, true),
      });
    }
    return deleted.length > 0;
  }

  public async restore(items: readonly DriveItemDto[], quiet = false): Promise<void> {
    try {
      for (const item of items) {
        await this.api.recycleBin.restoreRecycleBinItem({ id: item.id });
      }
      if (!quiet) {
        this.info(`Restored ${describe(items)}`);
      }
    } catch (err) {
      await this.reportError(err, 'The item couldn’t be restored.');
    }
    this.store.notifyChanged();
  }

  public purge(items: readonly DriveItemDto[]): void {
    this.confirmation.confirm({
      header:
        items.length === 1
          ? 'Delete this item permanently?'
          : `Delete ${plural(items.length, 'item')} permanently?`,
      message: `${describe(items)} will be deleted for good, with every version. This can’t be undone.`,
      icon: 'bi bi-exclamation-triangle',
      acceptLabel: 'Delete permanently',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { variant: 'text', severity: 'secondary' },
      accept: async () => {
        try {
          for (const item of items) {
            await this.api.recycleBin.purgeRecycleBinItem({ id: item.id });
          }
          this.info(`Deleted ${describe(items)} permanently`);
        } catch (err) {
          await this.reportError(err, 'The item couldn’t be deleted.');
        }
        this.store.notifyChanged();
      },
    });
  }

  public emptyRecycleBin(count: number): void {
    this.confirmation.confirm({
      header: 'Empty the Recycle Bin?',
      message: `${count === 1 ? 'The item is' : `All ${count} items are`} deleted permanently, with every version. This can’t be undone.`,
      icon: 'bi bi-exclamation-triangle',
      acceptLabel: 'Delete permanently',
      rejectLabel: 'Cancel',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { variant: 'text', severity: 'secondary' },
      accept: async () => {
        try {
          await this.api.recycleBin.emptyRecycleBin();
          this.info('Recycle Bin emptied');
        } catch (err) {
          await this.reportError(err, 'The Recycle Bin couldn’t be emptied.');
        }
        this.store.notifyChanged();
      },
    });
  }

  public async rename(item: DriveItemDto, name: string): Promise<DriveItemDto | null> {
    const trimmed = name.trim();
    if (trimmed === item.name) {
      return item;
    }
    try {
      const updated = await this.api.items.updateDriveItem({
        id: item.id,
        updateDriveItemRequest: { name: trimmed },
      });
      this.store.notifyChanged();
      return updated;
    } catch (err) {
      await this.reportError(err, 'The item couldn’t be renamed.');
      return null;
    }
  }

  public async toggleStar(items: readonly DriveItemDto[]): Promise<void> {
    const starred = !items.every((i) => i.starred);
    try {
      for (const item of items) {
        await this.api.items.updateDriveItem({ id: item.id, updateDriveItemRequest: { starred } });
      }
    } catch (err) {
      await this.reportError(err, 'Starred couldn’t be changed.');
    }
    this.store.notifyChanged();
  }

  public async setMarking(item: DriveItemDto, marking: MarkingDto | null): Promise<void> {
    try {
      await this.api.items.updateDriveItem({ id: item.id, updateDriveItemRequest: { marking } });
      this.info(
        marking
          ? `Marked ${quoted(item.name)} ${marking}`
          : `Removed the marking from ${quoted(item.name)}`,
      );
    } catch (err) {
      await this.reportError(err, 'The marking couldn’t be changed.');
    }
    this.store.notifyChanged();
  }

  public async move(
    items: readonly DriveItemDto[],
    parentId: string | null,
    folderName: string,
  ): Promise<void> {
    const moving = items.filter((i) => i.parentId !== parentId && i.id !== parentId);
    if (moving.length === 0) {
      return;
    }
    const moved: DriveItemDto[] = [];
    try {
      for (const item of moving) {
        await this.api.items.updateDriveItem({ id: item.id, updateDriveItemRequest: { parentId } });
        moved.push(item);
      }
    } catch (err) {
      await this.reportError(err, 'The item couldn’t be moved.');
    }
    if (moved.length > 0) {
      this.info(`Moved ${describe(moved)} to ${quoted(folderName)}`, {
        label: 'Undo',
        run: () => void this.undoMove(moved),
      });
    }
    this.store.notifyChanged();
  }

  public async copy(
    items: readonly DriveItemDto[],
    parentId: string | null,
    folderName: string,
  ): Promise<void> {
    let copied = 0;
    try {
      for (const item of items) {
        await this.api.items.copyDriveItem({ id: item.id, copyDriveItemRequest: { parentId } });
        copied++;
      }
    } catch (err) {
      await this.reportError(err, 'The item couldn’t be copied.');
    }
    if (copied > 0) {
      this.info(
        `Copied ${copied === 1 ? quoted(items[0].name) : plural(copied, 'item')} to ${quoted(folderName)}`,
      );
    }
    this.store.notifyChanged();
  }

  public async newFolder(
    parentId: string | null,
    siblings: readonly string[],
  ): Promise<DriveItemDto | null> {
    try {
      const folder = await this.api.items.createDriveFolder({
        createFolderRequest: { parentId, name: uniqueName('New folder', siblings) },
      });
      this.store.notifyChanged();
      return folder;
    } catch (err) {
      await this.reportError(err, 'The folder couldn’t be created.');
      return null;
    }
  }

  private async undoMove(items: readonly DriveItemDto[]): Promise<void> {
    try {
      for (const item of items) {
        await this.api.items.updateDriveItem({
          id: item.id,
          updateDriveItemRequest: { parentId: item.parentId },
        });
      }
    } catch (err) {
      await this.reportError(err, 'The move couldn’t be undone.');
    }
    this.store.notifyChanged();
  }
}
