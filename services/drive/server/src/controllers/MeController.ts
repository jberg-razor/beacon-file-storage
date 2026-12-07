// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Request as ExRequest } from 'express';
import { Controller, Get, Request, Route, Security, Tags } from 'tsoa';

import { getUser } from '../auth/AuthService.js';
import type { Config } from '../config.js';
import { MARKINGS } from '../domain/DriveItem.js';
import type { CurrentUserDto } from '../dto/DriveDtos.js';
import { TEXT_EDITABLE } from '../helpers/fileTypes.js';
import type { DriveService } from '../services/DriveService.js';

@Route('api/v1/me')
@Tags('Me')
@Security('session')
export class MeController extends Controller {
  public constructor(
    private readonly drive: DriveService,
    private readonly config: Config,
  ) {
    super();
  }

  /** The signed-in user, the drive's settings, and how much storage the user takes up. */
  @Get()
  public async getCurrentUser(@Request() req: ExRequest): Promise<CurrentUserDto> {
    const user = getUser(req);
    return {
      user: { id: user.id, displayName: user.displayName, email: user.email ?? null },
      settings: {
        aiEnabled: this.config.ai.enabled,
        maxUploadBytes: this.config.maxUploadBytes,
        blockedExtensions: this.config.blockedExtensions,
        recycleRetentionDays: this.config.recycleRetentionDays,
        markings: [...MARKINGS],
        editableExtensions: [...TEXT_EDITABLE],
      },
      storageUsedBytes: await this.drive.storageUsed(user),
    };
  }
}
