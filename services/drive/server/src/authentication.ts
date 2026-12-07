// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Request as ExRequest } from 'express';

import { getUser } from './auth/AuthService.js';
import type { User } from './auth/User.js';

// TSOA's `authenticationModule` needs a local module exporting `expressAuthentication`.
export async function expressAuthentication(
  request: ExRequest,
  _securityName: string,
  _scopes?: string[],
): Promise<User> {
  return getUser(request);
}
