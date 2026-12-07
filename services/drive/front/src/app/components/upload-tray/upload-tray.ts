// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';

import { formatSize, plural } from '../../helpers/format';
import type { UploadEntry } from '../../services/upload.service';
import { UploadService } from '../../services/upload.service';
import { FileIcon } from '../file-icon/file-icon';

/** The persistent upload tray in the corner, with per-file progress, like Google Drive's. */
@Component({
  selector: 'app-upload-tray',
  imports: [RouterLink, ButtonModule, TooltipModule, FileIcon],
  templateUrl: './upload-tray.html',
  styleUrl: './upload-tray.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UploadTray {
  protected readonly uploads = inject(UploadService);

  protected readonly entries = this.uploads.entries;
  protected readonly title = computed(() => {
    const entries = this.entries();
    const going = this.uploads.active().length;
    if (going > 0) {
      return `Uploading ${plural(going, 'item')}`;
    }
    const done = entries.filter((e) => e.phase === 'done').length;
    return `${plural(done, 'upload')} complete`;
  });
  protected readonly summary = computed(() => {
    const entries = this.entries();
    if (this.uploads.active().length > 0) {
      return `${formatSize(this.uploads.bytesLeft())} left`;
    }
    const waiting = entries.filter((e) => e.phase === 'conflict').length;
    if (waiting > 0) {
      return `${plural(waiting, 'file')} waiting for your choice`;
    }
    const failed = entries.filter((e) => e.phase === 'failed').length;
    return failed > 0
      ? `${failed} need${failed === 1 ? 's' : ''} attention`
      : 'All files are uploaded';
  });

  protected percent(entry: UploadEntry): number {
    return entry.total > 0 ? Math.round((entry.loaded / entry.total) * 100) : 100;
  }

  protected progressText(entry: UploadEntry): string {
    return `${this.percent(entry)}% · ${formatSize(entry.loaded)} of ${formatSize(entry.total)}`;
  }

  protected folderLink(entry: UploadEntry): string[] {
    return entry.parentId ? ['/folder', entry.parentId] : ['/my-drive'];
  }
}
