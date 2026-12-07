// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';

import type { Pool } from 'pg';

import type { User } from '../auth/User.js';
import type { Config } from '../config.js';
import { withTransaction } from '../db/pool.js';
import type {
  Activity,
  DriveItem,
  DriveVersion,
  FolderNode,
  FolderStats,
  Marking,
  PathSegment,
  SearchHit,
} from '../domain/DriveItem.js';
import { BadRequestError, ConflictError, NotFoundError } from '../errors/errors.js';
import { mimeTypeFor, TEXT_EDITABLE } from '../helpers/fileTypes.js';
import { assertValidName, copyName, extensionOf, nextAvailableName } from '../helpers/names.js';
import type { ActivityRepository } from '../repositories/ActivityRepository.js';
import type { DriveItemRepository } from '../repositories/DriveItemRepository.js';
import type { DriveVersionRepository } from '../repositories/DriveVersionRepository.js';
import type { BlobStore, ByteRange } from '../storage/BlobStore.js';
import { objectKeyFor } from '../storage/BlobStore.js';
import type { AuditService } from './AuditService.js';
import type { IndexQueue } from './IndexQueue.js';

/** What to do when an upload's name is already taken in the folder. */
export type UploadConflict = 'fail' | 'replace' | 'keepBoth';

/** `none` clears a marking the folder would otherwise pass down. */
export type MarkingChoice = Marking | 'none';

export interface UploadRequest {
  parentId: string | null;
  tempPath: string;
  originalName: string;
  sizeBytes: number;
  reportedMimeType: string;
  conflict: UploadConflict;
  marking?: MarkingChoice;
}

export interface ItemUpdate {
  name?: string;
  parentId?: string | null;
  marking?: Marking | null;
  starred?: boolean;
}

export interface FolderListing {
  folder: DriveItem | null;
  path: PathSegment[];
  items: DriveItem[];
}

export interface ItemDetails {
  item: DriveItem;
  path: PathSegment[];
  folderStats: FolderStats | null;
}

export interface OpenedContent {
  item: DriveItem;
  version: DriveVersion;
  stream: Readable;
  /** Set when the caller asked for part of the file and the request was satisfiable. */
  range: ByteRange | null;
}

const RECENT_LIMIT = 50;
const ACTIVITY_LIMIT = 100;
const MAX_EDITABLE_BYTES = 5 * 1024 * 1024;
const RETENTION_ACTOR: User = { id: 'system', displayName: 'Retention policy', isAdmin: true };

/**
 * Folders, files, versions and the Recycle Bin. Every method is scoped to the caller's own items:
 * another user's id answers 404, the same as an unknown one.
 */
export class DriveService {
  public constructor(
    private readonly pool: Pool,
    private readonly items: DriveItemRepository,
    private readonly versions: DriveVersionRepository,
    private readonly activity: ActivityRepository,
    private readonly blobs: BlobStore,
    private readonly audit: AuditService,
    private readonly indexQueue: IndexQueue,
    private readonly config: Pick<Config, 'blockedExtensions' | 'recycleRetentionDays'>,
  ) {}

  public async list(user: User, parentId: string | null): Promise<FolderListing> {
    const folder = parentId === null ? null : await this.requireFolder(user, parentId);
    const [items, path] = await Promise.all([
      this.items.listChildren(user.id, parentId),
      parentId === null ? Promise.resolve([]) : this.items.path(user.id, parentId),
    ]);
    return { folder, path, items };
  }

  public async get(user: User, id: string): Promise<ItemDetails> {
    const item = await this.requireItem(user, id);
    const [path, folderStats] = await Promise.all([
      this.items.path(user.id, id),
      item.kind === 'folder' ? this.items.folderStats(user.id, id) : Promise.resolve(null),
    ]);
    return { item, path, folderStats };
  }

  public async createFolder(
    user: User,
    parentId: string | null,
    rawName: string,
  ): Promise<DriveItem> {
    const name = assertValidName(rawName);
    const parent = parentId === null ? null : await this.requireFolder(user, parentId);
    await this.assertNameFree(user, parentId, name);
    const id = randomUUID();
    await this.items.insert({
      id,
      ownerId: user.id,
      parentId,
      kind: 'folder',
      name,
      extension: '',
      mimeType: null,
      sizeBytes: 0,
      version: 0,
      marking: parent?.marking ?? null,
      actorId: user.id,
      indexStatus: 'none',
    });
    await this.audit.record('create', { id, name }, user, 'folder');
    return this.requireItem(user, id);
  }

