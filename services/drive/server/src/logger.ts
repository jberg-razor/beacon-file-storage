// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { Logger } from 'pino';
import pino from 'pino';

import { ensureDotEnvLoaded } from './env.js';

ensureDotEnvLoaded();

const pretty = process.env.BAI_LOG_PRETTY === 'true' || process.env.BAI_ENV === 'local';
const SRC_ROOT = path.dirname(fileURLToPath(import.meta.url));

const baseLogger = pino({
  level: process.env.BAI_LOG_LEVEL ?? 'info',
  base: { service: process.env.BAI_SERVICE_NAME ?? 'drive-server' },
  ...(pretty
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname,service',
          },
        },
      }
    : {}),
});

/** A logger named after the calling module: pass `import.meta.url`. */
export function getLogger(moduleUrl: string): Logger {
  const file = fileURLToPath(moduleUrl);
  const name = path.relative(SRC_ROOT, file).replace(/\.(ts|js)$/, '');
  return baseLogger.child({ name });
}

export async function shutdownLogging(): Promise<void> {
  await new Promise<void>((resolve) => baseLogger.flush(() => resolve()));
}
