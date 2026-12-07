// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Request as ExRequest } from 'express';
import {
  Controller,
  Delete,
  Get,
  Path,
  Post,
  Request,
  Route,
  Security,
  SuccessResponse,
  Tags,
} from 'tsoa';

import { getUser } from '../auth/AuthService.js';
import type { DriveItemDto, RecycleBinEntryDto } from '../dto/DriveDtos.js';
import { locationOf, toItemDto } from '../dto/mappers.js';
import type { DriveService } from '../services/DriveService.js';

@Route('api/v1/drive/recycle-bin')
@Tags('Recycle Bin')
@Security('session')
export class RecycleBinController extends Controller {
  public constructor(private readonly drive: DriveService) {
    super();
  }

  /** Deleted items, most recently deleted first. */
  @Get()
  public async listRecycleBin(@Request() req: ExRequest): Promise<RecycleBinEntryDto[]> {
    const user = getUser(req);
    const items = await this.drive.recycleBin(user);
    const parents = [...new Set(items.map((i) => i.parentId).filter((p) => p !== null))];
    const paths = await this.drive.paths(user, parents);
    return items.map((item) => ({
      item: toItemDto(item),
      originalLocation: locationOf(item.parentId ? (paths.get(item.parentId) ?? []) : []),
    }));
  }

  /** Puts an item back where it was, or in My Drive when that folder is gone. */
  @Post('{id}/restore')
  public async restoreRecycleBinItem(
    @Request() req: ExRequest,
    @Path() id: string,
  ): Promise<DriveItemDto> {
    return toItemDto(await this.drive.restore(getUser(req), id));
  }

  /** Deletes an item, and its contents and versions, for good. */
  @Delete('{id}')
  @SuccessResponse(204)
  public async purgeRecycleBinItem(@Request() req: ExRequest, @Path() id: string): Promise<void> {
    await this.drive.purge(getUser(req), id);
    this.setStatus(204);
  }

  @Delete()
  @SuccessResponse(204)
  public async emptyRecycleBin(@Request() req: ExRequest): Promise<void> {
    await this.drive.emptyRecycleBin(getUser(req));
    this.setStatus(204);
  }
}
