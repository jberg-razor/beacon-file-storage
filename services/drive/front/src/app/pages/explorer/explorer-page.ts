// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { NgTemplateOutlet } from '@angular/common';
import type { ElementRef } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { MenuItem } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import type { ContextMenu } from 'primeng/contextmenu';
import { ContextMenuModule } from 'primeng/contextmenu';
import { MenuModule } from 'primeng/menu';
import { TooltipModule } from 'primeng/tooltip';
import { map } from 'rxjs';

import type { DriveItemDto, PathSegmentDto } from '../../api';
import { AskPane } from '../../components/ask-pane/ask-pane';
import { DetailsPane } from '../../components/details-pane/details-pane';
import { FileIcon } from '../../components/file-icon/file-icon';
import type { FolderPick } from '../../components/folder-picker-dialog/folder-picker-dialog';
import { FolderPickerDialog } from '../../components/folder-picker-dialog/folder-picker-dialog';
import { NewDocumentDialog } from '../../components/new-document-dialog/new-document-dialog';
import { AutoSelectDirective } from '../../directives/auto-select.directive';
import {
  baseNameLength,
  formatDate,
  formatSize,
  nameProblem,
  plural,
  typeLabel,
} from '../../helpers/format';
import { snippetToHtml } from '../../helpers/snippet';
import type { AskScope } from '../../services/ask.service';
import { DragService } from '../../services/drag.service';
import { DriveApi } from '../../services/drive-api.service';
import { DriveStore } from '../../services/drive-store.service';
import { ItemActionsService } from '../../services/item-actions.service';
import { NavHistoryService } from '../../services/nav-history.service';
import type { SortKey } from '../../services/prefs.service';
import { PrefsService } from '../../services/prefs.service';
import { SessionService } from '../../services/session.service';
import { UploadService } from '../../services/upload.service';

export type ExplorerMode = 'home' | 'folder' | 'recent' | 'starred' | 'recycle' | 'search';

/** One line of the file list, whichever view it came from. */
export interface Row {
  item: DriveItemDto;
  /** Original location (Recycle Bin) or where a search hit lives. */
  location: string;
  /** Search snippet, already escaped and marked up. */
  snippetHtml: string;
  /** "Today", "Earlier this week"... for Recent's group headers. */
  group: string;
}

interface Crumb {
  id: string | null;
  name: string;
  icon: string | null;
}

const SPECIAL: Record<Exclude<ExplorerMode, 'folder'>, { label: string; icon: string }> = {
  home: { label: 'Home', icon: 'bi-house' },
  recent: { label: 'Recent', icon: 'bi-clock-history' },
  starred: { label: 'Starred', icon: 'bi-star' },
  recycle: { label: 'Recycle Bin', icon: 'bi-trash3' },
  search: { label: 'Search results', icon: 'bi-search' },
};

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
  );
}

function recentGroup(date: Date, now: Date): string {
  const days = (now.getTime() - date.getTime()) / 86_400_000;
  if (date.toDateString() === now.toDateString()) {
    return 'Today';
  }
  return days < 7 ? 'Earlier this week' : days < 31 ? 'Earlier this month' : 'Earlier';
}

/**
 * Windows-Explorer-style browsing for every list view: a folder, Home, Recent, Starred, search
 * results and the Recycle Bin, with the address bar, command bar, list and right-hand pane.
 */
@Component({
  selector: 'app-explorer-page',
  imports: [
    NgTemplateOutlet,
    FormsModule,
    RouterLink,
    ButtonModule,
    MenuModule,
    ContextMenuModule,
    TooltipModule,
    FileIcon,
    DetailsPane,
    AskPane,
    FolderPickerDialog,
    NewDocumentDialog,
    AutoSelectDirective,
  ],
  templateUrl: './explorer-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'main', '(keydown)': 'onKeydown($event)' },
})
export class ExplorerPage {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(DriveApi);
  private readonly store = inject(DriveStore);
  private readonly session = inject(SessionService);
  private readonly uploads = inject(UploadService);
  protected readonly actions = inject(ItemActionsService);
  protected readonly prefs = inject(PrefsService);
  protected readonly nav = inject(NavHistoryService);
  protected readonly drag = inject(DragService);

