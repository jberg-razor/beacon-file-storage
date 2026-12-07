// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import dotenv from 'dotenv';
import z from 'zod';

let dotEnvLoaded = false;

/** Loads `.env` from the working directory once; real environment variables win. */
export function ensureDotEnvLoaded(): void {
  if (!dotEnvLoaded) {
    dotenv.config({ quiet: true });
    dotEnvLoaded = true;
  }
}

export const zodTrueFalseBoolean = z.enum(['true', 'false']).transform((v) => v === 'true');

const csvList = z.string().transform((v) =>
  v
    .split(',')
    .map((s) => s.trim().toLowerCase().replace(/^\./, ''))
    .filter((s) => s.length > 0),
);

export const EnvSchema = z
  .object({
    BAI_ENV: z
      .string()
      .min(1)
      .default('local')
      .describe(
        'Name of this deployment, such as `local`, `test` or `prod`. It prefixes the session cookie name.',
      ),
    BAI_PORT: z.coerce
      .number()
      .int()
      .positive()
      .default(3100)
      .describe('Port the Drive server listens on.'),
    BAI_LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
      .default('info')
      .describe('Lowest severity written to the log.'),
    BAI_LOG_PRETTY: zodTrueFalseBoolean
      .default(false)
      .describe('Write human-readable log lines instead of JSON. For local development only.'),
    BAI_AUTH: z
      .enum(['local'])
      .default('local')
      .describe(
        'How users sign in. `local` signs every visitor in as one built-in Local User and is for development only.',
      ),
    BAI_AUTH_JWT_SECRET: z
      .string()
      .min(32)
      .optional()
      .describe(
        'Secret that signs session cookies, at least 32 characters. Required unless `BAI_ENV` is `local`.',
      ),
    BAI_DRIVE_DATABASE_URL: z
      .url()
      .default('postgres://beaconai:beaconai@localhost:5433/drive')
      .describe(
        'PostgreSQL connection URL for Drive metadata: folders, files, versions and activity.',
      ),
    BAI_DRIVE_STORAGE_PATH: z
      .string()
      .min(1)
      .default('.data/storage')
      .describe('Directory that holds file contents. Mount persistent storage here.'),
    BAI_DRIVE_MAX_UPLOAD_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .default(524_288_000)
      .describe('Largest file a user can upload, in bytes.'),
    BAI_DRIVE_BLOCKED_EXTENSIONS: csvList
      .default(['exe', 'msi', 'bat', 'cmd', 'com', 'scr', 'vbs', 'ps1'])
      .describe('Comma-separated file extensions that cannot be uploaded, such as `exe,msi`.'),
    BAI_DRIVE_RECYCLE_RETENTION_DAYS: z.coerce
      .number()
      .int()
      .positive()
      .default(30)
      .describe('Days a deleted item stays in the Recycle Bin before it is removed for good.'),
    BAI_DRIVE_AI_ENABLED: zodTrueFalseBoolean
      .default(true)
      .describe('Show Ask Beacon. When `false`, the panel is hidden and the ask endpoint refuses.'),
    BAI_DRIVE_AI_BASE_URL: z
      .url()
      .default('http://localhost:11434/v1')
      .describe(
        'Base URL of an OpenAI-compatible API that serves `/chat/completions` for Ask Beacon.',
      ),
    BAI_DRIVE_AI_MODEL: z
      .string()
      .min(1)
      .default('gemma4:e2b')
      .describe('Model id that Ask Beacon sends to the API at `BAI_DRIVE_AI_BASE_URL`.'),
    BAI_DRIVE_AI_API_KEY: z
      .string()
      .optional()
      .describe('Bearer token for the Ask Beacon model API, when it requires one.'),
  })
  .superRefine((env, ctx) => {
    if (env.BAI_ENV !== 'local' && env.BAI_AUTH_JWT_SECRET === undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['BAI_AUTH_JWT_SECRET'],
        message: 'BAI_AUTH_JWT_SECRET is required unless BAI_ENV is local',
      });
    }
  });

export type Env = z.infer<typeof EnvSchema>;
