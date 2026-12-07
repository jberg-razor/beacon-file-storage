// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

// @ts-check
import eslint from "@eslint/js";
import stylistic from '@stylistic/eslint-plugin';
import simpleSort from "eslint-plugin-simple-import-sort";
import unusedImports from "eslint-plugin-unused-imports";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

import { localPlugin } from "../../../eslint-local-plugin.js";
import { tsRules } from "../../../eslint-common-rules.js";

export default defineConfig([
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      tseslint.configs.stylistic,
      {
        languageOptions: {
          parserOptions: {
            projectService: true
          }
        }
      }
    ],
    plugins: {
      '@stylistic': stylistic,
      "unused-imports": unusedImports,
      "simple-import-sort": simpleSort,
      'local': localPlugin,
    },
    rules: {
      ...tsRules
    },
  },
  {
    files: ["**/*.test.ts", "**/*.it.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/unbound-method": "off",
    },
  },
]);
