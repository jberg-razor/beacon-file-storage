// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { computed, inject, Injectable, signal } from '@angular/core';

import type { CurrentUserDto, DriveSettingsDto } from '../api';
import { DriveApi } from './drive-api.service';

const DEFAULT_SETTINGS: DriveSettingsDto = {
  aiEnabled: false,
  maxUploadBytes: 0,
  blockedExtensions: [],
  recycleRetentionDays: 30,
  markings: ['CUI'],
  editableExtensions: ['md', 'txt'],
};

/** The signed-in user and the drive's settings, loaded once before the first route renders. */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly api = inject(DriveApi);
  private readonly current = signal<CurrentUserDto | null>(null);

  public readonly user = computed(() => this.current()?.user ?? null);
  public readonly settings = computed(() => this.current()?.settings ?? DEFAULT_SETTINGS);
  public readonly storageUsedBytes = computed(() => this.current()?.storageUsedBytes ?? 0);
  public readonly initials = computed(() => {
    const name = this.user()?.displayName ?? '';
    const parts = name.split(/\s+/).filter(Boolean);
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('');
  });

  /** Also starts the session: the server sets its cookie on this first call. */
  public async load(): Promise<void> {
    this.current.set(await this.api.me.getCurrentUser());
  }

  public isEditable(extension: string): boolean {
    return this.settings().editableExtensions.includes(extension.toLowerCase());
  }
}
