-- Kaliga V3: season-scoped announcements and media.
-- Additive migration: no seeds, uploads, credentials or changes to old tables.
-- IDs and original UTC timestamps are preserved by the future importer.
CREATE TABLE announcements (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 140),
  body TEXT NOT NULL DEFAULT '' CHECK (length(body) <= 4000),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX announcements_order_idx ON announcements(season_id,published,pinned DESC,created_at DESC);

CREATE TABLE posts (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 140),
  caption TEXT NOT NULL DEFAULT '' CHECK (length(caption) <= 4000),
  published INTEGER NOT NULL DEFAULT 0 CHECK (published IN (0,1)),
  pinned INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE (season_id,id)
);
CREATE INDEX posts_order_idx ON posts(season_id,published,pinned DESC,created_at DESC);

CREATE TABLE post_media (
  id TEXT PRIMARY KEY NOT NULL,
  season_id INTEGER NOT NULL,
  post_id TEXT NOT NULL,
  file_path TEXT NOT NULL CHECK (length(file_path) BETWEEN 5 AND 400),
  media_type TEXT NOT NULL CHECK (media_type IN ('image','video')),
  alt_text TEXT NOT NULL DEFAULT '' CHECK (length(alt_text) <= 300),
  display_order INTEGER NOT NULL DEFAULT 0 CHECK (typeof(display_order)='integer' AND display_order BETWEEN 0 AND 20),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  FOREIGN KEY (season_id,post_id) REFERENCES posts(season_id,id) ON DELETE CASCADE
);
CREATE INDEX post_media_post_idx ON post_media(season_id,post_id,display_order);

-- Preserve the older gallery's original ID namespace and fields independently.
-- No season assignment is guessed; verify its historical association on import.
CREATE TABLE legacy_media_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  caption TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE legacy_media_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES legacy_media_posts(id) ON DELETE CASCADE,
  file_path TEXT NOT NULL,
  caption TEXT,
  order_index INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX legacy_media_images_post_idx ON legacy_media_images(post_id,order_index);

-- Internal read views, NOT a permission boundary. Worker must authorize writes
-- and never return drafts or private data through public endpoints.
CREATE VIEW published_announcements AS
SELECT a.* FROM announcements a JOIN seasons s ON s.id=a.season_id
WHERE a.published=1 AND s.published=1;
CREATE VIEW published_posts AS
SELECT p.id,p.season_id,p.title,p.caption,p.published,p.pinned,p.created_at,p.updated_at
FROM posts p JOIN seasons s ON s.id=p.season_id WHERE p.published=1 AND s.published=1;
CREATE VIEW published_post_media AS
SELECT m.* FROM post_media m JOIN published_posts p ON p.season_id=m.season_id AND p.id=m.post_id;
-- New content defaults to draft (safer than the legacy default). The importer
-- must explicitly preserve source published/pinned flags. API sets updated_at,
-- verifies admin role and validates file paths and actual MIME types. Binary
-- objects, private storage, and secure upload/download remain separate work.
