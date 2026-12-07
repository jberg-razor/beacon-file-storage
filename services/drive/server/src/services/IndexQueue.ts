// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { getLogger } from '../logger.js';
import type { DriveItemRepository } from '../repositories/DriveItemRepository.js';
import type { BlobStore } from '../storage/BlobStore.js';
import { extractTextFromFile } from './TextExtractor.js';

const logger = getLogger(import.meta.url);

/** Extracts text one file at a time in the background, so a large upload batch can't swamp the CPU. */
export class IndexQueue {
  private tail: Promise<void> = Promise.resolve();
  private pending = 0;

  public constructor(
    private readonly items: DriveItemRepository,
    private readonly blobs: BlobStore,
  ) {}

  public enqueue(itemId: string, objectKey: string, extension: string): void {
    this.pending++;
    this.tail = this.tail
      .then(async () => {
        const result = await this.blobs.withLocalFile(objectKey, (file) =>
          extractTextFromFile(file, extension),
        );
        await this.items.setContentText(itemId, result.text, result.status);
      })
      .catch((err: unknown) => {
        logger.error({ err, itemId }, 'indexing failed');
      })
      .finally(() => {
        this.pending--;
      });
  }

  /** Resolves once everything queued so far has finished. For tests and shutdown. */
  public async drain(): Promise<void> {
    while (this.pending > 0) {
      await this.tail;
    }
  }
}
