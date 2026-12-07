// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Queryable } from '../db/pool.js';
import type {
  DriveItem,
  FolderNode,
  FolderStats,
  IndexStatus,
  ItemKind,
  Marking,
  PathSegment,
  SearchHit,
} from '../domain/DriveItem.js';

interface ItemRow {
  id: string;
  owner_id: string;
  parent_id: string | null;
  kind: ItemKind;
  name: string;
  extension: string;
  mime_type: string | null;
  size_bytes: string;
  current_version: number;
  marking: Marking | null;
  created_at: Date;
  created_by: string;
  created_by_name: string;
  modified_at: Date;
  modified_by: string;
  modified_by_name: string;
  index_status: IndexStatus;
  deleted_at: Date | null;
  deletion_id: string | null;
  deleted_root: boolean;
  starred: boolean;
}

/** The viewer is always `$1`, so every query can join that user's stars. */
const SELECT_ITEM = `
  SELECT i.id, i.owner_id, i.parent_id, i.kind, i.name, i.extension, i.mime_type, i.size_bytes,
         i.current_version, i.marking, i.created_at, i.created_by, cu.display_name AS created_by_name,
         i.modified_at, i.modified_by, mu.display_name AS modified_by_name, i.index_status,
         i.deleted_at, i.deletion_id, i.deleted_root, (s.item_id IS NOT NULL) AS starred
  FROM drive_item i
  JOIN drive_user cu ON cu.id = i.created_by
  JOIN drive_user mu ON mu.id = i.modified_by
  LEFT JOIN drive_star s ON s.item_id = i.id AND s.user_id = $1`;

/** Folders first, then by name the way Explorer sorts. */
const ORDER_FOR_LISTING = `ORDER BY (i.kind = 'folder') DESC, lower(i.name)`;

/** Recursive CTE `subtree(id)` of a folder and everything under it, live or not. */
const SUBTREE_CTE = `
  WITH RECURSIVE subtree AS (
    SELECT id FROM drive_item WHERE id = $2 AND owner_id = $1
    UNION ALL
    SELECT c.id FROM drive_item c JOIN subtree p ON c.parent_id = p.id
  )`;

/** Highlight markers for search snippets. Rare characters, so they never collide with text. */
export const HIT_START = '⟦';
export const HIT_END = '⟧';

function toItem(row: ItemRow): DriveItem {
  return {
    id: row.id,
    ownerId: row.owner_id,
    parentId: row.parent_id,
    kind: row.kind,
    name: row.name,
    extension: row.extension,
    mimeType: row.mime_type,
    sizeBytes: Number(row.size_bytes),
    version: row.current_version,
    marking: row.marking,
    starred: row.starred,
    createdAt: row.created_at,
    createdBy: { id: row.created_by, displayName: row.created_by_name },
    modifiedAt: row.modified_at,
    modifiedBy: { id: row.modified_by, displayName: row.modified_by_name },
    indexStatus: row.index_status,
    deletedAt: row.deleted_at,
    deletionId: row.deletion_id,
    deletedRoot: row.deleted_root,
  };
}

export interface NewItem {
  id: string;
  ownerId: string;
  parentId: string | null;
  kind: ItemKind;
  name: string;
  extension: string;
  mimeType: string | null;
  sizeBytes: number;
  version: number;
  marking: Marking | null;
  actorId: string;
  indexStatus: IndexStatus;
}

export interface ItemPatch {
  name?: string;
  extension?: string;
  parentId?: string | null;
  marking?: Marking | null;
  mimeType?: string | null;
  sizeBytes?: number;
  version?: number;
  indexStatus?: IndexStatus;
  /** Who changed it; also bumps the modified time. Omit for system updates such as indexing. */
  modifiedBy?: string;
}

const PATCH_COLUMNS: Record<Exclude<keyof ItemPatch, 'modifiedBy'>, string> = {
  name: 'name',
  extension: 'extension',
  parentId: 'parent_id',
  marking: 'marking',
  mimeType: 'mime_type',
  sizeBytes: 'size_bytes',
  version: 'current_version',
  indexStatus: 'index_status',
};

