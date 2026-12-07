// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import { Injectable } from '@angular/core';

import { Configuration, DriveItemsApi, DriveViewsApi, MeApi, RecycleBinApi } from '../api';

export const API_BASE = '/api/v1';

/** The generated clients, sharing one configuration that sends the session cookie. */
@Injectable({ providedIn: 'root' })
export class DriveApi {
  private readonly config = new Configuration({ basePath: '', credentials: 'include' });
  public readonly items = new DriveItemsApi(this.config);
  public readonly views = new DriveViewsApi(this.config);
  public readonly me = new MeApi(this.config);
  public readonly recycleBin = new RecycleBinApi(this.config);

  /** URL of a file's bytes, for <img>, <video>, <iframe> and download links. */
  public contentUrl(id: string, options: { download?: boolean; version?: number } = {}): string {
    const params = new URLSearchParams();
    if (options.download) {
      params.set('download', 'true');
    }
    if (options.version !== undefined) {
      params.set('version', String(options.version));
    }
    const query = params.toString();
    return `${API_BASE}/drive/items/${encodeURIComponent(id)}/content${query ? `?${query}` : ''}`;
  }
}