  public async upload(user: User, req: UploadRequest): Promise<DriveItem> {
    const requestedName = assertValidName(req.originalName);
    const extension = extensionOf(requestedName);
    if (this.config.blockedExtensions.includes(extension)) {
      throw new BadRequestError(`Files of type .${extension} aren’t allowed on this drive`);
    }
    const parent = req.parentId === null ? null : await this.requireFolder(user, req.parentId);
    const marking = this.resolveMarking(req.marking, parent?.marking ?? null);
    const mimeType = mimeTypeFor(extension, req.reportedMimeType);
    const existing = await this.items.findLiveByName(user.id, req.parentId, requestedName);

    if (existing && req.conflict === 'fail') {
      throw new ConflictError(
        'An item with this name is already in the folder',
        'name-taken',
        existing.id,
      );
    }
    if (existing?.kind === 'file' && req.conflict === 'replace') {
      return this.addVersion(user, existing, { sourcePath: req.tempPath }, req.sizeBytes, {
        mimeType,
        marking: req.marking === undefined ? undefined : marking,
        action: 'new-version',
      });
    }
    const name = existing
      ? nextAvailableName(requestedName, await this.items.liveNamesIn(user.id, req.parentId))
      : requestedName;
    return this.createFile(user, {
      parentId: req.parentId,
      name,
      mimeType,
      marking,
      sizeBytes: req.sizeBytes,
      source: { sourcePath: req.tempPath },
      action: 'upload',
    });
  }

  /** A new, nearly empty text document, named like Explorer's "New Text Document (2).txt". */
  public async createDocument(
    user: User,
    parentId: string | null,
    rawName: string,
    format: 'md' | 'txt',
  ): Promise<DriveItem> {
    const trimmed = assertValidName(rawName);
    const withExt = extensionOf(trimmed) === format ? trimmed : `${trimmed}.${format}`;
    const name = assertValidName(withExt);
    const parent = parentId === null ? null : await this.requireFolder(user, parentId);
    const unique = nextAvailableName(name, await this.items.liveNamesIn(user.id, parentId));
    const stem = unique.slice(0, -(format.length + 1));
    const body = Buffer.from(format === 'md' ? `# ${stem}\n\n` : '', 'utf8');
    return this.createFile(user, {
      parentId,
      name: unique,
      mimeType: mimeTypeFor(format),
      marking: parent?.marking ?? null,
      sizeBytes: body.length,
      source: { buffer: body },
      action: 'create',
    });
  }

  public async update(user: User, id: string, update: ItemUpdate): Promise<DriveItem> {
    const item = await this.requireItem(user, id);
    if (update.parentId !== undefined && update.parentId !== item.parentId) {
      await this.move(user, item, update.parentId);
    }
    if (update.name !== undefined) {
      const name = assertValidName(update.name);
      if (name !== item.name) {
        if (name.toLowerCase() !== item.name.toLowerCase()) {
          await this.assertNameFree(user, update.parentId ?? item.parentId, name);
        }
        const extension = item.kind === 'file' ? extensionOf(name) : '';
        await this.items.update(id, {
          name,
          extension,
          mimeType:
            item.kind === 'file' ? mimeTypeFor(extension, item.mimeType ?? undefined) : null,
          modifiedBy: user.id,
        });
        await this.audit.record('rename', { id, name }, user, `from ${item.name}`);
      }
    }
    if (update.marking !== undefined && update.marking !== item.marking) {
      await this.items.update(id, { marking: update.marking, modifiedBy: user.id });
      await this.audit.record('mark', { id, name: item.name }, user, update.marking ?? 'unmarked');
    }
    if (update.starred !== undefined && update.starred !== item.starred) {
      await this.items.setStar(user.id, id, update.starred);
    }
    return this.requireItem(user, id);
  }

  public async copy(user: User, id: string, targetParentId: string | null): Promise<DriveItem> {
    const item = await this.requireItem(user, id);
    if (targetParentId !== null) {
      await this.requireFolder(user, targetParentId);
      if (item.kind === 'folder' && (await this.items.isInSubtree(user.id, id, targetParentId))) {
        throw new BadRequestError('A folder can’t be copied into itself');
      }
    }
    const copyId = await this.copyInto(user, item, targetParentId);
    await this.audit.record('copy', { id: copyId, name: item.name }, user, `from ${item.name}`);
    return this.requireItem(user, copyId);
  }

  /** Moves the item and everything under it to the Recycle Bin. */
  public async delete(user: User, id: string): Promise<void> {
    const item = await this.requireItem(user, id);
    await this.items.markSubtreeDeleted(user.id, id, randomUUID(), user.id);
    await this.audit.record('delete', { id, name: item.name }, user);
  }

