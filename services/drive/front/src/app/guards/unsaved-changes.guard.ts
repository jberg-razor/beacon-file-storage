// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { inject } from '@angular/core';
import type { CanDeactivateFn } from '@angular/router';
import { ConfirmationService } from 'primeng/api';

export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** Asks before leaving a page with unsaved edits. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component.hasUnsavedChanges()) {
    return true;
  }
  const confirmation = inject(ConfirmationService);
  return new Promise<boolean>((resolve) => {
    confirmation.confirm({
      header: 'Leave without saving?',
      message: 'Your changes to this document haven’t been saved.',
      icon: 'bi bi-exclamation-triangle',
      acceptLabel: 'Leave',
      rejectLabel: 'Keep editing',
      acceptButtonProps: { severity: 'danger' },
      rejectButtonProps: { variant: 'text', severity: 'secondary' },
      accept: () => resolve(true),
      reject: () => resolve(false),
    });
  });
};
