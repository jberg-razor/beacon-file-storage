// RazorX2 Proprietary. ©2026 RazorX2. Use and disclosure are subject to the RazorX2 Master Software
// License Agreement, with all rights reserved except as expressly granted therein. See LICENSE.

export interface Migration {
  name: string;
  sql: string;
}

// Append only: an applied migration is never edited, because databases already ran it.
export const MIGRATIONS: Migration[] = [
  {
    name: '001_init',
    sql: `
      CREATE TABLE drive_user (
        id text PRIMARY KEY,
        display_name text NOT NULL,
        email text,
        username text,
        created_at timestamptz NOT NULL DEFAULT now(),
        last_seen_at timestamptz NOT NULL DEFAULT now()
      );

      CREATE TABLE drive_item (
        id uuid PRIMARY KEY,
        owner_id text NOT NULL REFERENCES drive_user (id),
        parent_id uuid REFERENCES drive_item (id),
        kind text NOT NULL CHECK (kind IN ('folder', 'file')),
        name text NOT NULL,
        extension text NOT NULL DEFAULT '',
        mime_type text,
        size_bytes bigint NOT NULL DEFAULT 0,
        current_version integer NOT NULL DEFAULT 0,
        marking text,
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by text NOT NULL REFERENCES drive_user (id),
        modified_at timestamptz NOT NULL DEFAULT now(),
        modified_by text NOT NULL REFERENCES drive_user (id),
        deleted_at timestamptz,
        deleted_by text REFERENCES drive_user (id),
        deletion_id uuid,
        deleted_root boolean NOT NULL DEFAULT false,
        content_text text,
        index_status text NOT NULL DEFAULT 'none'
          CHECK (index_status IN ('none', 'pending', 'indexed', 'unsupported', 'failed')),
        search_vector tsvector GENERATED ALWAYS AS (
          setweight(to_tsvector('english', name), 'A') ||
          setweight(to_tsvector('english', coalesce(content_text, '')), 'B')
        ) STORED
      );

      CREATE UNIQUE INDEX drive_item_live_name ON drive_item (
        owner_id,
        coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid),
        lower(name)
      ) WHERE deleted_at IS NULL;
      CREATE INDEX drive_item_parent ON drive_item (parent_id) WHERE deleted_at IS NULL;
      CREATE INDEX drive_item_owner_modified ON drive_item (owner_id, modified_at DESC);
      CREATE INDEX drive_item_deletion ON drive_item (deletion_id) WHERE deletion_id IS NOT NULL;
      CREATE INDEX drive_item_search ON drive_item USING gin (search_vector);

      CREATE TABLE drive_version (
        id uuid PRIMARY KEY,
        item_id uuid NOT NULL REFERENCES drive_item (id) ON DELETE CASCADE,
        version integer NOT NULL,
        object_key text NOT NULL,
        size_bytes bigint NOT NULL,
        mime_type text,
        created_at timestamptz NOT NULL DEFAULT now(),
        created_by text NOT NULL REFERENCES drive_user (id),
        UNIQUE (item_id, version)
      );

      CREATE TABLE drive_star (
        user_id text NOT NULL REFERENCES drive_user (id),
        item_id uuid NOT NULL REFERENCES drive_item (id) ON DELETE CASCADE,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (user_id, item_id)
      );

      CREATE TABLE drive_activity (
        id bigserial PRIMARY KEY,
        item_id uuid REFERENCES drive_item (id) ON DELETE SET NULL,
        item_name text NOT NULL,
        action text NOT NULL,
        actor_id text NOT NULL,
        actor_name text NOT NULL,
        detail text,
        created_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE INDEX drive_activity_item ON drive_activity (item_id, created_at DESC);
      CREATE INDEX drive_activity_actor ON drive_activity (actor_id, action, created_at DESC);
    `,
  },
];
