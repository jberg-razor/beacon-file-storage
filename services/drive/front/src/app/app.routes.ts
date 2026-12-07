// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Routes } from '@angular/router';

import { unsavedChangesGuard } from './guards/unsaved-changes.guard';
import { ShellLayout } from './layout/shell-layout';
import type { ExplorerMode } from './pages/explorer/explorer-page';
import { ExplorerPage } from './pages/explorer/explorer-page';

const explorer = (mode: ExplorerMode, title: string): Routes[number] => ({
  component: ExplorerPage,
  data: { mode },
  title: `${title} - Beacon Drive`,
});

export const routes: Routes = [
  {
    path: '',
    component: ShellLayout,
    children: [
      { path: '', pathMatch: 'full', ...explorer('home', 'Home') },
      { path: 'my-drive', ...explorer('folder', 'My Drive') },
      { path: 'folder/:id', ...explorer('folder', 'Folder') },
      { path: 'recent', ...explorer('recent', 'Recent') },
      { path: 'starred', ...explorer('starred', 'Starred') },
      { path: 'recycle-bin', ...explorer('recycle', 'Recycle Bin') },
      { path: 'search', ...explorer('search', 'Search') },
    ],
  },
  {
    path: 'file/:id',
    loadComponent: () => import('./pages/preview/preview-page').then((m) => m.PreviewPage),
    title: 'Preview - Beacon Drive',
  },
  {
    path: 'file/:id/edit',
    loadComponent: () => import('./pages/editor/editor-page').then((m) => m.EditorPage),
    canDeactivate: [unsavedChangesGuard],
    title: 'Edit - Beacon Drive',
  },
  { path: '**', redirectTo: '' },
];
