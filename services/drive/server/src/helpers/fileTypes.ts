// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

const MIME_BY_EXTENSION: Record<string, string> = {
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  log: 'text/plain',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'application/yaml',
  yml: 'application/yaml',
  html: 'text/html',
  htm: 'text/html',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  zip: 'application/zip',
};

/** Extensions the in-browser text editor opens and saves. */
export const TEXT_EDITABLE = new Set([
  'txt',
  'md',
  'markdown',
  'csv',
  'tsv',
  'log',
  'json',
  'xml',
  'yaml',
  'yml',
]);

/** Plain-text types whose bytes are the searchable text. */
const PLAIN_TEXT = new Set([...TEXT_EDITABLE, 'html', 'htm']);

/** Types a browser would run as a page; served sandboxed so they cannot act as the signed-in user. */
const ACTIVE_CONTENT = new Set(['text/html', 'image/svg+xml', 'application/xml', 'text/xml']);

export function mimeTypeFor(extension: string, reported?: string): string {
  return MIME_BY_EXTENSION[extension] ?? (reported || 'application/octet-stream');
}

export function isPlainText(extension: string): boolean {
  return PLAIN_TEXT.has(extension);
}

export function isActiveContent(mimeType: string): boolean {
  return ACTIVE_CONTENT.has(mimeType);
}