  private readonly contextMenu = viewChild.required<ContextMenu>('cm');
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  private readonly listEl = viewChild<ElementRef<HTMLElement>>('list');

  protected readonly mode = toSignal(this.route.data.pipe(map((d) => d['mode'] as ExplorerMode)), {
    initialValue: this.route.snapshot.data['mode'] as ExplorerMode,
  });
  private readonly params = toSignal(this.route.paramMap, {
    initialValue: this.route.snapshot.paramMap,
  });
  private readonly query = toSignal(this.route.queryParamMap, {
    initialValue: this.route.snapshot.queryParamMap,
  });
  protected readonly folderId = computed(() =>
    this.mode() === 'folder' ? this.params().get('id') : null,
  );
  protected readonly searchQuery = computed(() => this.query().get('q') ?? '');
  protected readonly searchFolderId = computed(() => this.query().get('in'));

  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly rows = signal<Row[]>([]);
  protected readonly folder = signal<DriveItemDto | null>(null);
  protected readonly path = signal<PathSegmentDto[]>([]);
  protected readonly homeRecent = signal<DriveItemDto[]>([]);

  protected readonly selection = signal<ReadonlySet<string>>(new Set());
  private anchorId: string | null = null;
  protected readonly focusId = signal<string | null>(null);
  protected readonly renamingId = signal<string | null>(null);
  protected readonly renameValue = signal('');
  protected readonly dropTargetId = signal<string | null>(null);
  protected readonly desktopDrag = signal(false);
  private desktopDragDepth = 0;
  private typeAhead = '';
  private typeAheadTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly searchText = signal('');
  protected readonly contextItems = signal<MenuItem[]>([]);
  protected readonly picker = signal<{ op: 'move' | 'copy'; items: DriveItemDto[] } | null>(null);
  protected readonly newDocFormat = signal<'md' | 'txt' | null>(null);

  protected readonly formatDate = formatDate;
  protected readonly formatSize = formatSize;
  protected readonly typeLabel = typeLabel;
  protected readonly settings = this.session.settings;
  protected readonly userId = computed(() => this.session.user()?.id ?? null);

  /** The folder new items go into: the open folder, or the top of My Drive. */
  protected readonly targetFolderId = computed(() => this.folderId());
  protected readonly targetFolderName = computed(() => this.folder()?.name ?? 'My Drive');
  protected readonly canCreate = computed(() => this.mode() === 'folder' || this.mode() === 'home');
  protected readonly isRecycle = computed(() => this.mode() === 'recycle');

  protected readonly sortedRows = computed(() => {
    const rows = this.rows();
    const mode = this.mode();
    if (mode === 'recent' || mode === 'search') {
      return rows;
    }
    const { key, dir } = this.prefs.sort();
    const value = (r: Row): string | number => {
      switch (key) {
        case 'modified':
          return (
            mode === 'recycle' ? (r.item.deletedAt ?? r.item.modifiedAt) : r.item.modifiedAt
          ).getTime();
        case 'type':
          return typeLabel(r.item).toLowerCase();
        case 'size':
          return r.item.kind === 'folder' ? -1 : r.item.sizeBytes;
        default:
          return r.item.name.toLowerCase();
      }
    };
    return [...rows].sort((a, b) => {
      if (a.item.kind !== b.item.kind) {
        return a.item.kind === 'folder' ? -1 : 1;
      }
      const va = value(a);
      const vb = value(b);
      const cmp =
        typeof va === 'string' && typeof vb === 'string'
          ? va.localeCompare(vb, undefined, { numeric: true })
          : Number(va) - Number(vb);
      return cmp * dir;
    });
  });

  protected readonly selectedItems = computed(() => {
    const sel = this.selection();
    return this.sortedRows()
      .filter((r) => sel.has(r.item.id))
      .map((r) => r.item);
  });
  protected readonly single = computed(() => {
    const items = this.selectedItems();
    return items.length === 1 ? items[0] : null;
  });
  protected readonly selectionSize = computed(() =>
    this.selectedItems().reduce((sum, i) => sum + (i.kind === 'file' ? i.sizeBytes : 0), 0),
  );

