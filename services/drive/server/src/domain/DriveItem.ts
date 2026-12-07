// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

export type ItemKind = 'folder' | 'file';

/** How far a file is through text extraction, which feeds search and Ask Beacon. */
export type IndexStatus = 'none' | 'pending' | 'indexed' | 'unsupported' | 'failed';

/** Classification markings an item can carry. Unmarked items have none. */
export const MARKINGS = ['CUI'] as const;
export type Marking = (typeof MARKINGS)[number];

export interface Person {
  id: string;
  displayName: string;
}

export interface DriveItem {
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
  starred: boolean;
  createdAt: Date;
  createdBy: Person;
  modifiedAt: Date;
  modifiedBy: Person;
  indexStatus: IndexStatus;
  deletedAt: Date | null;
  deletionId: string | null;
  deletedRoot: boolean;
}

export interface DriveVersion {
  id: string;
  itemId: string;
  version: number;
  objectKey: string;
  sizeBytes: number;
  mimeType: string | null;
  createdAt: Date;
  createdBy: Person;
}

export interface PathSegment {
  id: string;
  name: string;
}

export interface FolderNode {
  id: string;
  parentId: string | null;
  name: string;
}

export interface FolderStats {
  fileCount: number;
  folderCount: number;
  totalBytes: number;
}

export interface SearchHit {
  item: DriveItem;
  /** Matching text with each hit wrapped in ⟦ and ⟧. Empty when only the name matched. */
  snippet: string;
}

export interface Activity {
  id: string;
  itemId: string | null;
  itemName: string;
  action: string;
  actor: Person;
  detail: string | null;
  createdAt: Date;
}
