// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { afterNextRender, Directive, ElementRef, inject, input } from '@angular/core';

/** Focuses an input when it appears and selects its first `appAutoSelect` characters (all when 0). */
@Directive({ selector: 'input[appAutoSelect], textarea[appAutoSelect]' })
export class AutoSelectDirective {
  public readonly appAutoSelect = input<number | ''>('');

  public constructor() {
    const host = inject<ElementRef<HTMLInputElement | HTMLTextAreaElement>>(ElementRef);
    afterNextRender(() => {
      const el = host.nativeElement;
      el.focus();
      const length = this.appAutoSelect();
      el.setSelectionRange(0, typeof length === 'number' && length > 0 ? length : el.value.length);
    });
  }
}
