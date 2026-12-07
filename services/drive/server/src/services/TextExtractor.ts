// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import fs from 'node:fs';

import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

import type { IndexStatus } from '../domain/DriveItem.js';
import { isPlainText } from '../helpers/fileTypes.js';
import { getLogger } from '../logger.js';

const logger = getLogger(import.meta.url);

/** Kept well under Postgres' 1 MB tsvector limit; the rest of a long file is not searchable yet. */
export const MAX_INDEXED_CHARS = 200_000;
const MAX_PLAIN_TEXT_BYTES = 5 * 1024 * 1024;

export interface Extraction {
  status: Extract<IndexStatus, 'indexed' | 'unsupported' | 'failed'>;
  text: string | null;
}

function clean(text: string): string {
  return text
    .replaceAll('\u0000', '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, MAX_INDEXED_CHARS);
}

/** Reads the words out of a stored file for search and Ask Beacon. Never throws. */
export async function extractTextFromFile(
  filePath: string,
  extension: string,
): Promise<Extraction> {
  try {
    if (isPlainText(extension)) {
      const stat = await fs.promises.stat(filePath);
      if (stat.size > MAX_PLAIN_TEXT_BYTES) {
        const handle = await fs.promises.open(filePath, 'r');
        try {
          const buffer = Buffer.alloc(MAX_INDEXED_CHARS * 2);
          const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
          return { status: 'indexed', text: clean(buffer.subarray(0, bytesRead).toString('utf8')) };
        } finally {
          await handle.close();
        }
      }
      const raw = await fs.promises.readFile(filePath, 'utf8');
      const text = extension === 'html' || extension === 'htm' ? stripTags(raw) : raw;
      return { status: 'indexed', text: clean(text) };
    }
    if (extension === 'docx') {
      const result = await mammoth.extractRawText({ path: filePath });
      return { status: 'indexed', text: clean(result.value) };
    }
    if (extension === 'pdf') {
      const data = new Uint8Array(await fs.promises.readFile(filePath));
      const pdf = await getDocumentProxy(data);
      const { text } = await extractText(pdf, { mergePages: true });
      return { status: 'indexed', text: clean(text) };
    }
    return { status: 'unsupported', text: null };
  } catch (err) {
    logger.warn({ err, extension }, 'text extraction failed');
    return { status: 'failed', text: null };
  }
}

function stripTags(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}
