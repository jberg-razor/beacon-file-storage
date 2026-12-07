// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { BadRequestError } from '../errors/errors.js';

/** Windows refuses these, so a downloaded file must not carry them either. */
// eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
const FORBIDDEN_CHARS = /[\\/:*?"<>|\u0000-\u001f]/;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_NAME_LENGTH = 255;

/** Trims the name and throws `BadRequestError` with a message fit to show the user. */
export function assertValidName(raw: string): string {
  const name = raw.trim();
  if (name.length === 0) {
    throw new BadRequestError('Enter a name');
  }
  if (name.length > MAX_NAME_LENGTH) {
    throw new BadRequestError('A name can be at most 255 characters');
  }
  if (FORBIDDEN_CHARS.test(name)) {
    throw new BadRequestError('A name can’t contain any of these characters: \\ / : * ? " < > |');
  }
  if (name === '.' || name === '..' || name.endsWith('.')) {
    throw new BadRequestError('A name can’t end with a period');
  }
  if (RESERVED.test(name)) {
    throw new BadRequestError('That name is reserved by Windows; choose another');
  }
  return name;
}

/** Lower-case extension without the dot; empty for none. `.bashrc` has no extension. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function splitName(name: string, isFolder: boolean): { stem: string; ext: string } {
  const dot = name.lastIndexOf('.');
  if (isFolder || dot <= 0) {
    return { stem: name, ext: '' };
  }
  return { stem: name.slice(0, dot), ext: name.slice(dot) };
}

/** Windows' "Keep both" naming: `Report.docx`, then `Report (2).docx`, `Report (3).docx`. */
export function nextAvailableName(name: string, taken: string[], isFolder = false): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) {
    return name;
  }
  const { stem, ext } = splitName(name, isFolder);
  const base = stem.replace(/ \(\d+\)$/, '');
  for (let n = 2; ; n++) {
    const candidate = `${base} (${n})${ext}`;
    if (!used.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

/** Windows' copy naming: `Report - Copy.docx`, then `Report - Copy (2).docx`. */
export function copyName(name: string, taken: string[], isFolder = false): string {
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(name.toLowerCase())) {
    return name;
  }
  const { stem, ext } = splitName(name, isFolder);
  return nextAvailableName(`${stem} - Copy${ext}`, taken, isFolder);
}
