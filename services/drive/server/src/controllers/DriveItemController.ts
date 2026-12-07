// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import fs from 'node:fs';
import type { Readable } from 'node:stream';

import contentDisposition from 'content-disposition';
import type { Request as ExRequest } from 'express';
import {
  Body,
  Controller,
  Delete,
  FormField,
  Get,
  Header,
  Patch,
  Path,
  Post,
  Put,
  Query,
  Request,
  Route,
  Security,
  SuccessResponse,
  Tags,
  UploadedFile,
} from 'tsoa';

import { getUser } from '../auth/AuthService.js';
import { MARKINGS } from '../domain/DriveItem.js';
import type {
  CopyDriveItemRequest,
  CreateDocumentRequest,
  CreateFolderRequest,
  DriveActivityDto,
  DriveItemDetailsDto,
  DriveItemDto,
  DriveItemTextDto,
  DriveVersionDto,
  FolderListingDto,
  SaveDriveItemTextRequest,
  UpdateDriveItemRequest,
} from '../dto/DriveDtos.js';
import { toActivityDto, toItemDto, toVersionDto } from '../dto/mappers.js';
import { BadRequestError } from '../errors/errors.js';
import { isActiveContent } from '../helpers/fileTypes.js';
import type { DriveService, MarkingChoice, UploadConflict } from '../services/DriveService.js';

const CONFLICTS: UploadConflict[] = ['fail', 'replace', 'keepBoth'];

@Route('api/v1/drive/items')
@Tags('Drive items')
@Security('session')
export class DriveItemController extends Controller {
  public constructor(private readonly drive: DriveService) {
    super();
  }

  /** The contents of a folder, or of the top of My Drive when `parentId` is absent. */
  @Get()
  public async listDriveFolder(
    @Request() req: ExRequest,
    @Query() parentId?: string,
  ): Promise<FolderListingDto> {
    const listing = await this.drive.list(getUser(req), parentId ?? null);
    return {
      folder: listing.folder ? toItemDto(listing.folder) : null,
      path: listing.path,
      items: listing.items.map(toItemDto),
    };
  }

  @Get('{id}')
  public async getDriveItem(
    @Request() req: ExRequest,
    @Path() id: string,
  ): Promise<DriveItemDetailsDto> {
    const details = await this.drive.get(getUser(req), id);
    return { item: toItemDto(details.item), path: details.path, folderStats: details.folderStats };
  }

  @Post('folders')
  @SuccessResponse(201)
  public async createDriveFolder(
    @Request() req: ExRequest,
    @Body() body: CreateFolderRequest,
  ): Promise<DriveItemDto> {
    this.setStatus(201);
    return toItemDto(await this.drive.createFolder(getUser(req), body.parentId ?? null, body.name));
  }

  /**
   * Uploads one file. When the name is taken, `conflict` decides: `fail` (the default) answers
   * 409 with the existing item's id, `replace` adds a version, `keepBoth` renames to "Name (2)".
   * @param name The file name, when the multipart filename can't carry it faithfully.
   * @param marking `CUI`, or `none` to clear the folder's marking; absent inherits it.
   */
  @Post('files')
  @SuccessResponse(201)
  public async uploadDriveFile(
    @Request() req: ExRequest,
    @UploadedFile('file') file: Express.Multer.File,
    @FormField() parentId?: string,
    @FormField() conflict?: string,
    @FormField() marking?: string,
    @FormField() name?: string,
  ): Promise<DriveItemDto> {
    try {
      const conflictChoice = (conflict ?? 'fail') as UploadConflict;
      if (!CONFLICTS.includes(conflictChoice)) {
        throw new BadRequestError('conflict must be fail, replace or keepBoth');
      }
      if (marking !== undefined && marking !== 'none' && !MARKINGS.includes(marking as 'CUI')) {
        throw new BadRequestError('Unknown marking');
      }
      const item = await this.drive.upload(getUser(req), {
        parentId: parentId || null,
        tempPath: file.path,
        // Multer decodes multipart filenames as Latin-1; re-read them as the UTF-8 browsers send.
        originalName: name ?? Buffer.from(file.originalname, 'latin1').toString('utf8'),
        sizeBytes: file.size,
        reportedMimeType: file.mimetype,
        conflict: conflictChoice,
        marking: marking as MarkingChoice | undefined,
      });
      this.setStatus(201);
      return toItemDto(item);
    } finally {
      await fs.promises.rm(file.path, { force: true });
    }
  }

  /** Creates a new Markdown or text document, renamed "Name (2)" when the name is taken. */
  @Post('documents')
  @SuccessResponse(201)
  public async createDriveDocument(
    @Request() req: ExRequest,
    @Body() body: CreateDocumentRequest,
  ): Promise<DriveItemDto> {
    const item = await this.drive.createDocument(
      getUser(req),
      body.parentId ?? null,
      body.name,
      body.format,
    );
    this.setStatus(201);
    return toItemDto(item);
  }

