// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

/** Invalid input from the caller. Mapped to 400 with the message shown to the user. */
export class BadRequestError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'BadRequestError';
  }
}

/** Unknown id, or a record the caller may not see: both answer 404 so neither confirms it exists. */
export class NotFoundError extends Error {
  public constructor(message = 'Not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

/** Machine-readable reason a write conflicts, so the client can offer the right choices. */
export type ConflictCode = 'name-taken' | 'version-changed';

export class ConflictError extends Error {
  public constructor(
    message: string,
    public readonly code: ConflictCode,
    public readonly existingItemId?: string,
  ) {
    super(message);
    this.name = 'ConflictError';
  }
}

/** A signed-in caller who is refused: 403, never 401. */
export class ForbiddenError extends Error {
  public constructor(message = 'Forbidden') {
    super(message);
    this.name = 'ForbiddenError';
  }
}

/** A request that is not signed in. */
export class UnauthorizedError extends Error {
  public constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

/** A feature switched off by configuration. */
export class ServiceUnavailableError extends Error {
  public constructor(message: string) {
    super(message);
    this.name = 'ServiceUnavailableError';
  }
}
