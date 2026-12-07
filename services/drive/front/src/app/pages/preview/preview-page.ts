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
import { toSignal } from '@angular/core/rxjs-interop';
import type { SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';

import type {
  DriveActivityDto,
  DriveItemDetailsDto,
  DriveItemDto,
  DriveVersionDto,
} from '../../api';
import { FileIcon } from '../../components/file-icon/file-icon';
import { describeActivity } from '../../helpers/activity';
import { errorMessage } from '../../helpers/errors';
import { formatDate, formatSize, typeLabel } from '../../helpers/format';
import { renderMarkdown } from '../../helpers/markdown';
import { DriveApi } from '../../services/drive-api.service';
import { DriveStore } from '../../services/drive-store.service';
import { ItemActionsService } from '../../services/item-actions.service';
import { SessionService } from '../../services/session.service';

type PreviewKind = 'image' | 'pdf' | 'markdown' | 'text' | 'audio' | 'video' | 'none';
type InfoTab = 'details' | 'activity' | 'versions';

const IMAGE = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg'];
const AUDIO = ['mp3', 'wav', 'm4a', 'ogg', 'flac'];
const VIDEO = ['mp4', 'webm', 'mov'];

/** How the browser can show a file of this type, without any server-side conversion. */
export function previewKind(extension: string, editable: readonly string[]): PreviewKind {
  const ext = extension.toLowerCase();
  if (IMAGE.includes(ext)) {
    return 'image';
  }
  if (ext === 'pdf') {
    return 'pdf';
  }
  if (ext === 'md' || ext === 'markdown') {
    return 'markdown';
  }
  if (editable.includes(ext)) {
    return 'text';
  }
  if (AUDIO.includes(ext)) {
    return 'audio';
  }
  return VIDEO.includes(ext) ? 'video' : 'none';
}

/** The full-window previewer: the file on a dark stage, with details, activity and versions. */
@Component({
  selector: 'app-preview-page',
  imports: [RouterLink, ButtonModule, TooltipModule, FileIcon],
  templateUrl: './preview-page.html',
  styleUrl: './preview-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'viewer', '(document:keydown)': 'onKeydown($event)' },
})
export class PreviewPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(DriveApi);
  private readonly store = inject(DriveStore);
  private readonly session = inject(SessionService);
  private readonly sanitizer = inject(DomSanitizer);
  protected readonly actions = inject(ItemActionsService);

  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  protected readonly id = computed(() => this.params().get('id') ?? '');

  protected readonly details = signal<DriveItemDetailsDto | null>(null);
  protected readonly item = computed(() => this.details()?.item ?? null);
  protected readonly loadError = signal<string | null>(null);
  protected readonly textHtml = signal<SafeHtml | null>(null);
  protected readonly plainText = signal<string | null>(null);
  protected readonly siblings = signal<DriveItemDto[]>([]);
  protected readonly infoOpen = signal(true);
  protected readonly tab = signal<InfoTab>('details');
  protected readonly versions = signal<DriveVersionDto[] | null>(null);
  protected readonly activity = signal<DriveActivityDto[] | null>(null);

  protected readonly kind = computed(() => {
    const item = this.item();
    return item ? previewKind(item.extension, this.session.settings().editableExtensions) : 'none';
  });
  protected readonly contentUrl = computed(() => {
    const item = this.item();
    return item ? this.api.contentUrl(item.id, { version: item.version }) : '';
  });
  protected readonly frameUrl = computed<SafeResourceUrl>(() =>
    this.sanitizer.bypassSecurityTrustResourceUrl(this.contentUrl()),
  );
  protected readonly location = computed(() => {
    const path = this.details()?.path ?? [];
    return ['My Drive', ...path.slice(0, -1).map((p) => p.name)].join(' \\ ');
  });
  protected readonly parentLink = computed(() => {
    const parentId = this.item()?.parentId;
    return parentId ? ['/folder', parentId] : ['/my-drive'];
  });
  private readonly position = computed(() => this.siblings().findIndex((s) => s.id === this.id()));
  protected readonly previous = computed(() => this.siblings()[this.position() - 1] ?? null);
  protected readonly next = computed(() => {
    const at = this.position();
    return at < 0 ? null : (this.siblings()[at + 1] ?? null);
  });

  protected readonly formatDate = formatDate;
  protected readonly formatSize = formatSize;
  protected readonly typeLabel = typeLabel;
  protected readonly describeActivity = describeActivity;

  private loadToken = 0;

  public constructor() {
    effect(() => {
      const id = this.id();
      this.store.changes();
      untracked(() => void this.load(id));
    });
    effect(() => {
      const tab = this.tab();
      const item = this.item();
      untracked(() => void this.loadTab(tab, item));
    });
  }

  private async load(id: string): Promise<void> {
    const token = ++this.loadToken;
    this.loadError.set(null);
    try {
      const details = await this.api.items.getDriveItem({ id });
      if (token !== this.loadToken) {
        return;
      }
      if (details.item.kind === 'folder') {
        await this.router.navigate(['/folder', id], { replaceUrl: true });
        return;
      }
      if (details.item.deletedAt) {
        this.loadError.set('This file is in the Recycle Bin. Restore it to open it.');
        return;
      }
      this.details.set(details);
      document.title = `${details.item.name} - Beacon Drive`;
      await Promise.all([
        this.loadText(details.item, token),
        this.loadSiblings(details.item, token),
      ]);
    } catch (err) {
      if (token === this.loadToken) {
        this.details.set(null);
        this.loadError.set(await errorMessage(err, 'Beacon Drive couldn’t open this file.'));
      }
    }
  }

  private async loadText(item: DriveItemDto, token: number): Promise<void> {
    this.textHtml.set(null);
    this.plainText.set(null);
    const kind = previewKind(item.extension, this.session.settings().editableExtensions);
    if (kind !== 'markdown' && kind !== 'text') {
      return;
    }
    const { text } = await this.api.items.getDriveItemText({ id: item.id });
    if (token !== this.loadToken) {
      return;
    }
    if (kind === 'markdown') {
      // renderMarkdown has already sanitized it with DOMPurify.
      this.textHtml.set(this.sanitizer.bypassSecurityTrustHtml(renderMarkdown(text)));
    } else {
      this.plainText.set(text);
    }
  }

  private async loadSiblings(item: DriveItemDto, token: number): Promise<void> {
    try {
      const listing = await this.api.items.listDriveFolder(
        item.parentId ? { parentId: item.parentId } : {},
      );
      if (token === this.loadToken) {
        this.siblings.set(
          listing.items
            .filter((i) => i.kind === 'file')
            .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })),
        );
      }
    } catch {
      this.siblings.set([]);
    }
  }

  private async loadTab(tab: InfoTab, item: DriveItemDto | null): Promise<void> {
    if (!item) {
      return;
    }
    try {
      if (tab === 'versions') {
        this.versions.set(await this.api.items.listDriveItemVersions({ id: item.id }));
      } else if (tab === 'activity') {
        this.activity.set(await this.api.items.listDriveItemActivity({ id: item.id }));
      }
    } catch (err) {
      await this.actions.reportError(err, 'Beacon Drive couldn’t load this tab.');
    }
  }

  protected versionUrl(version: DriveVersionDto): string {
    return this.api.contentUrl(this.id(), { version: version.version, download: true });
  }

  protected async restoreVersion(version: DriveVersionDto): Promise<void> {
    try {
      const item = await this.api.items.restoreDriveItemVersion({
        id: this.id(),
        versionId: version.id,
      });
      this.actions.info(`Restored version ${version.version}. It is now version ${item.version}.`);
      this.store.notifyChanged();
    } catch (err) {
      await this.actions.reportError(err, 'The version couldn’t be restored.');
    }
  }

  protected go(item: DriveItemDto | null): void {
    if (item) {
      void this.router.navigate(['/file', item.id], { replaceUrl: true });
    }
  }

  protected close(): void {
    void this.router.navigate(this.parentLink());
  }

  protected async deleteFile(): Promise<void> {
    const item = this.item();
    if (item && (await this.actions.delete([item]))) {
      this.close();
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    if (
      target?.closest('input, textarea, video, audio, .p-dialog') ||
      document.querySelector('.p-dialog-mask')
    ) {
      return;
    }
    if (event.key === 'ArrowLeft') {
      this.go(this.previous());
    } else if (event.key === 'ArrowRight') {
      this.go(this.next());
    } else if (event.key === 'Escape') {
      this.close();
    }
  }
}
