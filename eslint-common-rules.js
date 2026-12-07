// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

/** @satisfies {import('eslint').Linter.RulesRecord} */
export const tsRules = /** @type {const} */ ({
  curly: ["error", "all"],
  "brace-style": ["error", "1tbs", { allowSingleLine: false }],
  "@typescript-eslint/explicit-member-accessibility": "error",
  "@typescript-eslint/no-misused-promises": ["error", {checksVoidReturn: {arguments:false}}],
  "@typescript-eslint/no-floating-promises": "error",
  "eqeqeq": ["error", "always", {"null": "ignore"}],
  "@typescript-eslint/require-await": "off",
  "simple-import-sort/imports": "error",
  "@typescript-eslint/explicit-function-return-type": [
    "error",
    { allowExpressions: true },
  ],
  "@typescript-eslint/no-inferrable-types": "error",
  "no-unused-vars": "off",
  "@typescript-eslint/no-unused-vars": "off",
  "unused-imports/no-unused-imports": "error",
  "unused-imports/no-unused-vars": [
        "warn",
        { "vars": "all", "varsIgnorePattern": "^_", "args": "after-used", "argsIgnorePattern": "^_" }
      ],
  "@stylistic/lines-between-class-members": [
    "error",
    {
      enforce: [
        { blankLine: "always", prev: "*", next: "method" },
        { blankLine: "always", prev: "method", next: "*" },
      ],
    },
  ],
  "@stylistic/padding-line-between-statements": [
    "error",
    { blankLine: "always", prev: "*", next: "class" },
    { blankLine: "always", prev: "*", next: "interface" },
    { blankLine: "always", prev: "*", next: "function" },
    { blankLine: "always", prev: "class", next: "*" },
    { blankLine: "always", prev: "interface", next: "*" },
    { blankLine: "always", prev: "function", next: "*" },
  ],
  "@typescript-eslint/consistent-type-imports": [
    "error",
    { prefer: "type-imports", fixStyle: "separate-type-imports" },
  ],
  "@typescript-eslint/no-import-type-side-effects": "error",
  "local/no-inline-type-import": "error",
  // Log sanitization cannot see inside a message string; ids are fine, but say so as fields.
  "local/no-interpolated-log-message": "error",
  "@typescript-eslint/no-non-null-assertion": "error",
  "no-console": [
    "error",
    {
      allow: ["warn", "error"],
    },
  ],
  "object-shorthand": ["error", "properties"],
});
