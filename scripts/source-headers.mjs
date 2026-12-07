#!/usr/bin/env node
// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// Counsel's legend, in the two-line form every delivered surface carries. The year is the year of
// first publication and never rolls, so the header is identical in every file and every release.
const LEGEND = [
  'RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software',
  'License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.',
];

const lineComments = (prefix) => `${prefix}${LEGEND[0]}\n${prefix}${LEGEND[1]}\n`;

// Hand-written, first-party source only. Templates are left out: the Angular compiler drops
// HTML comments, and the one FreeMarker file renders the legend as page content instead.
const HEADERS = {
  '.ts': lineComments('// '),
  '.js': lineComments('// '),
  '.mjs': lineComments('// '),
  '.cjs': lineComments('// '),
  '.scss': lineComments('// '),
  '.py': lineComments('# '),
  '.sh': lineComments('# '),
  '.css': `/* ${LEGEND[0]}\n   ${LEGEND[1]} */\n`,
};

// Files whose first lines are fixed by something other than us.
const EXCLUDED = new Set([]);

function listSourceFiles() {
  const out = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const files = new Set();
  for (const path of out.split('\0')) {
    if (!path || !HEADERS[extname(path)] || EXCLUDED.has(path)) {
      continue;
    }
    const abs = resolve(ROOT, path);
    // lstat: a symlink's target is listed on its own, so the link itself is skipped.
    if (existsSync(abs) && lstatSync(abs).isFile()) {
      files.add(path);
    }
  }
  return [...files].sort();
}

function splitShebang(text) {
  if (!text.startsWith('#!')) {
    return ['', text];
  }
  const end = text.indexOf('\n');
  return end === -1 ? [`${text}\n`, ''] : [text.slice(0, end + 1), text.slice(end + 1)];
}

function inspect(path) {
  const text = readFileSync(resolve(ROOT, path), 'utf8');
  const header = HEADERS[extname(path)];
  const [shebang, body] = splitShebang(text);
  if (body.startsWith(header)) {
    return { path, status: 'ok' };
  }
  if (body.split('\n', 3).join('\n').includes('RazorX2 Proprietary')) {
    return { path, status: 'outdated' };
  }
  const rest = body.replace(/^(?:[ \t]*\n)+/, '');
  return { path, status: 'missing', fixed: `${shebang}${header}${rest ? `\n${rest}` : ''}` };
}

function main() {
  const args = process.argv.slice(2);
  const fix = args.includes('--fix');
  const unknown = args.filter((a) => a !== '--fix' && a !== '--check');
  if (unknown.length > 0) {
    console.error(`Unknown argument(s): ${unknown.join(' ')}\nUsage: source-headers.mjs [--check|--fix]`);
    process.exit(2);
  }

  const results = listSourceFiles().map(inspect);
  const missing = results.filter((r) => r.status === 'missing');
  const outdated = results.filter((r) => r.status === 'outdated');

  for (const { path } of outdated) {
    console.error(`outdated header, update it by hand: ${path}`);
  }
  if (fix) {
    for (const { path, fixed } of missing) {
      writeFileSync(resolve(ROOT, path), fixed);
    }
    console.log(`Added the proprietary legend to ${missing.length} of ${results.length} source file(s).`);
  } else {
    for (const { path } of missing) {
      console.error(`missing header: ${path}`);
    }
    if (missing.length > 0) {
      console.error(
        `\n${missing.length} of ${results.length} source file(s) lack the proprietary legend. Run \`task lint:headers:fix\` to add it.`,
      );
    } else {
      console.log(`All ${results.length} source file(s) carry the proprietary legend.`);
    }
  }
  process.exit(missing.length > 0 && !fix ? 1 : outdated.length > 0 ? 1 : 0);
}

main();
