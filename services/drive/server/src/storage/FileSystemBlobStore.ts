// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { NotFoundError } from '../errors/errors.js';
import type { BlobStore, ByteRange } from './BlobStore.js';

/** Keys are `<item uuid>/<version uuid>`, minted by the server, so nothing a user typed reaches a path. */
const KEY_PATTERN = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/;

/** File contents on the local filesystem, one file per version under the storage root. */
export class FileSystemBlobStore implements BlobStore {
  public constructor(private readonly root: string) {}

  public async init(): Promise<void> {
    await fs.promises.mkdir(this.root, { recursive: true });
  }

  /** Copies `sourcePath` in, through a temporary name so a crash never leaves half a file. */
  public async putFile(key: string, sourcePath: string): Promise<void> {
    const target = this.pathFor(key);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${randomUUID()}.partial`;
    await fs.promises.copyFile(sourcePath, temp);
    await fs.promises.rename(temp, target);
  }

  public async putBuffer(key: string, data: Buffer): Promise<void> {
    const target = this.pathFor(key);
    await fs.promises.mkdir(path.dirname(target), { recursive: true });
    const temp = `${target}.${randomUUID()}.partial`;
    await fs.promises.writeFile(temp, data);
    await fs.promises.rename(temp, target);
  }

  public async copy(fromKey: string, toKey: string): Promise<void> {
    await this.putFile(toKey, this.pathFor(fromKey));
  }

  /** Throws `NotFoundError` when the bytes are missing, so a download answers 404, not 500. */
  public async openRead(key: string, range?: ByteRange): Promise<Readable> {
    const file = this.pathFor(key);
    try {
      await fs.promises.access(file, fs.constants.R_OK);
    } catch {
      throw new NotFoundError();
    }
    return fs.createReadStream(file, range ? { start: range.start, end: range.end } : undefined);
  }

  public async readBuffer(key: string): Promise<Buffer> {
    return fs.promises.readFile(this.pathFor(key));
  }

  public async withLocalFile<T>(key: string, fn: (path: string) => Promise<T>): Promise<T> {
    return fn(this.pathFor(key));
  }

  /** Removes the bytes; a key that is already gone is not an error. */
  public async delete(key: string): Promise<void> {
    await fs.promises.rm(this.pathFor(key), { force: true });
    await fs.promises.rmdir(path.dirname(this.pathFor(key))).catch(() => undefined);
  }

  private pathFor(key: string): string {
    if (!KEY_PATTERN.test(key)) {
      throw new Error('invalid object key');
    }
    return path.join(this.root, key);
  }
}