  /** Renames, moves, marks or stars an item. A taken name answers 409. */
  @Patch('{id}')
  public async updateDriveItem(
    @Request() req: ExRequest,
    @Path() id: string,
    @Body() body: UpdateDriveItemRequest,
  ): Promise<DriveItemDto> {
    return toItemDto(await this.drive.update(getUser(req), id, body));
  }

  /** Copies a file, or a folder and everything in it, naming it "Name - Copy" when needed. */
  @Post('{id}/copy')
  @SuccessResponse(201)
  public async copyDriveItem(
    @Request() req: ExRequest,
    @Path() id: string,
    @Body() body: CopyDriveItemRequest,
  ): Promise<DriveItemDto> {
    const copy = await this.drive.copy(getUser(req), id, body.parentId);
    this.setStatus(201);
    return toItemDto(copy);
  }

  /** Moves the item, and everything in it, to the Recycle Bin. */
  @Delete('{id}')
  @SuccessResponse(204)
  public async deleteDriveItem(@Request() req: ExRequest, @Path() id: string): Promise<void> {
    await this.drive.delete(getUser(req), id);
    this.setStatus(204);
  }

  /**
   * The file's bytes: inline for previews, or as an attachment with `download=true`.
   * Supports a single byte range so media players can seek.
   * @param version A version number; absent for the current one.
   */
  @Get('{id}/content')
  public async getDriveItemContent(
    @Request() req: ExRequest,
    @Path() id: string,
    @Query() version?: number,
    @Query() download?: boolean,
    @Header('range') range?: string,
  ): Promise<Readable> {
    const opened = await this.drive.openContent(
      getUser(req),
      id,
      version,
      download ? 'download' : 'view',
      range,
    );
    const mimeType = opened.version.mimeType ?? 'application/octet-stream';
    const size = opened.version.sizeBytes;
    this.setHeader('Content-Type', mimeType);
    this.setHeader('Accept-Ranges', 'bytes');
    this.setHeader('Cache-Control', 'private, no-cache');
    this.setHeader('X-Content-Type-Options', 'nosniff');
    this.setHeader(
      'Content-Disposition',
      contentDisposition(opened.item.name, { type: download ? 'attachment' : 'inline' }),
    );
    if (isActiveContent(mimeType)) {
      this.setHeader(
        'Content-Security-Policy',
        "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:",
      );
    }
    if (opened.range) {
      this.setStatus(206);
      this.setHeader('Content-Range', `bytes ${opened.range.start}-${opened.range.end}/${size}`);
      this.setHeader('Content-Length', String(opened.range.end - opened.range.start + 1));
    } else {
      this.setHeader('Content-Length', String(size));
    }
    return opened.stream;
  }

  /** The text of a file the built-in editor can open. */
  @Get('{id}/text')
  public async getDriveItemText(
    @Request() req: ExRequest,
    @Path() id: string,
  ): Promise<DriveItemTextDto> {
    const { item, text } = await this.drive.getText(getUser(req), id);
    return { text, version: item.version, item: toItemDto(item) };
  }

  /** Saves editor text as a new version. Answers 409 when someone saved after `baseVersion`. */
  @Put('{id}/text')
  public async saveDriveItemText(
    @Request() req: ExRequest,
    @Path() id: string,
    @Body() body: SaveDriveItemTextRequest,
  ): Promise<DriveItemDto> {
    return toItemDto(await this.drive.saveText(getUser(req), id, body.text, body.baseVersion));
  }

  /** Every version, newest first. */
  @Get('{id}/versions')
  public async listDriveItemVersions(
    @Request() req: ExRequest,
    @Path() id: string,
  ): Promise<DriveVersionDto[]> {
    const user = getUser(req);
    const [versions, details] = await Promise.all([
      this.drive.listVersions(user, id),
      this.drive.get(user, id),
    ]);
    return versions.map((v) => toVersionDto(v, details.item.version));
  }

  /** Makes an earlier version current by saving a copy of it as the newest version. */
  @Post('{id}/versions/{versionId}/restore')
  public async restoreDriveItemVersion(
    @Request() req: ExRequest,
    @Path() id: string,
    @Path() versionId: string,
  ): Promise<DriveItemDto> {
    return toItemDto(await this.drive.restoreVersion(getUser(req), id, versionId));
  }

  /** Who did what to the item, newest first. */
  @Get('{id}/activity')
  public async listDriveItemActivity(
    @Request() req: ExRequest,
    @Path() id: string,
  ): Promise<DriveActivityDto[]> {
    return (await this.drive.listActivity(getUser(req), id)).map(toActivityDto);
  }
}
