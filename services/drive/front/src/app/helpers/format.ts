// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

const SIZE_UNITS = ['bytes', 'KB', 'MB', 'GB', 'TB'];

/** A size the way Explorer shows it: "0 bytes", "812 bytes", "6.7 KB", "394 MB". */
export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 bytes';
  }
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit++;
  }
  if (unit === 0) {
    return `${value} ${value === 1 ? 'byte' : 'bytes'}`;
  }
  const shown =
    value < 10 ? value.toFixed(1).replace(/\.0$/, '') : Math.round(value).toLocaleString('en-US');
  return `${shown} ${SIZE_UNITS[unit]}`;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/** "Today 9:12 AM", "Yesterday 4:02 PM", or "11/18/2026 9:15 AM", as Explorer's Date modified. */
export function formatDate(date: Date | string | null | undefined, now: Date = new Date()): string {
  if (date == null) {
    return '';
  }
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (sameDay(d, now)) {
    return `Today ${time}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) {
    return `Yesterday ${time}`;
  }
  const day = d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
  return `${day} ${time}`;
}

const ICON_FILE: Record<string, string> = {
  doc: 'word',
  docx: 'word',
  dotx: 'word',
  odt: 'word',
  rtf: 'word',
  xls: 'excel',
  xlsx: 'excel',
  ods: 'excel',
  ppt: 'powerpoint',
  pptx: 'powerpoint',
  potx: 'powerpoint',
  odp: 'powerpoint',
  pdf: 'pdf',
  md: 'markdown',
  markdown: 'markdown',
  csv: 'csv',
  tsv: 'csv',
  json: 'json',
  xml: 'xml',
  html: 'html',
  htm: 'html',
  css: 'css',
  scss: 'css',
  png: 'image',
  jpg: 'image',
  jpeg: 'image',
  gif: 'image',
  webp: 'image',
  bmp: 'image',
  svg: 'image',
  heic: 'image',
  tif: 'image',
  tiff: 'image',
  mp4: 'video',
  mov: 'video',
  webm: 'video',
  mkv: 'video',
  avi: 'video',
  mp3: 'audio',
  wav: 'audio',
  m4a: 'audio',
  ogg: 'audio',
  flac: 'audio',
  py: 'python',
  js: 'javascript',
  mjs: 'javascript',
  ts: 'typescript',
  java: 'java',
  kt: 'kotlin',
  go: 'go',
  rs: 'rust',
  rb: 'ruby',
  php: 'php',
  c: 'c',
  h: 'h',
  cpp: 'cpp',
  hpp: 'hpp',
  cs: 'csharp',
  swift: 'swift',
  scala: 'scala',
  r: 'r',
  sh: 'console',
  ps1: 'console',
  sql: 'database',
  db: 'database',
  toml: 'toml',
  tf: 'terraform',
  yaml: 'yaml',
  yml: 'yaml',
  txt: 'document',
  log: 'document',
};

/** The file-type SVG under public/filetypes for an extension. */
export function fileIconUrl(extension: string): string {
  return `filetypes/${ICON_FILE[extension.toLowerCase()] ?? 'document'}.svg`;
}

const TYPE_LABEL: Record<string, string> = {
  docx: 'Word Document',
  doc: 'Word 97-2003 Document',
  dotx: 'Word Template',
  odt: 'OpenDocument Text',
  xlsx: 'Excel Worksheet',
  xls: 'Excel 97-2003 Worksheet',
  pptx: 'PowerPoint Presentation',
  ppt: 'PowerPoint 97-2003 Presentation',
  pdf: 'PDF Document',
  md: 'Markdown File',
  markdown: 'Markdown File',
  csv: 'CSV File',
  txt: 'Text Document',
  json: 'JSON File',
  png: 'PNG Image',
  jpg: 'JPEG Image',
  jpeg: 'JPEG Image',
  gif: 'GIF Image',
  webp: 'WebP Image',
  svg: 'SVG Image',
  mp4: 'MP4 Video',
  mov: 'QuickTime Video',
  webm: 'WebM Video',
  mp3: 'MP3 Audio',
  wav: 'WAV Audio',
  m4a: 'MPEG-4 Audio',
  zip: 'Compressed (zipped) Folder',
  vsdx: 'Visio Drawing',
  html: 'HTML Document',
};

/** Explorer's Type column: "File folder", "Word Document", or "XYZ File". */
export function typeLabel(item: { kind: string; extension: string }): string {
  if (item.kind === 'folder') {
    return 'File folder';
  }
  const ext = item.extension.toLowerCase();
  return TYPE_LABEL[ext] ?? (ext ? `${ext.toUpperCase()} File` : 'File');
}

/** The lower-case extension of a file name, without the dot; empty when there is none. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** Length of the part of a name before its extension, so rename can select just that part. */
export function baseNameLength(name: string, isFolder: boolean): number {
  const dot = name.lastIndexOf('.');
  return isFolder || dot <= 0 ? name.length : dot;
}

const INVALID_NAME = /[\\/:*?"<>|]/;

/** Windows' own message for a name it cannot use, or null when the name is fine. */
export function nameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return 'Type a name.';
  }
  if (INVALID_NAME.test(trimmed)) {
    return 'A file name can’t contain any of these characters: \\ / : * ? " < > |';
  }
  if (trimmed === '.' || trimmed === '..') {
    return 'That name is reserved. Choose another one.';
  }
  return null;
}

/** "New folder", or "New folder (2)" and so on when that name is already used. */
export function uniqueName(base: string, taken: Iterable<string>): string {
  const lower = new Set([...taken].map((n) => n.toLowerCase()));
  if (!lower.has(base.toLowerCase())) {
    return base;
  }
  const dot = base.lastIndexOf('.');
  const stem = dot > 0 ? base.slice(0, dot) : base;
  const ext = dot > 0 ? base.slice(dot) : '';
  for (let i = 2; ; i++) {
    const candidate = `${stem} (${i})${ext}`;
    if (!lower.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
}

/** "1 item", "3 items". */
export function plural(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`;
}
