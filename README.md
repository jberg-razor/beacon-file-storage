# Beacon Drive

A file drive in the BeaconAI style for people who work in Windows but have no Office 365. It looks and behaves like File Explorer: a folder tree, breadcrumbs, a command bar, details and tiles views, right-click menus, drag and drop, and a Recycle Bin. Users upload any type of file, create Markdown and text documents, preview common formats in the browser, and keep every earlier version. **Ask Beacon**, a pane on the right, answers questions from the user's own files and cites them.

It runs fully disconnected: no CDN, and Ask Beacon calls only the model endpoint you configure.

## Layout

| Path | What it is |
|---|---|
| `services/drive/server/` | API: Node 24, TSOA + Express 5, Postgres metadata, file bytes on a local volume. Swagger UI at `/docs`. |
| `services/drive/front/` | UI: Angular 21 + PrimeNG with the BeaconAI theme, served by nginx in its image. |
| `infra/docker-compose.yml` | Dev infrastructure: Postgres (`:5433`) and, profile-gated, Ollama (`:11434`). |
| `infra/docker-compose-app.yml` | The whole stack in containers, on `:8090`. |
| `infra/nginx/ubi9-base.conf` | nginx.conf for the UBI9 nginx image (its default server block removed). |
| `taskfiles/` | Task includes; `task --list` shows them all. |
| `.devcontainer/` | VS Code dev container: Node 24, Docker, Java (for openapi-generator), Task, Claude Code. |

## Getting started

Open the folder in the dev container (VS Code: *Reopen in Container*). It runs `task init` on create. Then:

```bash
task infra:start          # Postgres, plus Ollama unless one already answers on :11434
task infra:ollama:pull    # once: Ask Beacon's default model (gemma4:e2b)
task drive:server:start   # API on http://localhost:3100 (Swagger at /docs)
task drive:front:start    # UI on http://localhost:4200
```

Or run the built images, as a deployment would:

```bash
task app:up               # builds beaconai-drive-server and beaconai-drive-front, serves http://localhost:8090
task app:down
```

Before you commit: `task pre-commit` (source headers, generate, lint, format, build and test for each component).

## How it stores files

- **Metadata** (folders, names, versions, stars, markings, activity, extracted text for search) is in Postgres. The server runs its own migrations at startup.
- **File contents** are on the local filesystem under `BAI_DRIVE_STORAGE_PATH` (`/data/storage` in the image; mount a persistent volume at `/data`). Each version is a separate object, `<itemId>/<versionId>`, written to a temp file and renamed into place so a reader never sees half a file.
- Back up the database and the storage volume together. Neither is complete without the other.

Search uses Postgres full-text search over file names and extracted text (plain text, Markdown, CSV, JSON, HTML, `.docx` and `.pdf`). Text is extracted in the background after an upload; `indexStatus` on each item shows where that stands.

## Configuration

Every server setting is a `BAI_` environment variable, documented in `services/drive/server/src/env.ts`; `services/drive/server/.env.example` has the local defaults. The ones a deployment sets:

| Variable | Purpose |
|---|---|
| `BAI_ENV` | Deployment name. Anything but `local` requires `BAI_AUTH_JWT_SECRET`. |
| `BAI_DRIVE_DATABASE_URL` | Postgres connection URL. |
| `BAI_DRIVE_STORAGE_PATH` | Where file contents live. |
| `BAI_DRIVE_MAX_UPLOAD_BYTES` | Largest upload (default 500 MB). Keep the front's `NGINX_CLIENT_MAX_BODY_SIZE` at least this large. |
| `BAI_DRIVE_BLOCKED_EXTENSIONS` | Extensions refused on upload (default `exe,msi,bat,cmd,com,scr,vbs,ps1`). |
| `BAI_DRIVE_RECYCLE_RETENTION_DAYS` | Days before the Recycle Bin is purged (default 30). |
| `BAI_DRIVE_AI_ENABLED`, `BAI_DRIVE_AI_BASE_URL`, `BAI_DRIVE_AI_MODEL`, `BAI_DRIVE_AI_API_KEY` | Ask Beacon's OpenAI-compatible model endpoint. |

The front image reads `NGINX_BACKEND_URL` (the server, e.g. `http://drive-server:3100`), `NGINX_CLIENT_MAX_BODY_SIZE` and `NGINX_RESOLVER`.

## Phase 1 scope, and what comes later

Phase 1 is a single-user drive with local sign-in (every visitor is the built-in Local User), meant for demos and evaluation. Planned next:

- **Sign-in and multi-user**: OIDC against Keycloak or the customer's identity provider, as rag-in-a-box does. The data model already scopes every item to its owner.
- **Sharing**: share files and folders with people and groups, with view and edit permissions, and a *Shared with me* view.
- **S3-compatible storage**: an `S3BlobStore` behind the existing `BlobStore` interface (`services/drive/server/src/storage/BlobStore.ts`), selected by a new `BAI_DRIVE_STORAGE_BACKEND` setting, for AWS S3, MinIO or other S3-compatible stores. Nothing outside the storage module touches file bytes directly, so the rest of the server does not change.
- **Word and Excel editing in the browser**: a WOPI host endpoint so a self-hosted Collabora Online or ONLYOFFICE can open and save `.docx`, `.xlsx` and `.pptx`. Phase 1 previews PDFs, images, media and text, and edits Markdown and text.
- **More previews and search**: Office-to-PDF preview rendering, `.xlsx` and `.pptx` text extraction, OCR for scanned PDFs, and semantic (embedding) search for Ask Beacon.
- **Storage quotas** per user, and an admin view of usage.
- **Merge into rag-in-a-box**: the layout, conventions and naming follow that repository so `services/drive/` can move across, and use its shared auth, audit and logging libraries in place of the small local copies here.
