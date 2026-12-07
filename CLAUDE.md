# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. Service-specific rules live in each service's own `CLAUDE.md`.

## Response Preferences

Use ASD-STE100 Simplified Technical English when explaining technical problems or long ideas. Write **American English** everywhere: code, comments, identifiers, error messages, env var descriptions, docs and replies (*behavior*, *color*, *canceled*, *-ize*).

## IMPORTANT: Code Changes Go Through the Editor Tools

Create or change source files only with the Edit / Write tools, so each change appears as a reviewable diff. Never use a shell or script to rewrite source: no `sed -i`, `awk`, `perl -pi`, `>`/`>>` redirects, `tee`, heredocs, `python -c`/`node -e`, or a throwaway script. Commands that generate files as a side effect (`npm run generate`, formatters) are fine.

## Project Overview

**Beacon Drive**: a Windows Explorer-style file drive in the BeaconAI style, for customers who work in Windows but have no Office 365. Users upload and keep files of any type, create Markdown and text documents, and ask questions about their files (**Ask Beacon**). It is built to the conventions of rag-in-a-box so it can merge into that repository later as `services/drive/`.

Env vars use the `BAI_` prefix (Drive-specific ones `BAI_DRIVE_`), npm packages the `@bai/` scope, and Docker images and Compose projects `beaconai-`.

## Service Topology

- `services/drive/server/` (`:3100`): TSOA + Express 5 API under `api/v1/drive/...` and `api/v1/me`. Metadata in Postgres; file bytes in a `BlobStore` (`FileSystemBlobStore` under `BAI_DRIVE_STORAGE_PATH`).
- `services/drive/front/` (`:4200` dev, `:8080` in its nginx image): Angular 21 + PrimeNG SPA.
- `infra/docker-compose.yml`: dev infrastructure (Postgres `:5433`, Ollama `:11434` profile-gated). `infra/docker-compose-app.yml`: the full stack in containers on `:8090`.

## Runtime & Module System

- **Node 24**, **ESM** (`"type": "module"`)
- IMPORTANT: Use `.js` extensions in all **relative** TypeScript imports. Bare package specifiers never get `.js`.
- `verbatimModuleSyntax`: type-only imports use separate `import type` statements.

## Development Commands

Build tool is [Task](https://taskfile.dev). `task --list` shows every task.

```bash
task init                  # npm install every component; writes services/drive/server/.env
task infra:start           # Postgres (+ Ollama when none is running); task infra:ollama:pull for the model
task drive:server:start    # API on :3100, reloads on save
task drive:front:start     # SPA on :4200, proxies /api to :3100
task pre-commit            # headers, generate, lint:fix, format, build, test for every component
task app:up                # build both images and run the whole stack on :8090
```

IMPORTANT: in `services/drive/front/`, run tests via `npm run test` (`ng test`), never bare `npx vitest`.

## IMPORTANT: Never Hand-Edit Generated Files

`services/drive/server/src/controllers/*.ts` → `npm run generate` (server) → `dist/swagger.json` + `dist/routes.ts` → `npm run generate` (front) → `services/drive/front/dist/api-client/`. After changing a controller signature or DTO, regenerate both.

## Server Rules

- Layering: Controller → Service → Repository. Controllers translate HTTP only; services own rules, transactions and audit; repositories own SQL.
- IMPORTANT: Every service-layer mutation calls `AuditService.record` right after it succeeds. Never audit from controllers.
- Every repository query is scoped to the viewer (`$1`). Another user's item is a **404**, never a 403, so ids do not leak. A signed-in user who is refused an action gets **403**, never 401.
- Controller method names describe the action (`uploadDriveFile`, `listRecycleBin`); they become the OpenAPI operationId and the generated client's method names.
- File bytes go only through the `BlobStore` interface, never `fs` on the storage path. This keeps an S3 implementation a drop-in.
- Content served from `/content` that a browser could execute (HTML, SVG, XML) gets a `Content-Security-Policy: sandbox` header and `nosniff`.
- Document an env var with `.describe()` on its Zod entry in `src/env.ts`, never a comment. The text is customer-facing.

## Code Style

- Explicit `public`/`private`/`protected` on all class members; explicit return types on all functions (except arrow expressions).
- Unused variables are prefixed with `_`. `assert*` throws on invalid; `try*` is best-effort.
- Always use curly braces. No `console` (use Pino: `getLogger(import.meta.url)`). No non-null assertions. No floating promises. `===` except `== null`.
- IMPORTANT: No comment block exceeds 2 lines. Comment why, not what; never narrate history.
- Prettier: single quotes, trailing commas, 100-char width. CSS: `px` only.
- Every first-party source file (`.ts`, `.js`, `.mjs`, `.scss`, `.css`, `.sh`) starts with the two-line RazorX2 legend; `task lint:headers:fix` adds it (it needs a git checkout).

## Testing

Vitest next to the source: `*.test.ts` (server), `*.spec.ts` (front), `*.it.ts` (integration, needs `task infra:start`). Use a `testOnly` export for module-private functions. Table-drive repeated cases with `it.each`.

## IMPORTANT: Air-Gapped Deployment

Customers run this without internet access. Never reference CDN-hosted fonts, scripts, stylesheets or icons; bundle everything. Ask Beacon talks only to the model endpoint configured in `BAI_DRIVE_AI_BASE_URL`.

## Glossary

`GLOSSARY.md` is the canonical reference for terms. Add an entry when you introduce a term, and check new names against it.
