// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Readable } from 'node:stream';

/**
 * Where file contents live, one object per version. The filesystem is the only backend today;
 * an S3 backend implements this same interface.
 */
export interface BlobStore {
  init(): Promise<void>;
  putFile(key: string, sourcePath: string): Promise<void>;
  putBuffer(key: string, data: Buffer): Promise<void>;
  copy(fromKey: string, toKey: string): Promise<void>;
  /** Throws `NotFoundError` when the object is missing. `range` is inclusive, as in HTTP. */
  openRead(key: string, range?: ByteRange): Promise<Readable>;
  readBuffer(key: string): Promise<Buffer>;
  /** Runs `fn` with a local path to the object, for tools that need a real file. */
  withLocalFile<T>(key: string, fn: (path: string) => Promise<T>): Promise<T>;
  /** A key that is already gone is not an error. */
  delete(key: string): Promise<void>;
}

export interface ByteRange {
  start: number;
  end: number;
}

export function objectKeyFor(itemId: string, versionId: string): string {
  return `${itemId}/${versionId}`;
}