  /** Opens a version's bytes. A ranged read is a media player seeking, so it is not audited again. */
  public async openContent(
    user: User,
    id: string,
    versionNumber: number | undefined,
    purpose: 'view' | 'download',
    rangeHeader?: string,
  ): Promise<OpenedContent> {
    const item = await this.requireItem(user, id);
    if (item.kind !== 'file') {
      throw new BadRequestError('Folders have no contents to download');
    }
    const version = await this.versions.find(id, versionNumber ?? item.version);
    if (!version) {
      throw new NotFoundError();
    }
    const range = parseRange(rangeHeader, version.sizeBytes);
    const stream = await this.blobs.openRead(version.objectKey, range ?? undefined);
    if (!range || range.start === 0) {
      const detail = versionNumber === undefined ? null : `version ${version.version}`;
      await this.audit.record(purpose, { id, name: item.name }, user, detail);
    }
    return { item, version, stream, range };
  }

  public async getText(user: User, id: string): Promise<{ item: DriveItem; text: string }> {
    const item = await this.requireEditable(user, id);
    const version = await this.versions.find(id, item.version);
    if (!version) {
      throw new NotFoundError();
    }
    const text = (await this.blobs.readBuffer(version.objectKey)).toString('utf8');
    await this.audit.record('view', { id, name: item.name }, user, 'editor');
    return { item, text };
  }

  /** Saves editor text as a new version, unless someone saved since `baseVersion`. */
  public async saveText(
    user: User,
    id: string,
    text: string,
    baseVersion: number,
  ): Promise<DriveItem> {
    const item = await this.requireEditable(user, id);
    if (item.version !== baseVersion) {
      throw new ConflictError(
        'Someone saved a newer version while you were editing',
        'version-changed',
        item.id,
      );
    }
    const body = Buffer.from(text, 'utf8');
    if (body.length > MAX_EDITABLE_BYTES) {
      throw new BadRequestError('The document is too large to save from the editor');
    }
    return this.addVersion(user, item, { buffer: body }, body.length, { action: 'edit' });
  }

  public async listVersions(user: User, id: string): Promise<DriveVersion[]> {
    await this.requireItem(user, id);
    return this.versions.list(id);
  }

  /** Makes an old version current by copying it forward, so no history is lost. */
  public async restoreVersion(user: User, id: string, versionId: string): Promise<DriveItem> {
    const item = await this.requireItem(user, id);
    const old = await this.versions.findById(id, versionId);
    if (!old) {
      throw new NotFoundError();
    }
    if (old.version === item.version) {
      return item;
    }
    return this.addVersion(user, item, { objectKey: old.objectKey }, old.sizeBytes, {
      mimeType: old.mimeType ?? undefined,
      action: 'restore-version',
      detail: `version ${old.version}`,
    });
  }

  public async listActivity(user: User, id: string): Promise<Activity[]> {
    await this.requireItem(user, id);
    return this.activity.listForItem(id, ACTIVITY_LIMIT);
  }

  public async recent(user: User): Promise<DriveItem[]> {
    return this.items.recent(user.id, RECENT_LIMIT);
  }

  public async starred(user: User): Promise<DriveItem[]> {
    return this.items.starred(user.id);
  }

  public async folders(user: User): Promise<FolderNode[]> {
    return this.items.folders(user.id);
  }

  public async search(user: User, query: string, folderId: string | null): Promise<SearchHit[]> {
    const q = query.trim();
    if (q.length === 0) {
      return [];
    }
    if (folderId !== null) {
      await this.requireFolder(user, folderId);
    }
    return this.items.search(user.id, {
      query: q,
      match: 'all',
      folderId: folderId ?? undefined,
      limit: 100,
      snippetWords: 18,
    });
  }

  public async paths(user: User, ids: string[]): Promise<Map<string, PathSegment[]>> {
    const entries = await Promise.all(
      ids.map(async (id) => [id, await this.items.path(user.id, id)] as const),
    );
    return new Map(entries);
  }

  public async storageUsed(user: User): Promise<number> {
    return this.items.storageUsed(user.id);
  }

  public async recycleBin(user: User): Promise<DriveItem[]> {
    return this.items.listRecycleBin(user.id);
  }

  /** Puts a Recycle Bin entry back where it was, or in My Drive if that folder is gone. */
  public async restore(user: User, id: string): Promise<DriveItem> {
    const item = await this.requireBinEntry(user, id);
    const parent = item.parentId ? await this.items.findById(user.id, item.parentId) : null;
    const parentId = parent?.kind === 'folder' ? parent.id : null;
    const name = nextAvailableName(
      item.name,
      await this.items.liveNamesIn(user.id, parentId),
      item.kind === 'folder',
    );
    await this.items.restoreDeletion(item.deletionId ?? '', { id, name, parentId });
    await this.audit.record('restore', { id, name }, user);
    return this.requireItem(user, id);
  }

