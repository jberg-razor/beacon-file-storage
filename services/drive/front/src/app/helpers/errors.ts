// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { ResponseError } from '../api';

/** The JSON body the server sends with every error. */
export interface ApiErrorBody {
  message?: string;
  code?: string;
  existingItemId?: string;
}

/** An error with its HTTP status and parsed body, from the generated client or a raw request. */
export interface ApiFailure {
  status: number;
  body: ApiErrorBody;
}

const STATUS_MESSAGES: Record<number, string> = {
  404: 'That item no longer exists. It may have been moved or deleted.',
  413: 'The file is larger than this drive allows.',
  422: 'Some of the values weren’t accepted. Check them and try again.',
  503: 'That feature is turned off on this drive.',
};

const bodies = new WeakMap<Response, Promise<ApiErrorBody>>();

function readBody(response: Response): Promise<ApiErrorBody> {
  let body = bodies.get(response);
  if (!body) {
    body = response
      .clone()
      .json()
      .then((json: unknown) => (typeof json === 'object' && json !== null ? json : {}))
      .catch(() => ({}));
    bodies.set(response, body);
  }
  return body;
}

/** Status and body of a failed call, or null when the failure was not an HTTP answer. */
export async function apiFailure(err: unknown): Promise<ApiFailure | null> {
  if (err instanceof ResponseError) {
    return { status: err.response.status, body: await readBody(err.response) };
  }
  if (isApiFailure(err)) {
    return err;
  }
  return null;
}

function isApiFailure(err: unknown): err is ApiFailure {
  return typeof err === 'object' && err !== null && 'status' in err && 'body' in err;
}

/** A sentence to show the user for any failed call. */
export function messageFor(failure: ApiFailure | null, fallback: string): string {
  if (!failure) {
    return 'Beacon Drive can’t reach the server. Check your connection and try again.';
  }
  if (failure.status === 400 || failure.status === 409 || failure.status === 403) {
    return failure.body.message ?? fallback;
  }
  return STATUS_MESSAGES[failure.status] ?? failure.body.message ?? fallback;
}

export async function errorMessage(
  err: unknown,
  fallback = 'Something went wrong.',
): Promise<string> {
  return messageFor(await apiFailure(err), fallback);
}
