export const NEON_SCHEMA_SQL = `-- Skema PostgreSQL untuk Neon Database (KomaToon)
-- Salin dan jalankan di Neon Console -> SQL Editor

CREATE TABLE IF NOT EXISTS comic_series (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  creator TEXT NOT NULL,
  genre TEXT NOT NULL,
  schedule_day TEXT NOT NULL,
  cover_url TEXT NOT NULL,
  banner_url TEXT,
  synopsis TEXT NOT NULL,
  rating DOUBLE PRECISION NOT NULL DEFAULT 9.6,
  views_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0,
  subscribers_count INTEGER NOT NULL DEFAULT 0,
  is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_ongoing BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_series_schedule_day ON comic_series (schedule_day);
CREATE INDEX IF NOT EXISTS idx_series_views ON comic_series (views_count DESC);

CREATE TABLE IF NOT EXISTS episodes (
  id TEXT PRIMARY KEY,
  series_id TEXT NOT NULL REFERENCES comic_series(id) ON DELETE CASCADE,
  episode_number INTEGER NOT NULL,
  title TEXT NOT NULL,
  creator_note TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published',
  published_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  views_count INTEGER NOT NULL DEFAULT 0,
  likes_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_episodes_series_number ON episodes (series_id, episode_number);

CREATE TABLE IF NOT EXISTS episode_panels (
  id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL,
  image_url TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_size_bytes INTEGER NOT NULL DEFAULT 0,
  width INTEGER,
  height INTEGER
);

CREATE INDEX IF NOT EXISTS idx_panels_episode_order ON episode_panels (episode_id, order_index);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL,
  content TEXT NOT NULL,
  likes_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comments_episode_created ON comments (episode_id, created_at DESC);

CREATE TABLE IF NOT EXISTS upload_sessions (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  total_bytes INTEGER NOT NULL,
  total_chunks INTEGER NOT NULL,
  uploaded_chunks INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  final_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;
