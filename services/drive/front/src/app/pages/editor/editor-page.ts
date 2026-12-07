// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { OnInit } from '@angular/core';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { SafeHtml } from '@angular/platform-browser';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';
import { TooltipModule } from 'primeng/tooltip';

import type { DriveItemDto } from '../../api';
import { FileIcon } from '../../components/file-icon/file-icon';
import type { HasUnsavedChanges } from '../../guards/unsaved-changes.guard';
import { apiFailure, messageFor } from '../../helpers/errors';
import { formatDate } from '../../helpers/format';
import { renderMarkdown } from '../../helpers/markdown';
import { DriveApi } from '../../services/drive-api.service';
import { DriveStore } from '../../services/drive-store.service';
import { ItemActionsService } from '../../services/item-actions.service';

type Layout = 'edit' | 'split' | 'preview';

/** The built-in Markdown and plain-text editor, saving each change as a new version. */
@Component({
  selector: 'app-editor-page',
  imports: [FormsModule, RouterLink, ButtonModule, DialogModule, TooltipModule, FileIcon],
  templateUrl: './editor-page.html',
  styleUrl: './editor-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'editor',
    '(document:keydown)': 'onKeydown($event)',
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class EditorPage implements OnInit, HasUnsavedChanges {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(DriveApi);
  private readonly store = inject(DriveStore);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly actions = inject(ItemActionsService);

  protected readonly item = signal<DriveItemDto | null>(null);
  protected readonly path = signal<string>('My Drive');
  protected readonly text = signal('');
  private readonly savedText = signal('');
  private baseVersion = 0;
  protected readonly loadError = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly lastSaved = signal<Date | null>(null);
  protected readonly conflictOpen = signal(false);
  protected readonly layout = signal<Layout>('split');

  protected readonly isMarkdown = computed(() =>
    ['md', 'markdown'].includes(this.item()?.extension ?? ''),
  );
  protected readonly dirty = computed(() => this.text() !== this.savedText());
  protected readonly preview = computed<SafeHtml>(() =>
    // renderMarkdown sanitizes with DOMPurify.
    this.sanitizer.bypassSecurityTrustHtml(renderMarkdown(this.text())),
  );
  protected readonly status = computed(() => {
    if (this.saving()) {
      return 'Saving…';
    }
    if (this.dirty()) {
      return 'Unsaved changes';
    }
    const saved = this.lastSaved();
    return saved ? `Saved ${formatDate(saved)}` : 'All changes saved';
  });
  protected readonly parentLink = computed(() => {
    const parentId = this.item()?.parentId;
    return parentId ? ['/folder', parentId] : ['/my-drive'];
  });

  public ngOnInit(): void {
    void this.load();
  }

  public hasUnsavedChanges(): boolean {
    return this.dirty();
  }

  private get id(): string {
    return this.route.snapshot.paramMap.get('id') ?? '';
  }

  private async load(): Promise<void> {
    try {
      const [doc, details] = await Promise.all([
        this.api.items.getDriveItemText({ id: this.id }),
        this.api.items.getDriveItem({ id: this.id }),
      ]);
      this.item.set(doc.item);
      this.baseVersion = doc.version;
      this.text.set(doc.text);
      this.savedText.set(doc.text);
      this.path.set(['My Drive', ...details.path.slice(0, -1).map((p) => p.name)].join(' \\ '));
      if (!this.isMarkdown()) {
        this.layout.set('edit');
      }
      document.title = `${doc.item.name} - Beacon Drive`;
    } catch (err) {
      this.loadError.set(
        messageFor(await apiFailure(err), 'This file can’t be opened in the editor.'),
      );
    }
  }

  protected async save(): Promise<void> {
    if (this.saving() || !this.item()) {
      return;
    }
    this.saving.set(true);
    const text = this.text();
    try {
      const item = await this.api.items.saveDriveItemText({
        id: this.id,
        saveDriveItemTextRequest: { text, baseVersion: this.baseVersion },
      });
      this.item.set(item);
      this.baseVersion = item.version;
      this.savedText.set(text);
      this.lastSaved.set(new Date());
      this.store.notifyChanged();
    } catch (err) {
      const failure = await apiFailure(err);
      if (failure?.status === 409 && failure.body.code === 'version-changed') {
        this.conflictOpen.set(true);
      } else {
        this.actions.error(messageFor(failure, 'The document couldn’t be saved.'));
      }
    } finally {
      this.saving.set(false);
    }
  }

  /** Keeps this text, saved on top of the newer version, which stays in history. */
  protected async saveMineAnyway(): Promise<void> {
    this.conflictOpen.set(false);
    try {
      const latest = await this.api.items.getDriveItemText({ id: this.id });
      this.baseVersion = latest.version;
      await this.save();
    } catch (err) {
      await this.actions.reportError(err, 'The document couldn’t be saved.');
    }
  }

  /** Drops this text and loads the newer version. */
  protected async loadTheirs(): Promise<void> {
    this.conflictOpen.set(false);
    try {
      const latest = await this.api.items.getDriveItemText({ id: this.id });
      this.item.set(latest.item);
      this.baseVersion = latest.version;
      this.text.set(latest.text);
      this.savedText.set(latest.text);
    } catch (err) {
      await this.actions.reportError(err, 'The newer version couldn’t be loaded.');
    }
  }

  protected close(): void {
    const item = this.item();
    void this.router.navigate(item ? ['/file', item.id] : ['/my-drive']);
  }

  protected onTab(event: Event): void {
    // Tab indents in the editor instead of leaving it, as in any text editor.
    const area = event.target as HTMLTextAreaElement;
    event.preventDefault();
    const { selectionStart: start, selectionEnd: end, value } = area;
    area.value = `${value.slice(0, start)}  ${value.slice(end)}`;
    area.selectionStart = area.selectionEnd = start + 2;
    this.text.set(area.value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void this.save();
    }
  }

  protected onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.dirty()) {
      event.preventDefault();
    }
  }
}