export type TermMatch = 'all' | 'any';

export interface TextSearch {
  query: string;
  match: TermMatch;
  /** Limit to this folder's subtree. */
  folderId?: string;
  /** Limit to these items, and the subtrees of any folders among them. */
  itemIds?: string[];
  limit: number;
  /** Words around each hit in the snippet; Ask Beacon wants more context than the result list. */
  snippetWords: number;
}

export class DriveItemRepository {
  public constructor(private readonly db: Queryable) {}

  public async findById(
    viewerId: string,
    id: string,
    opts: { includeDeleted?: boolean } = {},
    db: Queryable = this.db,
  ): Promise<DriveItem | null> {
    const deleted = opts.includeDeleted ? '' : 'AND i.deleted_at IS NULL';
    const res = await db.query<ItemRow>(
      `${SELECT_ITEM} WHERE i.id = $2 AND i.owner_id = $1 ${deleted}`,
      [viewerId, id],
    );
    const row = res.rows[0];
    return row ? toItem(row) : null;
  }

  public async findByIds(viewerId: string, ids: string[]): Promise<DriveItem[]> {
    if (ids.length === 0) {
      return [];
    }
    const res = await this.db.query<ItemRow>(
      `${SELECT_ITEM} WHERE i.id = ANY($2::uuid[]) AND i.owner_id = $1 AND i.deleted_at IS NULL`,
      [viewerId, ids],
    );
    return res.rows.map(toItem);
  }

  public async listChildren(viewerId: string, parentId: string | null): Promise<DriveItem[]> {
    const res = await this.db.query<ItemRow>(
      `${SELECT_ITEM}
       WHERE i.owner_id = $1 AND i.parent_id IS NOT DISTINCT FROM $2 AND i.deleted_at IS NULL
       ${ORDER_FOR_LISTING}`,
      [viewerId, parentId],
    );
    return res.rows.map(toItem);
  }

  public async findLiveByName(
    viewerId: string,
    parentId: string | null,
    name: string,
    db: Queryable = this.db,
  ): Promise<DriveItem | null> {
    const res = await db.query<ItemRow>(
      `${SELECT_ITEM}
       WHERE i.owner_id = $1 AND i.parent_id IS NOT DISTINCT FROM $2 AND lower(i.name) = lower($3)
         AND i.deleted_at IS NULL`,
      [viewerId, parentId, name],
    );
    const row = res.rows[0];
    return row ? toItem(row) : null;
  }

  public async liveNamesIn(
    viewerId: string,
    parentId: string | null,
    db: Queryable = this.db,
  ): Promise<string[]> {
    const res = await db.query<{ name: string }>(
      `SELECT name FROM drive_item
       WHERE owner_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND deleted_at IS NULL`,
      [viewerId, parentId],
    );
    return res.rows.map((r) => r.name);
  }

  public async insert(item: NewItem, db: Queryable = this.db): Promise<void> {
    await db.query(
      `INSERT INTO drive_item (id, owner_id, parent_id, kind, name, extension, mime_type, size_bytes,
         current_version, marking, created_by, modified_by, index_status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $11, $12)`,
      [
        item.id,
        item.ownerId,
        item.parentId,
        item.kind,
        item.name,
        item.extension,
        item.mimeType,
        item.sizeBytes,
        item.version,
        item.marking,
        item.actorId,
        item.indexStatus,
      ],
    );
  }

  public async update(id: string, patch: ItemPatch, db: Queryable = this.db): Promise<void> {
    const sets: string[] = [];
    const values: unknown[] = [id];
    for (const [key, column] of Object.entries(PATCH_COLUMNS)) {
      const value = patch[key as keyof typeof PATCH_COLUMNS];
      if (value !== undefined) {
        values.push(value);
        sets.push(`${column} = $${values.length}`);
      }
    }
    if (patch.modifiedBy !== undefined) {
      values.push(patch.modifiedBy);
      sets.push(`modified_by = $${values.length}`, 'modified_at = now()');
    }
    if (sets.length === 0) {
      return;
    }
    await db.query(`UPDATE drive_item SET ${sets.join(', ')} WHERE id = $1`, values);
  }