  protected readonly crumbs = computed<Crumb[]>(() => {
    const mode = this.mode();
    if (mode === 'folder') {
      return [
        { id: null, name: 'My Drive', icon: 'bi-hdd' },
        ...this.path().map((p) => ({ id: p.id, name: p.name, icon: null })),
      ];
    }
    const special = SPECIAL[mode];
    return [{ id: null, name: special.label, icon: special.icon }];
  });

  protected readonly searchPlaceholder = computed(() => {
    const mode = this.mode();
    if (mode === 'folder') {
      return `Search ${this.folder()?.name ?? 'My Drive'}`;
    }
    return 'Search My Drive';
  });

  protected readonly askScope = computed<AskScope>(() => {
    const items = this.mode() === 'recycle' ? [] : this.selectedItems();
    if (items.length > 0) {
      const ids = items.map((i) => i.id).sort();
      return {
        key: `items:${ids.join(',')}`,
        label: items.length === 1 ? items[0].name : `${items.length} selected items`,
        folderId: null,
        itemIds: ids,
      };
    }
    const folder = this.folder();
    if (this.mode() === 'folder' && folder) {
      return { key: `folder:${folder.id}`, label: folder.name, folderId: folder.id, itemIds: [] };
    }
    return { key: 'root', label: 'My Drive', folderId: null, itemIds: [] };
  });

  protected readonly quickAccess = computed(() => {
    const folders = this.store.tree();
    return folders.slice(0, 8);
  });

  protected readonly greeting = computed(() => {
    const hour = new Date().getHours();
    const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
    const first = (this.session.user()?.displayName ?? '').split(' ')[0];
    return `Good ${part}${first ? `, ${first}` : ''}`;
  });

  protected readonly newMenu = computed<MenuItem[]>(() => [
    {
      label: 'Folder',
      icon: 'bi bi-folder-plus folder-color',
      command: () => void this.newFolder(),
    },
    { separator: true },
    {
      label: 'Markdown document',
      icon: 'bi bi-markdown',
      command: () => this.newDocFormat.set('md'),
    },
    {
      label: 'Text document',
      icon: 'bi bi-file-earmark-text',
      command: () => this.newDocFormat.set('txt'),
    },
  ]);

  protected readonly sortMenu = computed<MenuItem[]>(() => {
    const { key, dir } = this.prefs.sort();
    const keys: [SortKey, string][] = [
      ['name', 'Name'],
      ['modified', this.isRecycle() ? 'Date deleted' : 'Date modified'],
      ['type', 'Type'],
      ['size', 'Size'],
    ];
    return [
      ...keys.map(([k, label]) => ({
        label,
        styleClass: k === key ? 'checked' : '',
        command: () => this.prefs.sort.set({ key: k, dir }),
      })),
      { separator: true },
      {
        label: 'Ascending',
        styleClass: dir === 1 ? 'checked' : '',
        command: () => this.prefs.sort.set({ key, dir: 1 }),
      },
      {
        label: 'Descending',
        styleClass: dir === -1 ? 'checked' : '',
        command: () => this.prefs.sort.set({ key, dir: -1 }),
      },
    ];
  });

  protected readonly viewMenu = computed<MenuItem[]>(() => [
    {
      label: 'Details',
      icon: 'bi bi-list-ul',
      styleClass: this.prefs.view() === 'details' ? 'checked' : '',
      command: () => this.prefs.view.set('details'),
    },
    {
      label: 'Tiles',
      icon: 'bi bi-grid-1x2',
      styleClass: this.prefs.view() === 'tiles' ? 'checked' : '',
      command: () => this.prefs.view.set('tiles'),
    },
    { separator: true },
    {
      label: 'Details pane',
      icon: 'bi bi-layout-sidebar-reverse',
      styleClass: this.prefs.rightPane() === 'details' ? 'checked' : '',
      command: () => this.prefs.togglePane('details'),
    },
  ]);

  protected readonly moreMenu = computed<MenuItem[]>(() => [
    { label: 'Select all', icon: 'bi bi-check2-all', command: () => this.selectAll() },
    { label: 'Select none', icon: 'bi bi-x-square', command: () => this.selection.set(new Set()) },
    {
      label: 'Invert selection',
      icon: 'bi bi-arrow-left-right',
      command: () => this.invertSelection(),
    },
    { separator: true },
    { label: 'Refresh', icon: 'bi bi-arrow-clockwise', command: () => this.refresh() },
  ]);

