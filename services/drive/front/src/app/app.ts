// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { ToastModule } from 'primeng/toast';

import { ConflictDialog } from './components/conflict-dialog/conflict-dialog';
import { UploadTray } from './components/upload-tray/upload-tray';
import type { ToastAction } from './services/item-actions.service';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    ToastModule,
    ConfirmDialogModule,
    ButtonModule,
    UploadTray,
    ConflictDialog,
  ],
  templateUrl: './app.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly messages = inject(MessageService);

  protected actionOf(data: unknown): ToastAction | null {
    return typeof data === 'object' && data !== null && 'run' in data
      ? (data as ToastAction)
      : null;
  }

  protected runAction(action: ToastAction): void {
    this.messages.clear();
    action.run();
  }
}