  /** Stores extracted text; it is capped so the generated search vector stays under its limit. */
  public async setContentText(id: string, text: string | null, status: IndexStatus): Promise<void> {
    await this.db.query(
      'UPDATE drive_item SET content_text = $2, index_status = $3 WHERE id = $1',
      [id, text, status],
    );
  }

  public async getContentText(viewerId: string, id: string): Promise<string | null> {
    const res = await this.db.query<{ content_text: string | null }>(
      'SELECT content_text FROM drive_item WHERE id = $2 AND owner_id = $1',
      [viewerId, id],
    );
    return res.rows[0]?.content_text ?? null;
  }

  /** The item and its ancestors, root first. */
  public async path(viewerId: string, id: string): Promise<PathSegment[]> {
    const res = await this.db.query<{ id: string; name: string; depth: number }>(
      `WITH RECURSIVE up AS (
         SELECT id, name, parent_id, 0 AS depth FROM drive_item WHERE id = $2 AND owner_id = $1
         UNION ALL
         SELECT p.id, p.name, p.parent_id, up.depth + 1
         FROM drive_item p JOIN up ON up.parent_id = p.id
       )
       SELECT id, name, depth FROM up ORDER BY depth DESC`,
      [viewerId, id],
    );
    return res.rows.map((r) => ({ id: r.id, name: r.name }));
  }

  /** True when `candidateId` is `folderId` itself or lies anywhere under it. */
  public async isInSubtree(
    viewerId: string,
    folderId: string,
    candidateId: string,
  ): Promise<boolean> {
    const res = await this.db.query<{ found: boolean }>(
      `${SUBTREE_CTE} SELECT EXISTS (SELECT 1 FROM subtree WHERE id = $3) AS found`,
      [viewerId, folderId, candidateId],
    );
    return res.rows[0]?.found ?? false;
  }

  /** Moves a live item and every live item under it to the Recycle Bin as one deletion. */
  public async markSubtreeDeleted(
    viewerId: string,
    rootId: string,
    deletionId: string,
    actorId: string,
    db: Queryable = this.db,
  ): Promise<void> {
    await db.query(
      `${SUBTREE_CTE}
       UPDATE drive_item SET deleted_at = now(), deleted_by = $4, deletion_id = $3,
         deleted_root = (id = $2)
       WHERE id IN (SELECT id FROM subtree) AND deleted_at IS NULL`,
      [viewerId, rootId, deletionId, actorId],
    );
  }

  /** Brings back everything removed by one deletion, optionally renaming or re-parenting its root. */
  public async restoreDeletion(
    deletionId: string,
    root: { id: string; name: string; parentId: string | null },
    db: Queryable = this.db,
  ): Promise<void> {
    await db.query(
      `UPDATE drive_item SET deleted_at = NULL, deleted_by = NULL, deletion_id = NULL,
         deleted_root = false,
         name = CASE WHEN id = $2 THEN $3 ELSE name END,
         parent_id = CASE WHEN id = $2 THEN $4::uuid ELSE parent_id END
       WHERE deletion_id = $1`,
      [deletionId, root.id, root.name, root.parentId],
    );
  }

  public async listRecycleBin(viewerId: string): Promise<DriveItem[]> {
    const res = await this.db.query<ItemRow>(
      `${SELECT_ITEM} WHERE i.owner_id = $1 AND i.deleted_root ORDER BY i.deleted_at DESC`,
      [viewerId],
    );
    return res.rows.map(toItem);
  }

  /** Recycle Bin entries deleted before `cutoff`, across every owner. */
  public async expiredDeletions(cutoff: Date): Promise<{ ownerId: string; itemId: string }[]> {
    const res = await this.db.query<{ owner_id: string; id: string }>(
      'SELECT owner_id, id FROM drive_item WHERE deleted_root AND deleted_at < $1',
      [cutoff],
    );
    return res.rows.map((r) => ({ ownerId: r.owner_id, itemId: r.id }));
  }

