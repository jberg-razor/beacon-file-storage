// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { NextFunction, Request, Response } from 'express';
import { isHttpError } from 'http-errors';
import { MulterError } from 'multer';
import { ValidateError } from 'tsoa';

import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
} from '../errors/errors.js';
import { getLogger } from '../logger.js';

const logger = getLogger(import.meta.url);

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    logger.error({ err }, 'error after the response started');
    res.end();
    return;
  }
  if (err instanceof ValidateError) {
    logger.warn({ fields: Object.keys(err.fields) }, 'validation failed');
    res.status(422).json({ message: 'Validation failed', fields: err.fields });
    return;
  }
  if (err instanceof BadRequestError) {
    res.status(400).json({ message: err.message });
    return;
  }
  if (err instanceof MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    res.status(tooLarge ? 413 : 400).json({
      message: tooLarge ? 'The file is larger than this drive allows' : 'The upload was not valid',
    });
    return;
  }
  if (err instanceof NotFoundError) {
    res.status(404).json({ message: 'Not found' });
    return;
  }
  if (err instanceof ConflictError) {
    res
      .status(409)
      .json({ message: err.message, code: err.code, existingItemId: err.existingItemId });
    return;
  }
  if (err instanceof ForbiddenError) {
    res.status(403).json({ message: err.message });
    return;
  }
  if (err instanceof UnauthorizedError) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }
  if (err instanceof ServiceUnavailableError) {
    res.status(503).json({ message: err.message });
    return;
  }
  if (isHttpError(err) && err.expose) {
    res.status(err.status).json({ message: err.message });
    return;
  }
  logger.error({ err }, 'unhandled error');
  res.status(500).json({ message: 'Something went wrong' });
}
