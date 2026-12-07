// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { describe, expect, it } from 'vitest';

import { BadRequestError } from '../errors/errors.js';
import { assertValidName, copyName, extensionOf, nextAvailableName } from './names.js';

describe('assertValidName', () => {
  it('trims surrounding spaces', () => {
    expect(assertValidName('  Report.docx ')).toBe('Report.docx');
  });

  it.each([
    '',
    '   ',
    'a/b',
    'a\\b',
    'what?',
    'x:y',
    'quote"s',
    'pipe|d',
    'ends.',
    '..',
    'CON',
    'lpt1.txt',
  ])('rejects %j', (name) => {
    expect(() => assertValidName(name)).toThrow(BadRequestError);
  });

  it('rejects names over 255 characters', () => {
    expect(() => assertValidName('a'.repeat(256))).toThrow(BadRequestError);
  });
});

describe('extensionOf', () => {
  it.each([
    ['Report.DOCX', 'docx'],
    ['archive.tar.gz', 'gz'],
    ['README', ''],
    ['.bashrc', ''],
  ])('%s has extension %j', (name, ext) => {
    expect(extensionOf(name)).toBe(ext);
  });
});

describe('nextAvailableName', () => {
  it('keeps a free name', () => {
    expect(nextAvailableName('Plan.docx', ['Other.docx'])).toBe('Plan.docx');
  });

  it('numbers a taken name the way Windows does, ignoring case', () => {
    expect(nextAvailableName('Plan.docx', ['plan.DOCX'])).toBe('Plan (2).docx');
    expect(nextAvailableName('Plan.docx', ['Plan.docx', 'Plan (2).docx'])).toBe('Plan (3).docx');
  });

  it('keeps dots in folder names', () => {
    expect(nextAvailableName('v1.2', ['v1.2'], true)).toBe('v1.2 (2)');
  });

  it('does not stack numbers', () => {
    expect(nextAvailableName('Plan (2).docx', ['Plan (2).docx'])).toBe('Plan (3).docx');
  });
});

describe('copyName', () => {
  it('uses "- Copy", then numbers it', () => {
    expect(copyName('Plan.docx', ['Plan.docx'])).toBe('Plan - Copy.docx');
    expect(copyName('Plan.docx', ['Plan.docx', 'Plan - Copy.docx'])).toBe('Plan - Copy (2).docx');
  });

  it('keeps the name when copying into another folder where it is free', () => {
    expect(copyName('Plan.docx', [])).toBe('Plan.docx');
  });
});