  /** Every stored object under the item, so the caller can delete the bytes after the rows. */
  public async objectKeysInSubtree(
    viewerId: string,
    id: string,
    db: Queryable = this.db,
  ): Promise<string[]> {
    const res = await db.query<{ object_key: string }>(
      `${SUBTREE_CTE} SELECT v.object_key FROM drive_version v WHERE v.item_id IN (SELECT id FROM subtree)`,
      [viewerId, id],
    );
    return res.rows.map((r) => r.object_key);
  }

  /** Deletes the item and everything under it, in any state, in one statement. */
  public async purgeSubtree(viewerId: string, id: string, db: Queryable = this.db): Promise<void> {
    await db.query(`${SUBTREE_CTE} DELETE FROM drive_item WHERE id IN (SELECT id FROM subtree)`, [
      viewerId,
      id,
    ]);
  }

  /** Files the viewer changed or opened most recently. */
  public async recent(viewerId: string, limit: number): Promise<DriveItem[]> {
    const res = await this.db.query<ItemRow>(
      `${SELECT_ITEM}
       LEFT JOIN (
         SELECT item_id, max(created_at) AS opened_at FROM drive_activity
         WHERE actor_id = $1 AND action IN ('view', 'download') GROUP BY item_id
       ) o ON o.item_id = i.id
       WHERE i.owner_id = $1 AND i.kind = 'file' AND i.deleted_at IS NULL
       ORDER BY greatest(i.modified_at, coalesce(o.opened_at, i.modified_at)) DESC
       LIMIT $2`,
      [viewerId, limit],
    );
    return res.rows.map(toItem);
  }

  public async starred(viewerId: string): Promise<DriveItem[]> {
    const res = await this.db.query<ItemRow>(
      `${SELECT_ITEM}
       WHERE i.owner_id = $1 AND s.item_id IS NOT NULL AND i.deleted_at IS NULL
       ${ORDER_FOR_LISTING}`,
      [viewerId],
    );
    return res.rows.map(toItem);
  }

  public async setStar(userId: string, itemId: string, starred: boolean): Promise<void> {
    if (starred) {
      await this.db.query(
        'INSERT INTO drive_star (user_id, item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [userId, itemId],
      );
    } else {
      await this.db.query('DELETE FROM drive_star WHERE user_id = $1 AND item_id = $2', [
        userId,
        itemId,
      ]);
    }
  }

  public async folders(viewerId: string): Promise<FolderNode[]> {
    const res = await this.db.query<{ id: string; parent_id: string | null; name: string }>(
      `SELECT id, parent_id, name FROM drive_item
       WHERE owner_id = $1 AND kind = 'folder' AND deleted_at IS NULL ORDER BY lower(name)`,
      [viewerId],
    );
    return res.rows.map((r) => ({ id: r.id, parentId: r.parent_id, name: r.name }));
  }

  public async folderStats(viewerId: string, folderId: string): Promise<FolderStats> {
    const res = await this.db.query<{ files: string; folders: string; bytes: string | null }>(
      `${SUBTREE_CTE}
       SELECT count(*) FILTER (WHERE kind = 'file') AS files,
              count(*) FILTER (WHERE kind = 'folder' AND id <> $2) AS folders,
              sum(size_bytes) FILTER (WHERE kind = 'file') AS bytes
       FROM drive_item WHERE id IN (SELECT id FROM subtree) AND deleted_at IS NULL`,
      [viewerId, folderId],
    );
    const row = res.rows[0];
    return {
      fileCount: Number(row?.files ?? 0),
      folderCount: Number(row?.folders ?? 0),
      totalBytes: Number(row?.bytes ?? 0),
    };
  }

  /** Bytes stored for the owner, every version and the Recycle Bin included. */
  public async storageUsed(ownerId: string): Promise<number> {
    const res = await this.db.query<{ bytes: string | null }>(
      `SELECT sum(v.size_bytes) AS bytes FROM drive_version v
       JOIN drive_item i ON i.id = v.item_id WHERE i.owner_id = $1`,
      [ownerId],
    );
    return Number(res.rows[0]?.bytes ?? 0);
  }

