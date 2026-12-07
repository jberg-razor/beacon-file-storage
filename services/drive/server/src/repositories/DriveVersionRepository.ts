// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Queryable } from '../db/pool.js';
import type { DriveVersion } from '../domain/DriveItem.js';

interface VersionRow {
  id: string;
  item_id: string;
  version: number;
  object_key: string;
  size_bytes: string;
  mime_type: string | null;
  created_at: Date;
  created_by: string;
  created_by_name: string;
}

const SELECT_VERSION = `
  SELECT v.id, v.item_id, v.version, v.object_key, v.size_bytes, v.mime_type, v.created_at,
         v.created_by, u.display_name AS created_by_name
  FROM drive_version v JOIN drive_user u ON u.id = v.created_by`;

function toVersion(row: VersionRow): DriveVersion {
  return {
    id: row.id,
    itemId: row.item_id,
    version: row.version,
    objectKey: row.object_key,
    sizeBytes: Number(row.size_bytes),
    mimeType: row.mime_type,
    createdAt: row.created_at,
    createdBy: { id: row.created_by, displayName: row.created_by_name },
  };
}

export interface NewVersion {
  id: string;
  itemId: string;
  version: number;
  objectKey: string;
  sizeBytes: number;
  mimeType: string | null;
  actorId: string;
}

export class DriveVersionRepository {
  public constructor(private readonly db: Queryable) {}

  public async insert(version: NewVersion, db: Queryable = this.db): Promise<void> {
    await db.query(
      `INSERT INTO drive_version (id, item_id, version, object_key, size_bytes, mime_type, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        version.id,
        version.itemId,
        version.version,
        version.objectKey,
        version.sizeBytes,
        version.mimeType,
        version.actorId,
      ],
    );
  }

  /** Newest first. */
  public async list(itemId: string): Promise<DriveVersion[]> {
    const res = await this.db.query<VersionRow>(
      `${SELECT_VERSION} WHERE v.item_id = $1 ORDER BY v.version DESC`,
      [itemId],
    );
    return res.rows.map(toVersion);
  }

  public async find(itemId: string, version: number): Promise<DriveVersion | null> {
    const res = await this.db.query<VersionRow>(
      `${SELECT_VERSION} WHERE v.item_id = $1 AND v.version = $2`,
      [itemId, version],
    );
    const row = res.rows[0];
    return row ? toVersion(row) : null;
  }

  public async findById(itemId: string, versionId: string): Promise<DriveVersion | null> {
    const res = await this.db.query<VersionRow>(
      `${SELECT_VERSION} WHERE v.item_id = $1 AND v.id = $2`,
      [itemId, versionId],
    );
    const row = res.rows[0];
    return row ? toVersion(row) : null;
  }
}
