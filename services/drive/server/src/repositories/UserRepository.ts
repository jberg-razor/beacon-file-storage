// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

import type { Pool } from 'pg';

import type { User } from '../auth/User.js';

export class UserRepository {
  public constructor(private readonly pool: Pool) {}

  public async upsert(user: User): Promise<void> {
    await this.pool.query(
      `INSERT INTO drive_user (id, display_name, email, username)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE
         SET display_name = EXCLUDED.display_name,
             email = EXCLUDED.email,
             username = EXCLUDED.username,
             last_seen_at = now()`,
      [user.id, user.displayName, user.email ?? null, user.username ?? null],
    );
  }
}
