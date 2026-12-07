// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { NextFunction, Request as ExRequest, Response as ExResponse } from 'express';

import { UnauthorizedError } from '../errors/errors.js';
import type { User } from './User.js';

export type RequestWithUser = ExRequest & { user?: User };

/** Paths served before sign-in. */
const WHITELIST = ['/healthz', '/docs'];

export function isAuthWhitelisted(path: string): boolean {
  return WHITELIST.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Signs the request in, or refuses it, before any route runs. */
export interface AuthService {
  auth(req: RequestWithUser, res: ExResponse, next: NextFunction): Promise<void>;
}

/** The user the auth middleware already verified. Throws when the request is not signed in. */
export function getUser(req: ExRequest): User {
  const user = (req as RequestWithUser).user;
  if (!user) {
    throw new UnauthorizedError();
  }
  return user;
}
