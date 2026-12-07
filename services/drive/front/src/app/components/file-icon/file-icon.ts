// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { fileIconUrl } from '../../helpers/format';

/** A yellow folder, a zip, or the file-type SVG for an extension, sized by `size` in px. */
@Component({
  selector: 'app-file-icon',
  templateUrl: './file-icon.html',
  styleUrl: './file-icon.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ficon',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
    '[style.--ficon-size]': 'size() + "px"',
    'aria-hidden': 'true',
  },
})
export class FileIcon {
  public readonly kind = input<string>('file');
  public readonly extension = input<string>('');
  public readonly size = input<number>(20);

  protected readonly isFolder = computed(() => this.kind() === 'folder');
  protected readonly isZip = computed(() =>
    ['zip', '7z', 'rar', 'gz', 'tar'].includes(this.extension()),
  );
  protected readonly src = computed(() => fileIconUrl(this.extension()));
}
