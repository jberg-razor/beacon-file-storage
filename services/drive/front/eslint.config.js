// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

// @ts-check
import eslint from "@eslint/js";
import stylistic from '@stylistic/eslint-plugin';
import angular from "angular-eslint";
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
      angular.configs.tsRecommended,
      {
        languageOptions: {
          parserOptions: {
            projectService: true
          }
        }
      }
    ],
    processor: angular.processInlineTemplates,
    plugins: {
      '@stylistic': stylistic,
      "unused-imports": unusedImports,
      "simple-import-sort": simpleSort,
      'local': localPlugin,
    },
    rules: {
      ...tsRules,
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
      "@angular-eslint/no-output-on-prefix": "error",
    },
  },
  {
    files: ["**/*.spec.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      angular.configs.templateRecommended,
      angular.configs.templateAccessibility,
    ],
    rules: {},
  },
]);
