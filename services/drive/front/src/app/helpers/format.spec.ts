// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import {
  baseNameLength,
  extensionOf,
  fileIconUrl,
  formatDate,
  formatSize,
  nameProblem,
  typeLabel,
  uniqueName,
} from './format';

describe('formatSize', () => {
  it('shows bytes below one kilobyte', () => {
    expect(formatSize(0)).toBe('0 bytes');
    expect(formatSize(1)).toBe('1 byte');
    expect(formatSize(812)).toBe('812 bytes');
  });

  it('keeps one decimal below ten and rounds above', () => {
    expect(formatSize(6880)).toBe('6.7 KB');
    expect(formatSize(2048)).toBe('2 KB');
    expect(formatSize(188_404)).toBe('184 KB');
    expect(formatSize(412_880_002)).toBe('394 MB');
    expect(formatSize(5 * 1024 ** 3)).toBe('5 GB');
  });

  it('treats invalid sizes as empty', () => {
    expect(formatSize(-5)).toBe('0 bytes');
    expect(formatSize(Number.NaN)).toBe('0 bytes');
  });
});

describe('formatDate', () => {
  const now = new Date(2026, 11, 4, 10, 30);

  it('says Today and Yesterday like Explorer', () => {
    expect(formatDate(new Date(2026, 11, 4, 9, 12), now)).toBe('Today 9:12 AM');
    expect(formatDate(new Date(2026, 11, 3, 16, 2), now)).toBe('Yesterday 4:02 PM');
  });

  it('shows the full date otherwise', () => {
    expect(formatDate(new Date(2026, 10, 18, 9, 15), now)).toBe('11/18/2026 9:15 AM');
  });

  it('is empty for missing dates', () => {
    expect(formatDate(null, now)).toBe('');
  });
});

describe('file types', () => {
  it('labels folders and known extensions', () => {
    expect(typeLabel({ kind: 'folder', extension: '' })).toBe('File folder');
    expect(typeLabel({ kind: 'file', extension: 'docx' })).toBe('Word Document');
    expect(typeLabel({ kind: 'file', extension: 'xyz' })).toBe('XYZ File');
    expect(typeLabel({ kind: 'file', extension: '' })).toBe('File');
  });

  it('picks an icon, falling back to a plain document', () => {
    expect(fileIconUrl('PDF')).toBe('filetypes/pdf.svg');
    expect(fileIconUrl('weird')).toBe('filetypes/document.svg');
  });

  it('reads extensions, ignoring dotfiles', () => {
    expect(extensionOf('Report.Final.DOCX')).toBe('docx');
    expect(extensionOf('.env')).toBe('');
    expect(extensionOf('README')).toBe('');
  });
});

describe('names', () => {
  it('selects the name without its extension when renaming', () => {
    expect(baseNameLength('Budget.xlsx', false)).toBe(6);
    expect(baseNameLength('v1.2 notes', true)).toBe(10);
  });

  it('rejects the characters Windows rejects', () => {
    expect(nameProblem('a/b')).toContain('can’t contain');
    expect(nameProblem('   ')).toBe('Type a name.');
    expect(nameProblem('Plan.md')).toBeNull();
  });

  it('numbers a taken name', () => {
    expect(uniqueName('New folder', ['Other'])).toBe('New folder');
    expect(uniqueName('New folder', ['new folder', 'New folder (2)'])).toBe('New folder (3)');
    expect(uniqueName('Notes.md', ['Notes.md'])).toBe('Notes (2).md');
  });
});
