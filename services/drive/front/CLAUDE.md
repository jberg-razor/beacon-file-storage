# CLAUDE.md: Drive front

Angular 21 + PrimeNG 21 SPA for Beacon Drive: the Explorer-style file views, the preview and editor pages, and the Ask Beacon pane. The repository `CLAUDE.md` rules apply here too.

## Commands

```bash
npm start              # generate the API client, then ng serve on :4200 (proxies /api and /docs to :3100)
npm run build          # generate + production build to dist/drive-front/browser
npm run test           # ng test (Vitest + jsdom). Never run bare `npx vitest`.
npm run lint           # eslint src; lint:fix fixes what it can
npm run format         # prettier --write src; format:check only checks
```

## IMPORTANT: Generated API Client

`npm run generate` reads `../server/dist/swagger.json` and writes the typescript-fetch client to `dist/api-client/`. Never edit it. Import DTOs and API classes only through `src/app/api.ts`. When the server changes a controller or DTO, run the server's `npm run generate`, then this one.

Two calls do not use the generated client:

- **Uploads** (`UploadService`) use `XMLHttpRequest`, because fetch reports no upload progress.
- **Ask Beacon** (`AskService`) uses `fetch` and `SseParser`, because the answer streams as Server-Sent Events from a POST.

## Layout

- `pages/`: routed pages. `ExplorerPage` serves every list route (`''` Home, `my-drive`, `folder/:id`, `recent`, `starred`, `recycle-bin`, `search`) and takes its `mode` from the route data. `PreviewPage` (`file/:id`) and `EditorPage` (`file/:id/edit`) are lazy and fill the window.
- `components/`: the sidebar, the details and Ask Beacon panes, dialogs, and the upload tray.
- `services/`: state and API access (see below).
- `helpers/`: pure functions with `*.spec.ts` next to them. Keep logic that needs a test here, out of components.
- `styles/`: global SCSS. `_variables.scss` holds the brand and app tokens, `_explorer.scss` the Explorer chrome shared by several components and body-appended overlays.

## State

- Services hold state in signals; components read them and call service methods. Components keep only view state (selection, open menus, rename text).
- `DriveStore.changes` is a counter that every write bumps through `notifyChanged()`. Views reload in an `effect` that reads it, so a write anywhere refreshes every open view.
- `ItemActionsService` owns every write the UI offers (delete, restore, move, rename, star, marking). It shows the result in a toast, with Undo where the action can be undone. Add new writes there, not in a component.
- `PrefsService` keeps view preferences (view mode, sort, right pane, dark mode) in `localStorage` under `beacon-drive.`.
- The right pane shows either Details or Ask Beacon (`PrefsService.rightPane`); the command bar toggles each.

## Code Conventions

- Standalone components, `ChangeDetectionStrategy.OnPush`, `inject()` (no constructor injection), control flow blocks (`@if`, `@for`).
- Signals, computeds and template-bound members are `protected readonly`. Inputs use `input()`, outputs `output()`.
- Buttons: `<p-button variant="text|outlined" severity="secondary">`. The `pButton` directive ignores `variant`, so do not use it. The inner `<button>` belongs to p-button's template, so component styles cannot reach it: style it from the global styles or through `--p-button-*` tokens set on an ancestor.
- Dialogs: `p-dialog` 480, 640 or 800 px wide, `[modal]="true"`, `[resizable]="false"`, `[draggable]="false"`. Footer: `[Cancel (text)] [primary action]`.
- Colors: PrimeNG semantic tokens (`--p-text-color`, `--p-content-border-color`, `--p-primary-color`) and the `--app-*` tokens in `_variables.scss`. Never a primitive token (`--p-green-500`). The dark preview and editor chrome is the only place with fixed colors.
- Dark mode: the `.app-dark` class on `<html>`; the PrimeNG preset uses it as its `darkModeSelector`.
- Icons: Bootstrap Icons (`bi bi-*`). File-type icons: `public/filetypes/*.svg` through `<app-file-icon>`.
- Markdown and answers go through `helpers/markdown.ts` (marked + DOMPurify). Search snippets go through `helpers/snippet.ts`, which escapes everything except the hit markers. Never bind unsanitized server text with `[innerHTML]`.
- User-facing text: American English, sentence case, curly quotes and apostrophes (`’`, `“”`).

## IMPORTANT: Air-Gapped

Fonts (`@fontsource/noto-sans`), icons (`bootstrap-icons`) and every script are bundled by `angular.json`. Never add a CDN link, a remote font or a runtime fetch to another origin.
