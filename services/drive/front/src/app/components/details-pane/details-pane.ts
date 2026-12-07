// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ButtonModule } from 'primeng/button';
import { SelectModule } from 'primeng/select';
import { TooltipModule } from 'primeng/tooltip';

import type { DriveActivityDto, DriveItemDetailsDto, DriveItemDto, MarkingDto } from '../../api';
import { describeActivity } from '../../helpers/activity';
import { formatDate, formatSize, plural, typeLabel } from '../../helpers/format';
import { DriveApi } from '../../services/drive-api.service';
import { DriveStore } from '../../services/drive-store.service';
import { ItemActionsService } from '../../services/item-actions.service';
import { SessionService } from '../../services/session.service';
import { FileIcon } from '../file-icon/file-icon';

type Tab = 'details' | 'activity';

const INDEX_LABEL: Record<string, string> = {
  indexed: 'Searchable by Beacon',
  pending: 'Being indexed…',
  unsupported: 'Name search only',
  failed: 'Couldn’t read the text',
  none: 'Not indexed',
};

/** Explorer's details pane: the selected item's properties and activity, or a selection summary. */
@Component({
  selector: 'app-details-pane',
  imports: [NgTemplateOutlet, FormsModule, ButtonModule, SelectModule, TooltipModule, FileIcon],
  templateUrl: './details-pane.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'pane', role: 'complementary', 'aria-label': 'Details' },
})
export class DetailsPane {
  private readonly api = inject(DriveApi);
  private readonly store = inject(DriveStore);
  private readonly session = inject(SessionService);
  protected readonly actions = inject(ItemActionsService);

  public readonly items = input.required<DriveItemDto[]>();
  public readonly folder = input<DriveItemDto | null>(null);
  public readonly inRecycleBin = input(false);
  public readonly closed = output();
  public readonly askBeacon = output();
  public readonly renameRequested = output<DriveItemDto>();

  protected readonly tab = signal<Tab>('details');
  protected readonly details = signal<DriveItemDetailsDto | null>(null);
  protected readonly activity = signal<DriveActivityDto[] | null>(null);
  protected readonly aiEnabled = computed(() => this.session.settings().aiEnabled);
  protected readonly markingOptions = computed(() => [
    { label: 'None', value: null },
    ...this.session.settings().markings.map((m) => ({ label: m, value: m })),
  ]);

  /** The one item described: the single selection, or the open folder when nothing is selected. */
  protected readonly subject = computed(() => {
    const items = this.items();
    if (items.length === 1) {
      return items[0];
    }
    return items.length === 0 ? this.folder() : null;
  });
  protected readonly multiple = computed(() => this.items().length > 1);
  protected readonly totalSize = computed(() =>
    this.items().reduce((sum, i) => sum + (i.kind === 'file' ? i.sizeBytes : 0), 0),
  );

  protected readonly formatDate = formatDate;
  protected readonly formatSize = formatSize;
  protected readonly typeLabel = typeLabel;
  protected readonly plural = plural;
  protected readonly describeActivity = describeActivity;

  private loadToken = 0;

  public constructor() {
    effect(() => {
      const subject = this.subject();
      const tab = this.tab();
      this.store.changes();
      untracked(() => void this.load(subject, tab));
    });
  }

  private async load(subject: DriveItemDto | null, tab: Tab): Promise<void> {
    const token = ++this.loadToken;
    if (!subject) {
      this.details.set(null);
      this.activity.set(null);
      return;
    }
    if (this.details()?.item.id !== subject.id) {
      this.details.set(null);
      this.activity.set(null);
    }
    try {
      if (tab === 'activity') {
        const activity = await this.api.items.listDriveItemActivity({ id: subject.id });
        if (token === this.loadToken) {
          this.activity.set(activity);
        }
      } else if (!this.inRecycleBin()) {
        const details = await this.api.items.getDriveItem({ id: subject.id });
        if (token === this.loadToken) {
          this.details.set(details);
        }
      }
    } catch {
      // The pane stays on what the list already knows; the list reports real failures itself.
    }
  }

  protected location(): string {
    const path = this.details()?.path ?? [];
    return ['My Drive', ...path.slice(0, -1).map((p) => p.name)].join(' \\ ');
  }

  protected indexLabel(item: DriveItemDto): string {
    return INDEX_LABEL[item.indexStatus] ?? item.indexStatus;
  }

  protected changeMarking(item: DriveItemDto, marking: MarkingDto | null): void {
    if (marking !== item.marking) {
      void this.actions.setMarking(item, marking);
    }
  }
}
