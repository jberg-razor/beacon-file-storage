// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { NextFunction, Request as ExRequest, Response as ExResponse } from 'express';
import express, { json } from 'express';
import multer from 'multer';
import swaggerUi from 'swagger-ui-express';

import { RegisterRoutes } from '../dist/routes.js';
import type { RequestWithUser } from './auth/AuthService.js';
import { loadConfig } from './config.js';
import { migrate } from './db/migrate.js';
import { NotFoundError } from './errors/errors.js';
import type { AppContext } from './ioc.js';
import { initIoc } from './ioc.js';
import { getLogger, shutdownLogging } from './logger.js';
import { errorHandler } from './middleware/errorHandler.js';

const logger = getLogger(import.meta.url);

const SHUTDOWN_TIMEOUT_MS = 10_000;
const PURGE_INTERVAL_MS = 60 * 60 * 1000;
/** Editor saves carry the whole document as JSON. */
const JSON_BODY_LIMIT = '6mb';

async function run(): Promise<void> {
  const config = loadConfig();
  const ctx = initIoc(config);
  await migrate(ctx.pool);
  await ctx.blobs.init();

  const uploadDir = path.join(os.tmpdir(), 'beacon-drive-uploads');
  await fs.promises.mkdir(uploadDir, { recursive: true });
  const upload = multer({
    storage: multer.diskStorage({ destination: uploadDir }),
    limits: { fileSize: config.maxUploadBytes, files: 1 },
  });

  const app = express();
  app.disable('x-powered-by');
  app.get('/healthz', (_req: ExRequest, res: ExResponse) => {
    res.type('text/plain').send('ok\n');
  });
  app.use(json({ limit: JSON_BODY_LIMIT }));
  await applySwagger(app);

  app.use((req, res, next) => {
    ctx.authService.auth(req as RequestWithUser, res, next).catch(next);
  });

  RegisterRoutes(app, { multer: upload });

  app.use((_req: ExRequest, _res: ExResponse, next: NextFunction) => next(new NotFoundError()));
  app.use(errorHandler);

  const server = http.createServer(app);
  server.listen(config.port, () => {
    logger.info({ port: config.port }, 'listening');
  });

  const purgeTimer = setInterval(() => void purgeExpired(ctx), PURGE_INTERVAL_MS);
  void purgeExpired(ctx);
  registerGracefulShutdown(server, ctx, purgeTimer);
}

async function purgeExpired(ctx: AppContext): Promise<void> {
  try {
    const purged = await ctx.driveService.purgeExpired();
    if (purged > 0) {
      logger.info({ purged }, 'expired Recycle Bin entries removed');
    }
  } catch (err) {
    logger.error({ err }, 'Recycle Bin purge failed');
  }
}

/** Serves the generated spec at /docs, from dist/ in development and beside main.js once built. */
async function applySwagger(app: express.Express): Promise<void> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(here, '..', 'swagger.json'),
    path.join(here, '..', 'dist', 'swagger.json'),
  ];
  const specPath = candidates.find((p) => fs.existsSync(p));
  if (!specPath) {
    throw new Error('swagger.json not found; run npm run generate');
  }
  const spec = JSON.parse(await fs.promises.readFile(specPath, 'utf-8')) as object;
  app.get('/docs/swagger.json', (_req: ExRequest, res: ExResponse) => {
    res.json(spec);
  });
  const opts = { swaggerOptions: { url: '/docs/swagger.json' } };
  app.use('/docs', swaggerUi.serveFiles(undefined, opts), swaggerUi.setup(undefined, opts));
}

function registerGracefulShutdown(
  server: http.Server,
  ctx: AppContext,
  timer: NodeJS.Timeout,
): void {
  let shuttingDown = false;
  const exit = (code: number): void => {
    void shutdownLogging().finally(() => process.exit(code));
  };
  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info({ signal }, 'shutting down');
    clearInterval(timer);
    setTimeout(() => exit(1), SHUTDOWN_TIMEOUT_MS).unref();
    server.close(() => {
      void ctx.indexQueue
        .drain()
        .then(() => ctx.pool.end())
        .finally(() => exit(0));
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

run().catch((err: unknown) => {
  logger.fatal({ err }, 'failed to start');
  void shutdownLogging().finally(() => process.exit(1));
});
