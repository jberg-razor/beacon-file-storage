// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import path from 'node:path';

import { ensureDotEnvLoaded, EnvSchema } from './env.js';

/** The only signing secret a local deployment may use; never accepted elsewhere (see env.ts). */
const LOCAL_JWT_SECRET = 'beacon-drive-local-development-secret-not-for-production';

export interface Config {
  env: string;
  port: number;
  logLevel: string;
  logPretty: boolean;
  auth: { mode: 'local'; jwtSecret: string; cookieName: string };
  databaseUrl: string;
  storagePath: string;
  maxUploadBytes: number;
  blockedExtensions: string[];
  recycleRetentionDays: number;
  ai: { enabled: boolean; baseUrl: string; model: string; apiKey: string | undefined };
}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): Config {
  ensureDotEnvLoaded();
  const env = EnvSchema.parse(source);
  return {
    env: env.BAI_ENV,
    port: env.BAI_PORT,
    logLevel: env.BAI_LOG_LEVEL,
    logPretty: env.BAI_LOG_PRETTY,
    auth: {
      mode: env.BAI_AUTH,
      jwtSecret: env.BAI_AUTH_JWT_SECRET ?? LOCAL_JWT_SECRET,
      cookieName: `${env.BAI_ENV}.drive-session`,
    },
    databaseUrl: env.BAI_DRIVE_DATABASE_URL,
    storagePath: path.resolve(env.BAI_DRIVE_STORAGE_PATH),
    maxUploadBytes: env.BAI_DRIVE_MAX_UPLOAD_BYTES,
    blockedExtensions: env.BAI_DRIVE_BLOCKED_EXTENSIONS,
    recycleRetentionDays: env.BAI_DRIVE_RECYCLE_RETENTION_DAYS,
    ai: {
      enabled: env.BAI_DRIVE_AI_ENABLED,
      baseUrl: env.BAI_DRIVE_AI_BASE_URL.replace(/\/+$/, ''),
      model: env.BAI_DRIVE_AI_MODEL,
      apiKey: env.BAI_DRIVE_AI_API_KEY,
    },
  };
}
