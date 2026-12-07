// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Pool } from 'pg';
import type { IocContainer, ServiceIdentifier } from 'tsoa';

import type { AuthService } from './auth/AuthService.js';
import { LocalAuthService } from './auth/LocalAuthService.js';
import type { Config } from './config.js';
import { DriveItemController } from './controllers/DriveItemController.js';
import { DriveViewController } from './controllers/DriveViewController.js';
import { MeController } from './controllers/MeController.js';
import { RecycleBinController } from './controllers/RecycleBinController.js';
import { createPool } from './db/pool.js';
import { ActivityRepository } from './repositories/ActivityRepository.js';
import { DriveItemRepository } from './repositories/DriveItemRepository.js';
import { DriveVersionRepository } from './repositories/DriveVersionRepository.js';
import { UserRepository } from './repositories/UserRepository.js';
import { AskService } from './services/AskService.js';
import { AuditService } from './services/AuditService.js';
import { ChatModelClient } from './services/ChatModelClient.js';
import { DriveService } from './services/DriveService.js';
import { IndexQueue } from './services/IndexQueue.js';
import type { BlobStore } from './storage/BlobStore.js';
import { FileSystemBlobStore } from './storage/FileSystemBlobStore.js';

export interface AppContext {
  config: Config;
  pool: Pool;
  blobs: BlobStore;
  authService: AuthService;
  driveService: DriveService;
  indexQueue: IndexQueue;
}

const controllers = new Map<unknown, unknown>();

/** Builds every service once and registers the controllers TSOA asks for. */
export function initIoc(config: Config): AppContext {
  const pool = createPool(config.databaseUrl);
  const blobs = new FileSystemBlobStore(config.storagePath);
  const items = new DriveItemRepository(pool);
  const versions = new DriveVersionRepository(pool);
  const activity = new ActivityRepository(pool);
  const users = new UserRepository(pool);
  const audit = new AuditService(activity);
  const indexQueue = new IndexQueue(items, blobs);
  const driveService = new DriveService(
    pool,
    items,
    versions,
    activity,
    blobs,
    audit,
    indexQueue,
    config,
  );
  const model = new ChatModelClient(config.ai.baseUrl, config.ai.model, config.ai.apiKey);
  const askService = new AskService(items, model, audit, config.ai.enabled);
  const authService = new LocalAuthService(users, config.auth.cookieName, config.auth.jwtSecret);

  controllers.clear();
  controllers.set(DriveItemController, new DriveItemController(driveService));
  controllers.set(DriveViewController, new DriveViewController(driveService, askService));
  controllers.set(RecycleBinController, new RecycleBinController(driveService));
  controllers.set(MeController, new MeController(driveService, config));

  return { config, pool, blobs, authService, driveService, indexQueue };
}

// TSOA's `iocModule` resolves controllers through this export.
export function iocContainer(): IocContainer {
  function get<T>(type: ServiceIdentifier<T>): T {
    const instance = controllers.get(type);
    if (instance === undefined) {
      throw new Error('controller requested before initIoc');
    }
    return instance as T;
  }

  return { get };
}
