// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { parse as parseCookies } from 'cookie';
import type { NextFunction, Response as ExResponse } from 'express';
import { jwtVerify, SignJWT } from 'jose';

import { getLogger } from '../logger.js';
import type { UserRepository } from '../repositories/UserRepository.js';
import type { AuthService, RequestWithUser } from './AuthService.js';
import { isAuthWhitelisted } from './AuthService.js';
import type { User } from './User.js';
import { UserSchema } from './User.js';

const logger = getLogger(import.meta.url);

/** Same id as BeaconAI's Local User, so a later merge keeps this user's files. */
export const LOCAL_USER: User = {
  id: '00000000-0000-4000-8000-000000000001',
  displayName: 'Local User',
  username: 'local',
  email: 'local@localhost',
  isAdmin: true,
};

/** Development sign-in: every visitor is the Local User, carried in a signed session cookie. */
export class LocalAuthService implements AuthService {
  private readonly secret: Uint8Array;

  public constructor(
    private readonly users: UserRepository,
    private readonly cookieName: string,
    jwtSecret: string,
  ) {
    this.secret = new TextEncoder().encode(jwtSecret);
  }

  public async auth(req: RequestWithUser, res: ExResponse, next: NextFunction): Promise<void> {
    if (isAuthWhitelisted(req.path)) {
      return next();
    }
    const existing = await this.userFromCookie(req);
    if (existing) {
      req.user = existing;
      return next();
    }
    await this.users.upsert(LOCAL_USER);
    const token = await new SignJWT(UserSchema.parse(LOCAL_USER))
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime('8h')
      .sign(this.secret);
    res.cookie(this.cookieName, token, { httpOnly: true, sameSite: 'lax', path: '/' });
    req.user = LOCAL_USER;
    next();
  }

  private async userFromCookie(req: RequestWithUser): Promise<User | undefined> {
    const token = parseCookies(req.headers.cookie ?? '')[this.cookieName];
    if (!token) {
      return undefined;
    }
    try {
      const { payload } = await jwtVerify(token, this.secret);
      return UserSchema.parse(payload);
    } catch (err) {
      logger.debug({ err }, 'session cookie rejected');
      return undefined;
    }
  }
}
