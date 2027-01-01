import {
  pgTable,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  index,
} from 'drizzle-orm/pg-core';

export const comicSeries = pgTable(
  'comic_series',
  {
    id: text('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    creator: text('creator').notNull(),
    genre: text('genre').notNull(),
    scheduleDay: text('schedule_day').notNull(),
    coverUrl: text('cover_url').notNull(),
    bannerUrl: text('banner_url'),
    synopsis: text('synopsis').notNull(),
    rating: doublePrecision('rating').notNull().default(9.6),
    viewsCount: integer('views_count').notNull().default(0),
    likesCount: integer('likes_count').notNull().default(0),
    subscribersCount: integer('subscribers_count').notNull().default(0),
    isFeatured: boolean('is_featured').notNull().default(false),
    isOngoing: boolean('is_ongoing').notNull().default(true),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_series_schedule_day').on(table.scheduleDay),
    index('idx_series_views').on(table.viewsCount),
  ]
);

export const episodes = pgTable(
  'episodes',
  {
    id: text('id').primaryKey(),
    seriesId: text('series_id')
      .notNull()
      .references(() => comicSeries.id, { onDelete: 'cascade' }),
    episodeNumber: integer('episode_number').notNull(),
    title: text('title').notNull(),
    creatorNote: text('creator_note').notNull().default(''),
    thumbnailUrl: text('thumbnail_url').notNull(),
    status: text('status').notNull().default('published'),
    publishedAt: timestamp('published_at', { withTimezone: true }).notNull().defaultNow(),
    viewsCount: integer('views_count').notNull().default(0),
    likesCount: integer('likes_count').notNull().default(0),
  },
  (table) => [index('idx_episodes_series_number').on(table.seriesId, table.episodeNumber)]
);

export const episodePanels = pgTable(
  'episode_panels',
  {
    id: text('id').primaryKey(),
    episodeId: text('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    orderIndex: integer('order_index').notNull(),
    imageUrl: text('image_url').notNull(),
    fileName: text('file_name').notNull(),
    fileSizeBytes: integer('file_size_bytes').notNull().default(0),
    width: integer('width'),
    height: integer('height'),
  },
  (table) => [index('idx_panels_episode_order').on(table.episodeId, table.orderIndex)]
);

export const comments = pgTable(
  'comments',
  {
    id: text('id').primaryKey(),
    episodeId: text('episode_id')
      .notNull()
      .references(() => episodes.id, { onDelete: 'cascade' }),
    authorName: text('author_name').notNull(),
    content: text('content').notNull(),
    likesCount: integer('likes_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('idx_comments_episode_created').on(table.episodeId, table.createdAt)]
);

export const uploadSessions = pgTable('upload_sessions', {
  id: text('id').primaryKey(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  totalBytes: integer('total_bytes').notNull(),
  totalChunks: integer('total_chunks').notNull(),
  uploadedChunks: integer('uploaded_chunks').notNull().default(0),
  status: text('status').notNull().default('pending'),
  finalUrl: text('final_url'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
