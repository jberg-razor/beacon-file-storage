// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { NgTemplateOutlet } from '@angular/common';
import type { OnInit } from '@angular/core';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ButtonModule } from 'primeng/button';
import { DialogModule } from 'primeng/dialog';

import type { DriveItemDto } from '../../api';
import { plural } from '../../helpers/format';
import { DriveStore } from '../../services/drive-store.service';

export interface FolderPick {
  id: string | null;
  name: string;
}

/** "Move to" / "Copy to": the keyboard-friendly alternative to dragging onto a folder. */
@Component({
  selector: 'app-folder-picker-dialog',
  imports: [NgTemplateOutlet, ButtonModule, DialogModule],
  templateUrl: './folder-picker-dialog.html',
  styleUrl: './folder-picker-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FolderPickerDialog implements OnInit {
  private readonly store = inject(DriveStore);

  public readonly operation = input.required<'move' | 'copy'>();
  public readonly items = input.required<DriveItemDto[]>();
  public readonly startFolderId = input<string | null>(null);
  public readonly picked = output<FolderPick>();
  public readonly cancelled = output();

  protected readonly visible = signal(true);
  protected readonly chosen = signal<string | null>(null);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly tree = this.store.tree;

  protected readonly header = computed(() => {
    const items = this.items();
    const what = items.length === 1 ? `“${items[0].name}”` : plural(items.length, 'item');
    return `${this.operation() === 'move' ? 'Move' : 'Copy'} ${what} to…`;
  });

  /** A folder can't go inside itself, or into one of its own subfolders. */
  private readonly blocked = computed(() => {
    const ids = new Set(
      this.items()
        .filter((i) => i.kind === 'folder')
        .map((i) => i.id),
    );
    const out = new Set<string>();
    for (const folder of this.store.folders()) {
      if (this.store.ancestorsOf(folder.id).some((a) => ids.has(a))) {
        out.add(folder.id);
      }
    }
    return out;
  });

  protected readonly chosenName = computed(() => {
    const id = this.chosen();
    return id ? (this.store.folderById().get(id)?.name ?? 'folder') : 'My Drive';
  });

  protected readonly canConfirm = computed(() => {
    const id = this.chosen();
    if (id !== null && this.blocked().has(id)) {
      return false;
    }
    // Moving into the folder the items are already in changes nothing.
    return this.operation() === 'copy' || this.items().some((i) => i.parentId !== id);
  });

  public ngOnInit(): void {
    const start = this.startFolderId();
    this.chosen.set(start);
    this.expanded.set(new Set(this.store.ancestorsOf(start)));
  }

  protected isBlocked(id: string): boolean {
    return this.blocked().has(id);
  }

  protected toggle(event: Event, id: string): void {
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

  protected confirm(): void {
    if (this.canConfirm()) {
      this.visible.set(false);
      this.picked.emit({ id: this.chosen(), name: this.chosenName() });
    }
  }

  protected cancel(): void {
    this.visible.set(false);
    this.cancelled.emit();
  }
}
