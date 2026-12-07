// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Activity, DriveItem, DriveVersion, PathSegment } from '../domain/DriveItem.js';
import type { DriveActivityDto, DriveItemDto, DriveVersionDto } from './DriveDtos.js';

export function toItemDto(item: DriveItem): DriveItemDto {
  return {
    id: item.id,
    parentId: item.parentId,
    kind: item.kind,
    name: item.name,
    extension: item.extension,
    mimeType: item.mimeType,
    sizeBytes: item.sizeBytes,
    version: item.version,
    marking: item.marking,
    starred: item.starred,
    createdAt: item.createdAt,
    createdBy: item.createdBy,
    modifiedAt: item.modifiedAt,
    modifiedBy: item.modifiedBy,
    indexStatus: item.indexStatus,
    deletedAt: item.deletedAt,
  };
}

export function toVersionDto(version: DriveVersion, currentVersion: number): DriveVersionDto {
  return {
    id: version.id,
    version: version.version,
    sizeBytes: version.sizeBytes,
    createdAt: version.createdAt,
    createdBy: version.createdBy,
    current: version.version === currentVersion,
  };
}

export function toActivityDto(activity: Activity): DriveActivityDto {
  return {
    id: activity.id,
    action: activity.action,
    actor: activity.actor,
    detail: activity.detail,
    createdAt: activity.createdAt,
  };
}

/** "My Drive › Operations › Photos" for the folders above an item. */
export function locationOf(ancestors: PathSegment[]): string {
  return ['My Drive', ...ancestors.map((p) => p.name)].join(' › ');
}