  public async purge(user: User, id: string): Promise<void> {
    const item = await this.requireBinEntry(user, id);
    await this.purgeTree(user, item);
  }

  public async emptyRecycleBin(user: User): Promise<void> {
    for (const item of await this.items.listRecycleBin(user.id)) {
      await this.purgeTree(user, item);
    }
  }

  /** Removes Recycle Bin entries older than the retention period, for every user. */
  public async purgeExpired(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.config.recycleRetentionDays * 86_400_000);
    const expired = await this.items.expiredDeletions(cutoff);
    for (const { ownerId, itemId } of expired) {
      const item = await this.items.findById(ownerId, itemId, { includeDeleted: true });
      if (item) {
        await this.purgeTree({ ...RETENTION_ACTOR, id: ownerId }, item, RETENTION_ACTOR);
      }
    }
    return expired.length;
  }

  private async purgeTree(owner: User, item: DriveItem, actor: User = owner): Promise<void> {
    const keys = await withTransaction(this.pool, async (client) => {
      const found = await this.items.objectKeysInSubtree(owner.id, item.id, client);
      await this.items.purgeSubtree(owner.id, item.id, client);
      return found;
    });
    for (const key of keys) {
      await this.blobs.delete(key);
    }
    await this.audit.record('purge', { id: null, name: item.name }, actor);
  }

  private async move(user: User, item: DriveItem, parentId: string | null): Promise<void> {
    if (parentId !== null) {
      await this.requireFolder(user, parentId);
      if (item.kind === 'folder' && (await this.items.isInSubtree(user.id, item.id, parentId))) {
        throw new BadRequestError('A folder can’t be moved into itself');
      }
    }
    await this.assertNameFree(user, parentId, item.name);
    await this.items.update(item.id, { parentId, modifiedBy: user.id });
    const path = parentId === null ? [] : await this.items.path(user.id, parentId);
    const where = ['My Drive', ...path.map((p) => p.name)].join(' › ');
    await this.audit.record('move', { id: item.id, name: item.name }, user, `to ${where}`);
  }

  private async copyInto(user: User, item: DriveItem, parentId: string | null): Promise<string> {
    const name = copyName(
      item.name,
      await this.items.liveNamesIn(user.id, parentId),
      item.kind === 'folder',
    );
    if (item.kind === 'file') {
      const version = await this.versions.find(item.id, item.version);
      if (!version) {
        throw new NotFoundError();
      }
      const copy = await this.createFile(user, {
        parentId,
        name,
        mimeType: item.mimeType ?? mimeTypeFor(item.extension),
        marking: item.marking,
        sizeBytes: item.sizeBytes,
        source: { objectKey: version.objectKey },
        action: null,
      });
      return copy.id;
    }
    const id = randomUUID();
    await this.items.insert({
      id,
      ownerId: user.id,
      parentId,
      kind: 'folder',
      name,
      extension: '',
      mimeType: null,
      sizeBytes: 0,
      version: 0,
      marking: item.marking,
      actorId: user.id,
      indexStatus: 'none',
    });
    for (const child of await this.items.listChildren(user.id, item.id)) {
      await this.copyInto(user, child, id);
    }
    return id;
  }

  private async createFile(
    user: User,
    file: {
      parentId: string | null;
      name: string;
      mimeType: string;
      marking: Marking | null;
      sizeBytes: number;
      source: BlobSource;
      action: 'upload' | 'create' | null;
    },
  ): Promise<DriveItem> {
    const id = randomUUID();
    const versionId = randomUUID();
    const objectKey = objectKeyFor(id, versionId);
    const extension = extensionOf(file.name);
    await this.storeBlob(objectKey, file.source);
    try {
      await withTransaction(this.pool, async (client) => {
        await this.items.insert(
          {
            id,
            ownerId: user.id,
            parentId: file.parentId,
            kind: 'file',
            name: file.name,
            extension,
            mimeType: file.mimeType,
            sizeBytes: file.sizeBytes,
            version: 1,
            marking: file.marking,
            actorId: user.id,
            indexStatus: 'pending',
          },
          client,
        );
        await this.versions.insert(
          {
            id: versionId,
            itemId: id,
            version: 1,
            objectKey,
            sizeBytes: file.sizeBytes,
            mimeType: file.mimeType,
            actorId: user.id,
          },
          client,
        );
      });
    } catch (err) {
      await this.blobs.delete(objectKey);
      throw isUniqueViolation(err)
        ? new ConflictError('An item with this name is already in the folder', 'name-taken')
        : err;
    }
    this.indexQueue.enqueue(id, objectKey, extension);
    if (file.action) {
      await this.audit.record(file.action, { id, name: file.name }, user);
    }
    return this.requireItem(user, id);
  }

  private async addVersion(
    user: User,
    item: DriveItem,
    source: BlobSource,
    sizeBytes: number,
    opts: {
      mimeType?: string;
      marking?: Marking | null;
      action: 'new-version' | 'edit' | 'restore-version';
      detail?: string;
    },
  ): Promise<DriveItem> {
    const versionId = randomUUID();
    const objectKey = objectKeyFor(item.id, versionId);
    const next = item.version + 1;
    const mimeType = opts.mimeType ?? item.mimeType;
    await this.storeBlob(objectKey, source);
    try {
      await withTransaction(this.pool, async (client) => {
        await this.versions.insert(
          {
            id: versionId,
            itemId: item.id,
            version: next,
            objectKey,
            sizeBytes,
            mimeType,
            actorId: user.id,
          },
          client,
        );
        await this.items.update(
          item.id,
          {
            version: next,
            sizeBytes,
            mimeType,
            marking: opts.marking,
            indexStatus: 'pending',
            modifiedBy: user.id,
          },
          client,
        );
      });
    } catch (err) {
      await this.blobs.delete(objectKey);
      throw isUniqueViolation(err)
        ? new ConflictError(
            'Someone saved a newer version at the same time',
            'version-changed',
            item.id,
          )
        : err;
    }
    this.indexQueue.enqueue(item.id, objectKey, item.extension);
    await this.audit.record(
      opts.action,
      { id: item.id, name: item.name },
      user,
      opts.detail ?? `version ${next}`,
    );
    return this.requireItem(user, item.id);
  }

  private async storeBlob(objectKey: string, source: BlobSource): Promise<void> {
    if ('sourcePath' in source) {
      await this.blobs.putFile(objectKey, source.sourcePath);
    } else if ('buffer' in source) {
      await this.blobs.putBuffer(objectKey, source.buffer);
    } else {
      await this.blobs.copy(source.objectKey, objectKey);
    }
  }

  private resolveMarking(
    choice: MarkingChoice | undefined,
    inherited: Marking | null,
  ): Marking | null {
    if (choice === undefined) {
      return inherited;
    }
    return choice === 'none' ? null : choice;
  }

  private async assertNameFree(user: User, parentId: string | null, name: string): Promise<void> {
    const existing = await this.items.findLiveByName(user.id, parentId, name);
    if (existing) {
      throw new ConflictError(
        'An item with this name is already in the folder',
        'name-taken',
        existing.id,
      );
    }
  }

  private async requireItem(user: User, id: string): Promise<DriveItem> {
    const item = await this.items.findById(user.id, id);
    if (!item) {
      throw new NotFoundError();
    }
    return item;
  }

  private async requireFolder(user: User, id: string): Promise<DriveItem> {
    const item = await this.requireItem(user, id);
    if (item.kind !== 'folder') {
      throw new BadRequestError('That item is not a folder');
    }
    return item;
  }

  private async requireEditable(user: User, id: string): Promise<DriveItem> {
    const item = await this.requireItem(user, id);
    if (item.kind !== 'file' || !TEXT_EDITABLE.has(item.extension)) {
      throw new BadRequestError('This file type can’t be edited here');
    }
    if (item.sizeBytes > MAX_EDITABLE_BYTES) {
      throw new BadRequestError('This file is too large to edit here');
    }
    return item;
  }

  private async requireBinEntry(user: User, id: string): Promise<DriveItem> {
    const item = await this.items.findById(user.id, id, { includeDeleted: true });
    if (!item?.deletedRoot) {
      throw new NotFoundError();
    }
    return item;
  }
}

type BlobSource = { sourcePath: string } | { buffer: Buffer } | { objectKey: string };

/** A single `bytes=a-b`, `bytes=a-` or `bytes=-n` range. Anything else reads the whole file. */
export function parseRange(header: string | undefined, size: number): ByteRange | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '');
  if (!match || size === 0 || (match[1] === '' && match[2] === '')) {
    return null;
  }
  const [, from = '', to = ''] = match;
  if (from === '') {
    const suffix = Math.min(Number(to), size);
    return suffix === 0 ? null : { start: size - suffix, end: size - 1 };
  }
  const start = Number(from);
  const end = to === '' ? size - 1 : Math.min(Number(to), size - 1);
  return start > end ? null : { start, end };
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === '23505';
}
