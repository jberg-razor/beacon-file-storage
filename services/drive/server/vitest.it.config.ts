// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { defineConfig } from 'vitest/config';

// Integration tests need Postgres from `task infra:start`.
export default defineConfig({
  test: {
    include: ['src/**/*.it.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});
