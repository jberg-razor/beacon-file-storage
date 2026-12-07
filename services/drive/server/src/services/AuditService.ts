// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { User } from '../auth/User.js';
import { getLogger } from '../logger.js';
import type { ActivityRepository } from '../repositories/ActivityRepository.js';

const logger = getLogger(import.meta.url);

/** What happened to an item, as shown on its Activity tab. */
export type DriveAction =
  | 'create'
  | 'upload'
  | 'new-version'
  | 'rename'
  | 'move'
  | 'mark'
  | 'copy'
  | 'delete'
  | 'restore'
  | 'restore-version'
  | 'purge'
  | 'view'
  | 'download'
  | 'edit'
  | 'ask';

export interface AuditTarget {
  id: string | null;
  name: string;
}

/**
 * Records every mutation and sensitive read: a log line for operators, and an activity row
 * for the item's Activity tab. Call it from services after the change succeeds, never controllers.
 */
export class AuditService {
  public constructor(private readonly activity: ActivityRepository) {}

  public async record(
    action: DriveAction,
    target: AuditTarget,
    user: User,
    detail: string | null = null,
  ): Promise<void> {
    logger.info(
      { audit: true, action, type: 'drive-item', id: target.id, userId: user.id },
      'drive audit event',
    );
    await this.activity.insert({
      itemId: target.id,
      itemName: target.name,
      action,
      actorId: user.id,
      actorName: user.displayName,
      detail,
    });
  }
}
