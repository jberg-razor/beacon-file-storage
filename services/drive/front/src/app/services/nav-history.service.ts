// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

/**
 * Tracks the browser history this app made, so Back and Forward can be disabled at the ends
 * as Explorer's are, while still using the browser's own history to move.
 */
@Injectable({ providedIn: 'root' })
export class NavHistoryService {
  private readonly router = inject(Router);
  private readonly stack = signal<number[]>([]);
  private readonly index = signal(-1);
  private restoredId: number | null = null;

  public readonly canGoBack = computed(() => this.index() > 0);
  public readonly canGoForward = computed(() => this.index() < this.stack().length - 1);

  public constructor() {
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        this.restoredId =
          event.navigationTrigger === 'popstate'
            ? (event.restoredState?.navigationId ?? null)
            : null;
      } else if (event instanceof NavigationEnd) {
        this.record(event.id);
      }
    });
  }

  public back(): void {
    if (this.canGoBack()) {
      history.back();
    }
  }

  public forward(): void {
    if (this.canGoForward()) {
      history.forward();
    }
  }

  private record(id: number): void {
    const restored = this.restoredId;
    this.restoredId = null;
    if (restored !== null) {
      const at = this.stack().indexOf(restored);
      if (at >= 0) {
        // The history entry keeps the id it was created with, so the stack stays keyed by it.
        this.index.set(at);
        return;
      }
    }
    const kept = this.stack().slice(0, this.index() + 1);
    this.stack.set([...kept, id]);
    this.index.set(kept.length);
  }
}
