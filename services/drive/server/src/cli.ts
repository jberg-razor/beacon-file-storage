// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { loadConfig } from './config.js';
import { migrate } from './db/migrate.js';
import { initIoc } from './ioc.js';
import { getLogger, shutdownLogging } from './logger.js';

const logger = getLogger(import.meta.url);

const COMMANDS: Record<string, string> = {
  migrate: 'Apply pending database migrations',
  'purge-expired': 'Remove Recycle Bin entries older than the retention period',
};

async function main(command: string | undefined): Promise<void> {
  if (!command || !(command in COMMANDS)) {
    process.stderr.write(
      `Usage: npm run cli -- <command>\n\n${Object.entries(COMMANDS)
        .map(([name, desc]) => `  ${name.padEnd(16)}${desc}`)
        .join('\n')}\n`,
    );
    process.exitCode = 1;
    return;
  }
  const ctx = initIoc(loadConfig());
  try {
    if (command === 'migrate') {
      const ran = await migrate(ctx.pool);
      logger.info({ applied: ran.length }, 'migrations complete');
    } else {
      await migrate(ctx.pool);
      const purged = await ctx.driveService.purgeExpired();
      logger.info({ purged }, 'purge complete');
    }
  } finally {
    await ctx.pool.end();
  }
}

main(process.argv[2])
  .catch((err: unknown) => {
    logger.error({ err }, 'command failed');
    process.exitCode = 1;
  })
  .finally(() => void shutdownLogging());
