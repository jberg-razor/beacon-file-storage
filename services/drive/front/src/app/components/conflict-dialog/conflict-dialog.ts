// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';

import type { DriveItemDto } from '../../api';
import { formatDate, formatSize, plural, uniqueName } from '../../helpers/format';
import { DriveApi } from '../../services/drive-api.service';
import type { ConflictChoice } from '../../services/upload.service';
import { UploadService } from '../../services/upload.service';
import { FileIcon } from '../file-icon/file-icon';

/** Windows' "Replace or Skip Files" for an upload whose name is already taken. */
@Component({
  selector: 'app-conflict-dialog',
  imports: [FormsModule, CheckboxModule, DialogModule, FileIcon],
  templateUrl: './conflict-dialog.html',
  styleUrl: './conflict-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConflictDialog {
  private readonly uploads = inject(UploadService);
  private readonly api = inject(DriveApi);

  protected readonly entry = this.uploads.pendingConflict;
  protected readonly remaining = this.uploads.conflictCount;
  protected readonly existing = signal<DriveItemDto | null>(null);
  protected readonly forAll = signal(false);
  protected readonly visible = computed(() => this.entry() !== null);
  protected readonly batchSize = computed(() => {
    const entry = this.entry();
    return entry ? this.uploads.entries().filter((e) => e.batchId === entry.batchId).length : 0;
  });
  protected readonly keepBothName = computed(() => {
    const entry = this.entry();
    return entry ? uniqueName(entry.name, [entry.name]) : '';
  });

  protected readonly formatSize = formatSize;
  protected readonly formatDate = formatDate;
  protected readonly plural = plural;

  public constructor() {
    effect(() => {
      const id = this.entry()?.existingItemId ?? null;
      untracked(() => void this.loadExisting(id));
    });
  }

  private async loadExisting(id: string | null): Promise<void> {
    this.existing.set(null);
    if (!id) {
      return;
    }
    try {
      const details = await this.api.items.getDriveItem({ id });
      if (this.entry()?.existingItemId === id) {
        this.existing.set(details.item);
      }
    } catch {
      // The comparison is a courtesy; the choices still work without it.
    }
  }

  protected choose(choice: ConflictChoice): void {
    const entry = this.entry();
    if (entry) {
      this.uploads.resolveConflict(entry.id, choice, this.forAll());
      if (this.forAll()) {
        this.forAll.set(false);
      }
    }
  }

  protected localModified(file: File): string {
    return file.lastModified ? formatDate(new Date(file.lastModified)) : 'recently';
  }

  /** Closing the dialog skips the file, as Windows does when you cancel. */
  protected dismissed(): void {
    if (this.entry()) {
      this.choose('skip');
    }
  }
}
