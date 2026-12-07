// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

export type ItemKindDto = 'folder' | 'file';
export type IndexStatusDto = 'none' | 'pending' | 'indexed' | 'unsupported' | 'failed';
export type MarkingDto = 'CUI';

export interface PersonDto {
  id: string;
  displayName: string;
}

export interface DriveItemDto {
  id: string;
  parentId: string | null;
  kind: ItemKindDto;
  name: string;
  /** Lower case, without the dot; empty for folders and files without one. */
  extension: string;
  mimeType: string | null;
  sizeBytes: number;
  /** Current version number; 0 for folders. */
  version: number;
  marking: MarkingDto | null;
  starred: boolean;
  createdAt: Date;
  createdBy: PersonDto;
  modifiedAt: Date;
  modifiedBy: PersonDto;
  /** How far text extraction has got, which decides whether search and Ask Beacon see the file. */
  indexStatus: IndexStatusDto;
  deletedAt: Date | null;
}

export interface PathSegmentDto {
  id: string;
  name: string;
}

export interface FolderListingDto {
  /** Null for the top of My Drive. */
  folder: DriveItemDto | null;
  /** Ancestors of the folder and the folder itself, top first; empty for My Drive. */
  path: PathSegmentDto[];
  items: DriveItemDto[];
}

export interface FolderStatsDto {
  fileCount: number;
  folderCount: number;
  totalBytes: number;
}

export interface DriveItemDetailsDto {
  item: DriveItemDto;
  path: PathSegmentDto[];
  /** Totals for everything under a folder; null for files. */
  folderStats: FolderStatsDto | null;
}

export interface FolderNodeDto {
  id: string;
  parentId: string | null;
  name: string;
}

export interface CreateFolderRequest {
  parentId?: string | null;
  /**
   * @minLength 1
   * @maxLength 255
   */
  name: string;
}

export interface CreateDocumentRequest {
  parentId?: string | null;
  /**
   * @minLength 1
   * @maxLength 255
   */
  name: string;
  format: 'md' | 'txt';
}

export interface UpdateDriveItemRequest {
  /**
   * @minLength 1
   * @maxLength 255
   */
  name?: string;
  /** Move to this folder; null moves to the top of My Drive. */
  parentId?: string | null;
  marking?: MarkingDto | null;
  starred?: boolean;
}

export interface CopyDriveItemRequest {
  /** Folder to copy into; null for the top of My Drive. */
  parentId: string | null;
}

export interface DriveItemTextDto {
  text: string;
  /** Pass back as `baseVersion` when saving, so a newer save is not overwritten. */
  version: number;
  item: DriveItemDto;
}

export interface SaveDriveItemTextRequest {
  /** @maxLength 5242880 */
  text: string;
  /**
   * @isInt
   * @minimum 1
   */
  baseVersion: number;
}

export interface DriveVersionDto {
  id: string;
  version: number;
  sizeBytes: number;
  createdAt: Date;
  createdBy: PersonDto;
  current: boolean;
}

export interface DriveActivityDto {
  id: string;
  action: string;
  actor: PersonDto;
  detail: string | null;
  createdAt: Date;
}

export interface SearchResultDto {
  item: DriveItemDto;
  /** Matching text with each hit wrapped in ⟦ and ⟧; empty when only the name matched. */
  snippet: string;
  /** Where the item is, such as "My Drive › Operations". */
  location: string;
}

export interface RecycleBinEntryDto {
  item: DriveItemDto;
  /** Where the item was before it was deleted. */
  originalLocation: string;
}

export interface AskTurnDto {
  role: 'user' | 'assistant';
  /** @maxLength 20000 */
  content: string;
}

export interface AskBeaconRequest {
  /**
   * @minLength 1
   * @maxLength 2000
   */
  question: string;
  /** Answer from this folder and everything under it; null or absent for all of My Drive. */
  folderId?: string | null;
  /** Answer from these files and folders only. Takes precedence over `folderId`. */
  itemIds?: string[];
  /** Earlier turns of this conversation, oldest first. */
  history?: AskTurnDto[];
}

export interface DriveSettingsDto {
  aiEnabled: boolean;
  maxUploadBytes: number;
  blockedExtensions: string[];
  recycleRetentionDays: number;
  markings: MarkingDto[];
  /** Extensions the built-in text editor opens. */
  editableExtensions: string[];
}

export interface CurrentUserDto {
  user: PersonDto & { email: string | null };
  settings: DriveSettingsDto;
  storageUsedBytes: number;
}