  private loadToken = 0;

  public constructor() {
    // Reload whenever the location or any drive data changes.
    effect(() => {
      const mode = this.mode();
      const folderId = this.folderId();
      const q = this.searchQuery();
      const searchIn = this.searchFolderId();
      this.store.changes();
      untracked(() => void this.load(mode, folderId, q, searchIn));
    });
    // A new location starts with nothing selected, as in Explorer.
    effect(() => {
      this.mode();
      this.folderId();
      this.searchQuery();
      untracked(() => {
        this.selection.set(new Set());
        this.anchorId = null;
        this.focusId.set(null);
        this.renamingId.set(null);
        this.searchText.set(this.mode() === 'search' ? this.searchQuery() : '');
      });
    });
  }

  // ---------- Loading ----------

  private async load(
    mode: ExplorerMode,
    folderId: string | null,
    q: string,
    searchIn: string | null,
  ): Promise<void> {
    const token = ++this.loadToken;
    const first = this.rows().length === 0;
    if (first) {
      this.loading.set(true);
    }
    this.loadError.set(null);
    try {
      let rows: Row[] = [];
      let folder: DriveItemDto | null = null;
      let path: PathSegmentDto[] = [];
      const now = new Date();
      const plain = (item: DriveItemDto): Row => ({
        item,
        location: '',
        snippetHtml: '',
        group: '',
      });
      switch (mode) {
        case 'folder': {
          const listing = await this.api.items.listDriveFolder(
            folderId ? { parentId: folderId } : {},
          );
          rows = listing.items.map(plain);
          folder = listing.folder;
          path = listing.path;
          break;
        }
        case 'home': {
          const recent = await this.api.views.listRecentDriveItems();
          if (token === this.loadToken) {
            this.homeRecent.set(recent.slice(0, 8));
          }
          rows = [];
          break;
        }
        case 'recent':
          rows = (await this.api.views.listRecentDriveItems()).map((item) => ({
            ...plain(item),
            group: recentGroup(item.modifiedAt, now),
          }));
          break;
        case 'starred':
          rows = (await this.api.views.listStarredDriveItems()).map(plain);
          break;
        case 'recycle':
          rows = (await this.api.recycleBin.listRecycleBin()).map((e) => ({
            ...plain(e.item),
            location: e.originalLocation,
          }));
          break;
        case 'search':
          rows = q.trim()
            ? (await this.api.views.searchDrive({ q, folderId: searchIn ?? undefined })).map(
                (r) => ({
                  ...plain(r.item),
                  location: r.location,
                  snippetHtml: snippetToHtml(r.snippet),
                }),
              )
            : [];
          break;
      }
      if (token !== this.loadToken) {
        return;
      }
      this.rows.set(rows);
      this.folder.set(folder);
      this.path.set(path);
      const ids = new Set(rows.map((r) => r.item.id));
      this.selection.update((sel) => new Set([...sel].filter((id) => ids.has(id))));
    } catch (err) {
      if (token === this.loadToken) {
        this.rows.set([]);
        this.loadError.set(
          mode === 'folder'
            ? 'Beacon Drive can’t open this folder. It may have been moved or deleted.'
            : 'Beacon Drive couldn’t load this view.',
        );
        await this.actions.reportError(err, 'Beacon Drive couldn’t load this view.');
      }
    } finally {
      if (token === this.loadToken) {
        this.loading.set(false);
      }
    }
  }

  protected refresh(): void {
    this.store.notifyChanged();
  }

  // ---------- Navigation ----------

  protected goCrumb(crumb: Crumb): void {
    if (this.mode() !== 'folder') {
      return;
    }
    void this.router.navigate(crumb.id ? ['/folder', crumb.id] : ['/my-drive']);
  }

  protected canGoUp(): boolean {
    return this.mode() === 'folder' && this.folderId() !== null;
  }

  protected goUp(): void {
    if (!this.canGoUp()) {
      return;
    }
    const path = this.path();
    const parent = path.length >= 2 ? path[path.length - 2] : null;
    void this.router.navigate(parent ? ['/folder', parent.id] : ['/my-drive']);
  }

