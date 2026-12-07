// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { ApplicationConfig } from '@angular/core';
import { inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';

import { routes } from './app.routes';
import { BrandPreset } from './brand-preset';
import { DriveStore } from './services/drive-store.service';
import { PrefsService } from './services/prefs.service';
import { SessionService } from './services/session.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideAppInitializer(async () => {
      // Applies the saved light/dark choice before the first paint.
      inject(PrefsService);
      const session = inject(SessionService);
      const store = inject(DriveStore);
      // /me first: it starts the session, and the folder tree needs the cookie it sets.
      await session.load();
      await store.loadFolders();
    }),
    ConfirmationService,
    MessageService,
    providePrimeNG({
      theme: {
        preset: BrandPreset,
        options: {
          darkModeSelector: '.app-dark',
        },
      },
    }),
  ],
};
