// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Queryable } from '../db/pool.js';
import type { Activity } from '../domain/DriveItem.js';

export interface NewActivity {
  itemId: string | null;
  itemName: string;
  action: string;
  actorId: string;
  actorName: string;
  detail: string | null;
}

interface ActivityRow {
  id: string;
  item_id: string | null;
  item_name: string;
  action: string;
  actor_id: string;
  actor_name: string;
  detail: string | null;
  created_at: Date;
}

export class ActivityRepository {
  public constructor(private readonly db: Queryable) {}

  public async insert(activity: NewActivity): Promise<void> {
    await this.db.query(
      `INSERT INTO drive_activity (item_id, item_name, action, actor_id, actor_name, detail)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        activity.itemId,
        activity.itemName,
        activity.action,
        activity.actorId,
        activity.actorName,
        activity.detail,
      ],
    );
  }

  public async listForItem(itemId: string, limit: number): Promise<Activity[]> {
    const res = await this.db.query<ActivityRow>(
      `SELECT id, item_id, item_name, action, actor_id, actor_name, detail, created_at
       FROM drive_activity WHERE item_id = $1 ORDER BY created_at DESC, id DESC LIMIT $2`,
      [itemId, limit],
    );
    return res.rows.map((r) => ({
      id: r.id,
      itemId: r.item_id,
      itemName: r.item_name,
      action: r.action,
      actor: { id: r.actor_id, displayName: r.actor_name },
      detail: r.detail,
      createdAt: r.created_at,
    }));
  }
}
