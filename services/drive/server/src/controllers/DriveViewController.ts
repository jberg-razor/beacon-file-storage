// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Readable } from 'node:stream';

import type { Request as ExRequest } from 'express';
import { Body, Controller, Get, Post, Query, Request, Route, Security, Tags } from 'tsoa';

import { getUser } from '../auth/AuthService.js';
import type {
  AskBeaconRequest,
  DriveItemDto,
  FolderNodeDto,
  SearchResultDto,
} from '../dto/DriveDtos.js';
import { locationOf, toItemDto } from '../dto/mappers.js';
import type { AskService } from '../services/AskService.js';
import type { DriveService } from '../services/DriveService.js';

@Route('api/v1/drive')
@Tags('Drive views')
@Security('session')
export class DriveViewController extends Controller {
  public constructor(
    private readonly drive: DriveService,
    private readonly askService: AskService,
  ) {
    super();
  }

  /** Files the caller changed or opened most recently. */
  @Get('recent')
  public async listRecentDriveItems(@Request() req: ExRequest): Promise<DriveItemDto[]> {
    return (await this.drive.recent(getUser(req))).map(toItemDto);
  }

  @Get('starred')
  public async listStarredDriveItems(@Request() req: ExRequest): Promise<DriveItemDto[]> {
    return (await this.drive.starred(getUser(req))).map(toItemDto);
  }

  /** Every folder in My Drive, flat, for the navigation tree and the Move dialog. */
  @Get('folders')
  public async listDriveFolderTree(@Request() req: ExRequest): Promise<FolderNodeDto[]> {
    return this.drive.folders(getUser(req));
  }

  /**
   * Finds items by name and by the text inside them.
   * @param q Words to find; each may be the start of a word.
   * @param folderId Search only this folder and everything under it.
   */
  @Get('search')
  public async searchDrive(
    @Request() req: ExRequest,
    @Query() q: string,
    @Query() folderId?: string,
  ): Promise<SearchResultDto[]> {
    const user = getUser(req);
    const hits = await this.drive.search(user, q, folderId ?? null);
    const parents = [...new Set(hits.map((h) => h.item.parentId).filter((p) => p !== null))];
    const paths = await this.drive.paths(user, parents);
    return hits.map((h) => ({
      item: toItemDto(h.item),
      snippet: h.snippet,
      location: locationOf(h.item.parentId ? (paths.get(h.item.parentId) ?? []) : []),
    }));
  }

  /**
   * Asks Beacon about files, answered as a server-sent event stream: one `sources` event with
   * the numbered sources, `delta` events carrying answer text, then `done` or `error`.
   */
  @Post('ask')
  public async askBeacon(
    @Request() req: ExRequest,
    @Body() body: AskBeaconRequest,
  ): Promise<Readable> {
    const stream = await this.askService.ask(getUser(req), {
      question: body.question,
      folderId: body.folderId ?? null,
      itemIds: body.itemIds ?? [],
      history: body.history ?? [],
    });
    this.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    this.setHeader('Cache-Control', 'no-cache, no-transform');
    this.setHeader('X-Accel-Buffering', 'no');
    return stream;
  }
}
