// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { Sidebar } from '../components/sidebar/sidebar';

/** The app frame: the BeaconAI sidebar beside whichever Explorer view is open. */
@Component({
  selector: 'app-shell-layout',
  imports: [RouterOutlet, Sidebar],
  template: `<div class="app-frame"><app-sidebar /><router-outlet /></div>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellLayout {}