  protected submitSearch(): void {
    const q = this.searchText().trim();
    if (!q) {
      return;
    }
    const scope =
      this.mode() === 'folder'
        ? this.folderId()
        : this.mode() === 'search'
          ? this.searchFolderId()
          : null;
    void this.router.navigate(['/search'], { queryParams: { q, in: scope ?? undefined } });
  }

  protected open(item: DriveItemDto): void {
    if (this.isRecycle()) {
      this.actions.info('Restore the item to open it.');
      return;
    }
    this.actions.open(item);
  }

  // ---------- Selection ----------

  protected isSelected(id: string): boolean {
    return this.selection().has(id);
  }

  protected onRowMouseDown(event: MouseEvent, row: Row): void {
    if (this.renamingId() === row.item.id) {
      return;
    }
    const id = row.item.id;
    const ids = this.sortedRows().map((r) => r.item.id);
    if (event.shiftKey && this.anchorId) {
      const a = ids.indexOf(this.anchorId);
      const b = ids.indexOf(id);
      const [from, to] = a < b ? [a, b] : [b, a];
      this.selection.set(new Set(ids.slice(from, to + 1)));
    } else if (event.ctrlKey || event.metaKey) {
      this.selection.update((sel) => {
        const next = new Set(sel);
        if (next.has(id)) {
          next.delete(id);
        } else {
          next.add(id);
        }
        return next;
      });
      this.anchorId = id;
    } else if (
      !(event.button === 2 && this.isSelected(id)) &&
      !(event.button === 0 && this.isSelected(id) && this.selection().size > 1)
    ) {
      this.selection.set(new Set([id]));
      this.anchorId = id;
    }
    this.focusId.set(id);
  }

  /** A plain click on one of several selected rows narrows to it on release, so drags keep them all. */
  protected onRowClick(event: MouseEvent, row: Row): void {
    if (!event.shiftKey && !event.ctrlKey && !event.metaKey && this.selection().size > 1) {
      this.selection.set(new Set([row.item.id]));
      this.anchorId = row.item.id;
    }
  }

  protected onBackgroundMouseDown(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (event.button === 0 && !target.closest('[data-row], thead, .notice, button, input')) {
      this.selection.set(new Set());
    }
  }

  protected selectAll(): void {
    this.selection.set(new Set(this.sortedRows().map((r) => r.item.id)));
  }

  private invertSelection(): void {
    const sel = this.selection();
    this.selection.set(
      new Set(
        this.sortedRows()
          .map((r) => r.item.id)
          .filter((id) => !sel.has(id)),
      ),
    );
  }

