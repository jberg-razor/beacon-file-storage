// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { ButtonModule } from 'primeng/button';
import { TooltipModule } from 'primeng/tooltip';
import { filter, map } from 'rxjs';

import { formatSize } from '../../helpers/format';
import { DragService } from '../../services/drag.service';
import type { FolderTreeNode } from '../../services/drive-store.service';
import { DriveStore } from '../../services/drive-store.service';
import { PrefsService } from '../../services/prefs.service';
import { SessionService } from '../../services/session.service';

/** The BeaconAI sidebar: Quick access, the My Drive folder tree, Recycle Bin and storage. */
@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive, NgTemplateOutlet, ButtonModule, TooltipModule],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sidebar', role: 'navigation', 'aria-label': 'Beacon Drive' },
})
export class Sidebar {
  private readonly router = inject(Router);
  private readonly store = inject(DriveStore);
  private readonly session = inject(SessionService);
  protected readonly prefs = inject(PrefsService);
  protected readonly drag = inject(DragService);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e) => e instanceof NavigationEnd),
      map(() => this.router.url),
    ),
    { initialValue: this.router.url },
  );

  protected readonly tree = this.store.tree;
  protected readonly user = this.session.user;
  protected readonly initials = this.session.initials;
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly dropTarget = signal<string | null>(null);

  protected readonly activeFolderId = computed(
    () => /^\/folder\/([^/?#]+)/.exec(this.url())?.[1] ?? null,
  );
  protected readonly myDriveActive = computed(() => this.url().startsWith('/my-drive'));
  protected readonly storageUsed = computed(() => formatSize(this.session.storageUsedBytes()));
  protected readonly maxUpload = computed(() => {
    const max = this.session.settings().maxUploadBytes;
    return max > 0 ? formatSize(max) : null;
  });
  protected readonly logo = computed(() =>
    this.prefs.dark() ? 'logos/beacon-logo-simple-dark.svg' : 'logos/beacon-logo-simple-light.svg',
  );

  public constructor() {
    // Opening a folder anywhere reveals it in the tree, as Explorer's navigation pane does.
    effect(() => {
      const ancestors = this.store.ancestorsOf(this.activeFolderId()).slice(1);
      if (ancestors.length > 0) {
        this.expanded.update((set) => new Set([...set, ...ancestors]));
      }
    });
  }

  protected toggle(event: Event, id: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.expanded.update((set) => {
      const next = new Set(set);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  protected dragOver(event: DragEvent, folderId: string | null): void {
    if (this.drag.accepts(event, folderId)) {
      event.preventDefault();
      this.dropTarget.set(folderId ?? 'root');
    }
  }

  protected dragLeave(folderId: string | null): void {
    if (this.dropTarget() === (folderId ?? 'root')) {
      this.dropTarget.set(null);
    }
  }

  protected dropOn(event: DragEvent, node: FolderTreeNode | null): void {
    this.dropTarget.set(null);
    this.drag.drop(event, node?.id ?? null, node?.name ?? 'My Drive');
  }

  protected toggleDark(): void {
    this.prefs.dark.update((d) => !d);
  }
}
