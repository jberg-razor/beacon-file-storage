# Glossary

Terms used throughout the Beacon Drive codebase. Terms shared with rag-in-a-box keep its meaning.

---

## Product & Naming

| Term | Definition |
|---|---|
| **Beacon Drive** | This product: a file drive in the BeaconAI style, laid out like Windows File Explorer. |
| **BeaconAI** | The platform brand. Beacon Drive is built to its conventions and may merge into it as `services/drive/`. |
| **`BAI_DRIVE_` prefix** | Environment variables specific to the Drive server. Shared ones (`BAI_ENV`, `BAI_PORT`, `BAI_AUTH`) keep the plain `BAI_` prefix. |
| **`beaconai-drive-` prefix** | Docker image tags (`beaconai-drive-server`, `beaconai-drive-front`) and Compose projects (`beaconai-drive`, `beaconai-drive-app`). |

---

## Drive Concepts

| Term | Definition |
|---|---|
| **Drive item** | A file or a folder (`drive_item.kind`). Every item has one owner and at most one parent; a root item's parent is null and shows as **My Drive**. |
| **Version** | One stored copy of a file's contents (`drive_version`). Uploading with `conflict=replace`, saving text, or restoring an earlier version adds a version; the item's `current_version` points at the newest. Versions are never edited. |
| **Object key** | Where a version's bytes live in the **blob store**: `<itemId>/<versionId>`. |
| **Blob store** | The `BlobStore` interface that holds file bytes. `FileSystemBlobStore` writes them under `BAI_DRIVE_STORAGE_PATH`. An S3 implementation is planned. |
| **Name conflict** | An upload or rename whose name, ignoring case, matches a live item in the same folder. The API answers 409 `name-taken`, and the user picks **Replace** (new version), **Keep both** (`Name (2).ext`) or **Skip**. |
| **Recycle Bin** | Where deleted items wait for `BAI_DRIVE_RECYCLE_RETENTION_DAYS` before an hourly purge removes their rows and bytes. Deleting a folder moves its whole subtree as one **deletion** (`deletion_id`); only the folder itself (the **deleted root**) is listed. |
| **Marking** | A handling label on an item. Phase 1 has one: **CUI** (Controlled Unclassified Information). New items inherit their folder's marking unless the upload says otherwise. |
| **Index status** | Whether an item's text has been extracted for search and Ask Beacon: `pending`, `indexed`, `unsupported` (no extractor for the type) or `failed`. |
| **Ask Beacon** | The right-hand assistant pane. It answers a question from the user's own files: full-text search picks up to six **sources**, the model streams an answer that cites them as `[1]`, `[2]`. |
| **Source (Ask Beacon)** | One file excerpt given to the model, numbered `n`, sent to the front in the `sources` event before the answer text. |
| **Activity** | The per-item audit trail (`drive_activity`): upload, new-version, rename, move, mark, download, view, delete, restore and similar actions, with who and when. |

---

## Acronyms

| Acronym | Expansion |
|---|---|
| **CUI** | Controlled Unclassified Information: a U.S. government handling category. |
| **SSE** | Server-Sent Events: the `text/event-stream` format Ask Beacon streams in. |
| **TSOA** | TypeScript OpenAPI: generates Express routes and the Swagger spec from controller classes. |
| **WOPI** | Web Application Open Platform Interface: the protocol an online Office editor (Collabora, ONLYOFFICE) uses to open and save files in a host such as this drive. Planned for Word and Excel editing. |