  /** Full-text and name search over live items; each word may be a prefix. */
  public async search(viewerId: string, search: TextSearch): Promise<SearchHit[]> {
    const scope = search.folderId ?? null;
    const ids = search.itemIds ?? null;
    const headline =
      `StartSel=${HIT_START}, StopSel=${HIT_END}, MaxFragments=3, ` +
      `MaxWords=${search.snippetWords}, MinWords=${Math.ceil(search.snippetWords / 3)}, FragmentDelimiter=" … "`;
    const res = await this.db.query<ItemRow & { snippet: string | null }>(
      `WITH RECURSIVE
       roots AS (
         SELECT unnest(CASE WHEN $3::uuid IS NULL THEN $4::uuid[] ELSE ARRAY[$3::uuid] END) AS id
       ),
       scope AS (
         SELECT d.id FROM drive_item d JOIN roots r ON d.id = r.id WHERE d.owner_id = $1
         UNION ALL
         SELECT c.id FROM drive_item c JOIN scope p ON c.parent_id = p.id
       ),
       q AS (
         SELECT CASE WHEN count(*) = 0 THEN NULL ELSE to_tsquery('simple',
                  string_agg(quote_literal(lex) || ':*', CASE WHEN $6 = 'all' THEN ' & ' ELSE ' | ' END))
                END AS query
         FROM unnest(tsvector_to_array(to_tsvector('english', $2))) AS lex
       ),
       hits AS (
         SELECT d.id,
                coalesce(ts_rank(d.search_vector, q.query), 0)
                  + CASE WHEN lower(d.name) LIKE '%' || lower($2) || '%' THEN 1 ELSE 0 END AS rank
         FROM drive_item d, q
         WHERE d.owner_id = $1 AND d.deleted_at IS NULL
           AND ($3::uuid IS NULL AND $4::uuid[] IS NULL OR d.id IN (SELECT id FROM scope))
           AND ((q.query IS NOT NULL AND d.search_vector @@ q.query)
                OR lower(d.name) LIKE '%' || lower($2) || '%')
         ORDER BY rank DESC, d.modified_at DESC
         LIMIT $5
       )
       ${SELECT_ITEM.replace(
         'FROM drive_item i',
         'FROM hits h JOIN drive_item i ON i.id = h.id',
       ).replace(
         'AS starred',
         `AS starred,
           CASE WHEN q.query IS NULL OR i.content_text IS NULL THEN NULL
                ELSE ts_headline('english', i.content_text, q.query, '${headline}') END AS snippet`,
       )}
       CROSS JOIN q
       ORDER BY h.rank DESC, i.modified_at DESC`,
      [viewerId, search.query, scope, ids, search.limit, search.match],
    );
    return res.rows.map((row) => ({
      item: toItem(row),
      snippet: row.snippet?.includes(HIT_START) ? row.snippet.trim() : '',
    }));
  }

  /** Recently changed indexed files in a scope, with their opening text, when no words matched. */
  public async leadingText(
    viewerId: string,
    scope: { folderId?: string; itemIds?: string[] },
    limit: number,
    chars: number,
  ): Promise<{ item: DriveItem; text: string }[]> {
    const res = await this.db.query<ItemRow & { lead: string }>(
      `WITH RECURSIVE
       roots AS (
         SELECT unnest(CASE WHEN $2::uuid IS NULL THEN $3::uuid[] ELSE ARRAY[$2::uuid] END) AS id
       ),
       scope AS (
         SELECT d.id FROM drive_item d JOIN roots r ON d.id = r.id WHERE d.owner_id = $1
         UNION ALL
         SELECT c.id FROM drive_item c JOIN scope p ON c.parent_id = p.id
       )
       ${SELECT_ITEM.replace('AS starred', 'AS starred, left(i.content_text, $5) AS lead')}
       WHERE i.owner_id = $1 AND i.deleted_at IS NULL AND i.index_status = 'indexed'
         AND ($2::uuid IS NULL AND $3::uuid[] IS NULL OR i.id IN (SELECT id FROM scope))
       ORDER BY i.modified_at DESC LIMIT $4`,
      [viewerId, scope.folderId ?? null, scope.itemIds ?? null, limit, chars],
    );
    return res.rows.map((row) => ({ item: toItem(row), text: row.lead }));
  }
}
