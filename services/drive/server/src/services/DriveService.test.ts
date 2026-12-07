// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { describe, expect, it } from 'vitest';

import { parseRange } from './DriveService.js';

describe('parseRange', () => {
  it.each([
    ['bytes=0-99', 1000, { start: 0, end: 99 }],
    ['bytes=500-', 1000, { start: 500, end: 999 }],
    ['bytes=-100', 1000, { start: 900, end: 999 }],
    ['bytes=900-5000', 1000, { start: 900, end: 999 }],
    ['bytes=-5000', 1000, { start: 0, end: 999 }],
  ])('%s of %d bytes', (header, size, expected) => {
    expect(parseRange(header, size)).toEqual(expected);
  });

  it.each([undefined, '', 'bytes=-', 'bytes=10-5', 'bytes=0-1,5-9', 'items=0-5', 'bytes=-0'])(
    'reads the whole file for %j',
    (header) => {
      expect(parseRange(header, 1000)).toBeNull();
    },
  );

  it('reads the whole file when it is empty', () => {
    expect(parseRange('bytes=0-10', 0)).toBeNull();
  });
});