  private moveFocus(step: number, extend: boolean): void {
    const ids = this.sortedRows().map((r) => r.item.id);
    if (ids.length === 0) {
      return;
    }
    const current = this.focusId() ? ids.indexOf(this.focusId() ?? '') : -1;
    const next = Math.max(0, Math.min(ids.length - 1, current < 0 ? 0 : current + step));
    const id = ids[next];
    this.focusId.set(id);
    if (extend && this.anchorId) {
      const a = ids.indexOf(this.anchorId);
      const [from, to] = a < next ? [a, next] : [next, a];
      this.selection.set(new Set(ids.slice(from, to + 1)));
    } else {
      this.selection.set(new Set([id]));
      this.anchorId = id;
    }
    this.listEl()
      ?.nativeElement.querySelector(`[data-row="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }

  // ---------- Keyboard ----------

  protected onKeydown(event: KeyboardEvent): void {
    if (isTyping(event.target) || this.renamingId() || this.picker() || this.newDocFormat()) {
      return;
    }
    const key = event.key;
    const ctrl = event.ctrlKey || event.metaKey;
    const single = this.single();
    if (key === 'F2' && single && !this.isRecycle()) {
      event.preventDefault();
      this.startRename(single);
    } else if (key === 'Delete' && this.selection().size > 0) {
      event.preventDefault();
      void this.deleteSelected();
    } else if (key === 'Enter' && event.altKey) {
      event.preventDefault();
      this.prefs.rightPane.set('details');
    } else if (key === 'Enter' && single) {
      event.preventDefault();
      this.open(single);
    } else if (ctrl && key.toLowerCase() === 'a') {
      event.preventDefault();
      this.selectAll();
    } else if (ctrl && event.shiftKey && key.toLowerCase() === 'n' && this.canCreate()) {
      event.preventDefault();
      void this.newFolder();
    } else if (ctrl && key.toLowerCase() === 'f') {
      event.preventDefault();
      document.getElementById('drive-search')?.focus();
    } else if (key === 'F5') {
      event.preventDefault();
      this.refresh();
    } else if (event.altKey && key === 'ArrowLeft') {
      event.preventDefault();
      this.nav.back();
    } else if (event.altKey && key === 'ArrowRight') {
      event.preventDefault();
      this.nav.forward();
    } else if ((event.altKey && key === 'ArrowUp') || key === 'Backspace') {
      event.preventDefault();
      this.goUp();
    } else if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      this.moveFocus(key === 'ArrowDown' ? 1 : -1, event.shiftKey);
    } else if (key === 'Escape') {
      this.selection.set(new Set());
    } else if (key.length === 1 && /\S/.test(key) && !ctrl && !event.altKey) {
      this.typeToFind(key);
    }
  }

  /** Typing letters jumps to the first name that starts with them, as in Explorer. */
  private typeToFind(key: string): void {
    if (this.typeAheadTimer) {
      clearTimeout(this.typeAheadTimer);
    }
    this.typeAhead += key.toLowerCase();
    this.typeAheadTimer = setTimeout(() => (this.typeAhead = ''), 800);
    const hit = this.sortedRows().find((r) => r.item.name.toLowerCase().startsWith(this.typeAhead));
    if (hit) {
      this.selection.set(new Set([hit.item.id]));
      this.anchorId = hit.item.id;
      this.focusId.set(hit.item.id);
    }
  }

  // ---------- Commands ----------

  protected chooseFiles(): void {
    this.fileInput().nativeElement.click();
  }

  protected filesChosen(input: HTMLInputElement): void {
    const files = Array.from(input.files ?? []);
    input.value = '';
    this.uploads.upload(files, this.targetFolderId(), this.targetFolderName());
  }

  protected async newFolder(): Promise<void> {
    const inFolder = this.mode() === 'folder';
    const siblings = inFolder
      ? this.rows().map((r) => r.item.name)
      : this.store.tree().map((n) => n.name);
    const created = await this.actions.newFolder(this.targetFolderId(), siblings);
    if (!created) {
      return;
    }
    if (!inFolder) {
      await this.router.navigate(['/my-drive']);
      return;
    }
    // Shown at once and put straight into rename, as Explorer does with "New folder".
    this.rows.update((rows) => [
      ...rows,
      { item: created, location: '', snippetHtml: '', group: '' },
    ]);
    this.selection.set(new Set([created.id]));
    this.startRename(created);
  }

  protected startRename(item: DriveItemDto): void {
    this.renameValue.set(item.name);
    this.renamingId.set(item.id);
  }

  protected renameSelected(): void {
    const one = this.single();
    if (one) {
      this.startRename(one);
    }
  }

  protected renameSelectLength(item: DriveItemDto): number {
    return baseNameLength(item.name, item.kind === 'folder');
  }

  protected async commitRename(item: DriveItemDto): Promise<void> {
    if (this.renamingId() !== item.id) {
      return;
    }
    const value = this.renameValue();
    this.renamingId.set(null);
    if (value.trim() === item.name || value.trim() === '') {
      return;
    }
    const problem = nameProblem(value);
    if (problem) {
      this.actions.error(problem);
      return;
    }
    const updated = await this.actions.rename(item, value);
    if (updated) {
      this.rows.update((rows) =>
        rows.map((r) => (r.item.id === item.id ? { ...r, item: updated } : r)),
      );
    }
  }

  protected cancelRename(): void {
    this.renamingId.set(null);
  }

  protected async deleteSelected(): Promise<void> {
    const items = this.selectedItems();
    if (items.length === 0) {
      return;
    }
    if (this.isRecycle()) {
      this.actions.purge(items);
      return;
    }
    if (await this.actions.delete(items)) {
      this.selection.set(new Set());
    }
  }

  protected openPicker(op: 'move' | 'copy'): void {
    const items = this.selectedItems();
    if (items.length > 0) {
      this.picker.set({ op, items });
    }
  }

  protected async picked(pick: FolderPick): Promise<void> {
    const request = this.picker();
    this.picker.set(null);
    if (!request) {
      return;
    }
    if (request.op === 'move') {
      await this.actions.move(request.items, pick.id, pick.name);
    } else {
      await this.actions.copy(request.items, pick.id, pick.name);
    }
  }

  protected askAbout(): void {
    this.prefs.rightPane.set('ask');
  }

  // ---------- Context menus ----------

  protected onRowContextMenu(event: MouseEvent, row: Row): void {
    event.preventDefault();
    event.stopPropagation();
    if (!this.isSelected(row.item.id)) {
      this.selection.set(new Set([row.item.id]));
      this.anchorId = row.item.id;
    }
    this.contextItems.set(this.isRecycle() ? this.recycleMenu() : this.itemMenu());
    this.contextMenu().show(event);
  }

  protected onBackgroundContextMenu(event: MouseEvent): void {
    event.preventDefault();
    this.selection.set(new Set());
    this.contextItems.set(this.backgroundMenu());
    this.contextMenu().show(event);
  }

  private itemMenu(): MenuItem[] {
    const items = this.selectedItems();
    const one = items.length === 1 ? items[0] : null;
    const isFolder = one?.kind === 'folder';
    const allStarred = items.every((i) => i.starred);
    const menu: MenuItem[] = [];
    if (one) {
      menu.push({
        label: 'Open',
        icon: 'bi bi-box-arrow-up-right',
        styleClass: 'strong',
        command: () => this.open(one),
      });
      if (this.actions.canEdit(one)) {
        menu.push({
          label: 'Edit',
          icon: 'bi bi-pencil-square',
          command: () => this.actions.edit(one),
        });
      }
    }
    if (this.mode() === 'search' || this.mode() === 'recent' || this.mode() === 'starred') {
      if (one?.parentId !== undefined && one) {
        menu.push({
          label: 'Open file location',
          icon: 'bi bi-folder2-open',
          command: () =>
            void this.router.navigate(one.parentId ? ['/folder', one.parentId] : ['/my-drive']),
        });
      }
    }
    menu.push(
      {
        label: allStarred ? 'Remove from Starred' : 'Add to Starred',
        icon: allStarred ? 'bi bi-star-fill' : 'bi bi-star',
        command: () => void this.actions.toggleStar(items),
      },
      { separator: true },
      {
        label: 'Download',
        icon: 'bi bi-download',
        disabled: items.every((i) => i.kind === 'folder'),
        command: () => this.actions.download(items),
      },
      {
        label: 'Rename',
        icon: 'bi bi-input-cursor-text',
        disabled: !one,
        command: () => one && this.startRename(one),
      },
      { label: 'Copy to…', icon: 'bi bi-copy', command: () => this.openPicker('copy') },
      { label: 'Move to…', icon: 'bi bi-folder-symlink', command: () => this.openPicker('move') },
      {
        label: 'Delete',
        icon: 'bi bi-trash3',
        styleClass: 'danger',
        command: () => void this.deleteSelected(),
      },
    );
    if (this.settings().aiEnabled) {
      menu.push(
        { separator: true },
        {
          label: `Ask Beacon about ${items.length > 1 ? 'these files' : isFolder ? 'this folder' : 'this file'}`,
          icon: 'bi bi-stars primary-color',
          command: () => this.askAbout(),
        },
      );
    }
    menu.push(
      { separator: true },
      {
        label: 'Properties',
        icon: 'bi bi-info-circle',
        command: () => this.prefs.rightPane.set('details'),
      },
    );
    return menu;
  }

  private recycleMenu(): MenuItem[] {
    const items = this.selectedItems();
    return [
      {
        label: 'Restore',
        icon: 'bi bi-arrow-counterclockwise',
        command: () => void this.actions.restore(items),
      },
      { separator: true },
      {
        label: 'Delete permanently',
        icon: 'bi bi-x-octagon',
        styleClass: 'danger',
        command: () => this.actions.purge(items),
      },
    ];
  }

  private backgroundMenu(): MenuItem[] {
    const menu: MenuItem[] = [
      { label: 'View', icon: 'bi bi-grid-3x3-gap', items: this.viewMenu() },
      { label: 'Sort by', icon: 'bi bi-arrow-down-up', items: this.sortMenu() },
      { label: 'Refresh', icon: 'bi bi-arrow-clockwise', command: () => this.refresh() },
    ];
    if (this.canCreate()) {
      menu.push(
        { separator: true },
        { label: 'New folder', icon: 'bi bi-folder-plus', command: () => void this.newFolder() },
        {
          label: 'New Markdown document',
          icon: 'bi bi-markdown',
          command: () => this.newDocFormat.set('md'),
        },
        {
          label: 'New text document',
          icon: 'bi bi-file-earmark-text',
          command: () => this.newDocFormat.set('txt'),
        },
        { label: 'Upload files…', icon: 'bi bi-upload', command: () => this.chooseFiles() },
      );
    }
    if (this.isRecycle() && this.rows().length > 0) {
      menu.push(
        { separator: true },
        {
          label: 'Empty Recycle Bin',
          icon: 'bi bi-trash3',
          styleClass: 'danger',
          command: () => this.actions.emptyRecycleBin(this.rows().length),
        },
      );
    }
    return menu;
  }

  // ---------- Drag and drop ----------

  protected canDrag(): boolean {
    return !this.isRecycle() && this.renamingId() === null;
  }

  protected onDragStart(event: DragEvent, row: Row): void {
    if (!this.isSelected(row.item.id)) {
      this.selection.set(new Set([row.item.id]));
    }
    this.drag.start(event, this.selectedItems());
  }

  protected onRowDragOver(event: DragEvent, row: Row): void {
    if (row.item.kind !== 'folder' || this.isRecycle()) {
      return;
    }
    if (this.drag.accepts(event, row.item.id)) {
      event.preventDefault();
      event.stopPropagation();
      this.dropTargetId.set(row.item.id);
    }
  }

  protected onRowDragLeave(row: Row): void {
    if (this.dropTargetId() === row.item.id) {
      this.dropTargetId.set(null);
    }
  }

  protected onRowDrop(event: DragEvent, row: Row): void {
    if (row.item.kind !== 'folder' || this.isRecycle()) {
      return;
    }
    event.stopPropagation();
    this.dropTargetId.set(null);
    this.endDesktopDrag();
    this.drag.drop(event, row.item.id, row.item.name);
  }

  protected onCrumbDragOver(event: DragEvent, crumb: Crumb): void {
    if (this.mode() === 'folder' && this.drag.accepts(event, crumb.id)) {
      event.preventDefault();
      this.dropTargetId.set(`crumb:${crumb.id ?? 'root'}`);
    }
  }

  protected onCrumbDrop(event: DragEvent, crumb: Crumb): void {
    this.dropTargetId.set(null);
    this.drag.drop(event, crumb.id, crumb.name);
  }

  protected onContentDragEnter(event: DragEvent): void {
    if (this.canCreate() && event.dataTransfer?.types.includes('Files')) {
      this.desktopDragDepth++;
      this.desktopDrag.set(true);
    }
  }

  protected onContentDragOver(event: DragEvent): void {
    if (this.canCreate() && event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  }

  protected onContentDragLeave(): void {
    if (this.desktopDragDepth > 0 && --this.desktopDragDepth === 0) {
      this.desktopDrag.set(false);
    }
  }

  protected onContentDrop(event: DragEvent): void {
    this.endDesktopDrag();
    const files = event.dataTransfer?.files;
    if (this.canCreate() && files && files.length > 0) {
      event.preventDefault();
      this.uploads.upload(Array.from(files), this.targetFolderId(), this.targetFolderName());
    }
  }

  private endDesktopDrag(): void {
    this.desktopDragDepth = 0;
    this.desktopDrag.set(false);
  }

  protected onDragEnd(): void {
    this.drag.end();
    this.dropTargetId.set(null);
  }

  // ---------- Status bar ----------

  protected statusCount(): string {
    return this.mode() === 'home' ? '' : plural(this.rows().length, 'item');
  }

  protected statusSelection(): string {
    const count = this.selection().size;
    if (count === 0) {
      return '';
    }
    const size = this.selectionSize();
    return `${plural(count, 'item')} selected${size > 0 ? `  ${formatSize(size)}` : ''}`;
  }
}
