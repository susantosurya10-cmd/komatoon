import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { asc, desc, eq, sql } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as schema from './schema.ts';
import { SEED_COMMENTS, SEED_SERIES } from './seedData.ts';
import { createSlug, parseNeonConnectionUrl, toSeriesSummary } from '../utils/comicLogic.ts';
import type {
  AppStorageInfo,
  ComicPanel,
  ComicSeries,
  CommentItem,
  Episode,
  GenreName,
  ScheduleDay,
  SeriesSummary,
} from '../types/comic.ts';

interface LocalDbPayload {
  series: ComicSeries[];
  comments: CommentItem[];
}

const DATA_DIR = process.env.VERCEL
  ? path.resolve('/tmp', 'komatoon-data')
  : path.resolve(process.cwd(), 'data');
const LOCAL_DB_FILE = path.join(DATA_DIR, 'komatoon-db.json');

let warnedInvalidDbUrl = false;

function getValidatedNeonUrl(): { url: string | null; reason?: string } {
  const result = parseNeonConnectionUrl(process.env.DATABASE_URL);
  if (!result.url && result.reason && !warnedInvalidDbUrl) {
    warnedInvalidDbUrl = true;
    console.warn(`Neon DATABASE_URL diabaikan (beralih ke penyimpanan lokal): ${result.reason}`);
  }
  return result;
}

function hasNeonUrl(): boolean {
  return Boolean(getValidatedNeonUrl().url);
}

function getNeonDb() {
  const { url } = getValidatedNeonUrl();
  if (!url) {
    throw new Error('Neon DATABASE_URL tidak valid');
  }
  const client = neon(url);
  return drizzle(client, { schema });
}

function ensureLocalStore(): LocalDbPayload {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(LOCAL_DB_FILE)) {
    const initial: LocalDbPayload = {
      series: structuredClone(SEED_SERIES),
      comments: structuredClone(SEED_COMMENTS),
    };
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(LOCAL_DB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as LocalDbPayload;
    if (!Array.isArray(parsed.series) || !Array.isArray(parsed.comments)) {
      throw new Error('Invalid local store format');
    }
    return parsed;
  } catch {
    const reset: LocalDbPayload = {
      series: structuredClone(SEED_SERIES),
      comments: structuredClone(SEED_COMMENTS),
    };
    fs.writeFileSync(LOCAL_DB_FILE, JSON.stringify(reset, null, 2), 'utf8');
    return reset;
  }
}

function saveLocalStore(data: LocalDbPayload): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${LOCAL_DB_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, LOCAL_DB_FILE);
}

let neonSeedPromise: Promise<void> | null = null;

async function ensureNeonInitialized(): Promise<void> {
  const validated = getValidatedNeonUrl();
  if (!validated.url) return;
  if (!neonSeedPromise) {
    neonSeedPromise = (async () => {
      const client = neon(validated.url!);
      await client`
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
        )
      `;
      await client`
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
        )
      `;
      await client`
        CREATE TABLE IF NOT EXISTS episode_panels (
          id TEXT PRIMARY KEY,
          episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
          order_index INTEGER NOT NULL,
          image_url TEXT NOT NULL,
          file_name TEXT NOT NULL,
          file_size_bytes INTEGER NOT NULL DEFAULT 0,
          width INTEGER,
          height INTEGER
        )
      `;
      await client`
        CREATE TABLE IF NOT EXISTS comments (
          id TEXT PRIMARY KEY,
          episode_id TEXT NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
          author_name TEXT NOT NULL,
          content TEXT NOT NULL,
          likes_count INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      const db = getNeonDb();
      const existing = await db.select({ id: schema.comicSeries.id }).from(schema.comicSeries).limit(1);
      if (existing.length === 0) {
        for (const s of SEED_SERIES) {
          await db.insert(schema.comicSeries).values({
            id: s.id,
            slug: s.slug,
            title: s.title,
            creator: s.creator,
            genre: s.genre,
            scheduleDay: s.scheduleDay,
            coverUrl: s.coverUrl,
            bannerUrl: s.bannerUrl ?? null,
            synopsis: s.synopsis,
            rating: s.rating,
            viewsCount: s.viewsCount,
            likesCount: s.likesCount,
            subscribersCount: s.subscribersCount,
            isFeatured: Boolean(s.isFeatured),
            isOngoing: s.isOngoing,
            updatedAt: new Date(s.updatedAt),
          });
          for (const ep of s.episodes) {
            await db.insert(schema.episodes).values({
              id: ep.id,
              seriesId: s.id,
              episodeNumber: ep.episodeNumber,
              title: ep.title,
              creatorNote: ep.creatorNote,
              thumbnailUrl: ep.thumbnailUrl,
              status: ep.status,
              publishedAt: new Date(ep.publishedAt),
              viewsCount: ep.viewsCount,
              likesCount: ep.likesCount,
            });
            for (const panel of ep.panels) {
              await db.insert(schema.episodePanels).values({
                id: panel.id,
                episodeId: ep.id,
                orderIndex: panel.orderIndex,
                imageUrl: panel.imageUrl,
                fileName: panel.fileName,
                fileSizeBytes: panel.fileSizeBytes,
                width: panel.width ?? null,
                height: panel.height ?? null,
              });
            }
          }
        }
        for (const c of SEED_COMMENTS) {
          await db.insert(schema.comments).values({
            id: c.id,
            episodeId: c.episodeId,
            authorName: c.authorName,
            content: c.content,
            likesCount: c.likesCount,
            createdAt: new Date(c.createdAt),
          });
        }
      } else {
        await client`
          UPDATE comic_series
          SET creator = 'Ara'
          WHERE id = 'series-whisper-of-olehsari'
            AND creator <> 'Ara'
        `;
      }
    })().catch((err) => {
      neonSeedPromise = null;
      throw err;
    });
  }
  await neonSeedPromise;
}

export function getStorageInfo(): AppStorageInfo {
  const validated = getValidatedNeonUrl();
  return {
    databaseEngine: validated.url ? 'neon-postgres' : 'local-persistent',
    databaseIssue: validated.reason,
    uploadEngine: process.env.BLOB_READ_WRITE_TOKEN?.trim() ? 'vercel-blob' : 'chunked-local',
    maxFileSizeMb: 200,
    chunkSizeMb: 2,
  };
}

export async function listSeriesSummaries(): Promise<SeriesSummary[]> {
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const seriesRows = await db
      .select()
      .from(schema.comicSeries)
      .orderBy(desc(schema.comicSeries.isFeatured), desc(schema.comicSeries.viewsCount));
    const epRows = await db
      .select()
      .from(schema.episodes)
      .orderBy(asc(schema.episodes.episodeNumber));

    return seriesRows.map((row) => {
      const eps = epRows.filter((e) => e.seriesId === row.id);
      const latest = eps[eps.length - 1];
      return {
        id: row.id,
        slug: row.slug,
        title: row.title,
        creator: row.creator,
        genre: row.genre as GenreName,
        scheduleDay: row.scheduleDay as ScheduleDay,
        coverUrl: row.coverUrl,
        bannerUrl: row.bannerUrl ?? undefined,
        synopsis: row.synopsis,
        rating: row.rating,
        viewsCount: row.viewsCount,
        likesCount: row.likesCount,
        subscribersCount: row.subscribersCount,
        isFeatured: row.isFeatured,
        isOngoing: row.isOngoing,
        updatedAt: row.updatedAt.toISOString(),
        episodeCount: eps.length,
        latestEpisodeNumber: latest ? latest.episodeNumber : 0,
        latestEpisodeTitle: latest ? latest.title : 'Belum ada episode',
      };
    });
  }

  const local = ensureLocalStore();
  return local.series
    .slice()
    .sort((a, b) => {
      if (Boolean(a.isFeatured) !== Boolean(b.isFeatured)) {
        return a.isFeatured ? -1 : 1;
      }
      return b.viewsCount - a.viewsCount;
    })
    .map(toSeriesSummary);
}

export async function getSeriesDetail(idOrSlug: string): Promise<ComicSeries | null> {
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(schema.comicSeries)
      .where(sql`${schema.comicSeries.id} = ${idOrSlug} OR ${schema.comicSeries.slug} = ${idOrSlug}`)
      .limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    const epRows = await db
      .select()
      .from(schema.episodes)
      .where(eq(schema.episodes.seriesId, row.id))
      .orderBy(asc(schema.episodes.episodeNumber));

    const episodeList: Episode[] = [];
    for (const ep of epRows) {
      const panelRows = await db
        .select()
        .from(schema.episodePanels)
        .where(eq(schema.episodePanels.episodeId, ep.id))
        .orderBy(asc(schema.episodePanels.orderIndex));
      const cmtCountRes = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(schema.comments)
        .where(eq(schema.comments.episodeId, ep.id));

      episodeList.push({
        id: ep.id,
        seriesId: ep.seriesId,
        episodeNumber: ep.episodeNumber,
        title: ep.title,
        creatorNote: ep.creatorNote,
        thumbnailUrl: ep.thumbnailUrl,
        status: ep.status as 'published' | 'draft',
        publishedAt: ep.publishedAt.toISOString(),
        viewsCount: ep.viewsCount,
        likesCount: ep.likesCount,
        commentsCount: cmtCountRes[0]?.count ?? 0,
        panels: panelRows.map((p) => ({
          id: p.id,
          orderIndex: p.orderIndex,
          imageUrl: p.imageUrl,
          fileName: p.fileName,
          fileSizeBytes: p.fileSizeBytes,
          width: p.width ?? undefined,
          height: p.height ?? undefined,
        })),
      });
    }

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      creator: row.creator,
      genre: row.genre as GenreName,
      scheduleDay: row.scheduleDay as ScheduleDay,
      coverUrl: row.coverUrl,
      bannerUrl: row.bannerUrl ?? undefined,
      synopsis: row.synopsis,
      rating: row.rating,
      viewsCount: row.viewsCount,
      likesCount: row.likesCount,
      subscribersCount: row.subscribersCount,
      isFeatured: row.isFeatured,
      isOngoing: row.isOngoing,
      updatedAt: row.updatedAt.toISOString(),
      episodes: episodeList,
    };
  }

  const local = ensureLocalStore();
  const found = local.series.find((s) => s.id === idOrSlug || s.slug === idOrSlug);
  if (!found) return null;
  return {
    ...found,
    episodes: found.episodes
      .slice()
      .sort((a, b) => a.episodeNumber - b.episodeNumber)
      .map((ep) => ({
        ...ep,
        commentsCount: local.comments.filter((c) => c.episodeId === ep.id).length,
      })),
  };
}

export async function createSeriesRecord(input: {
  title: string;
  creator: string;
  genre: GenreName;
  scheduleDay: ScheduleDay;
  synopsis: string;
  coverUrl: string;
}): Promise<ComicSeries> {
  const id = `series-${crypto.randomUUID().slice(0, 8)}`;
  const slug = `${createSlug(input.title)}-${crypto.randomBytes(2).toString('hex')}`;
  const now = new Date();
  const created: ComicSeries = {
    id,
    slug,
    title: input.title,
    creator: input.creator,
    genre: input.genre,
    scheduleDay: input.scheduleDay,
    coverUrl: input.coverUrl,
    synopsis: input.synopsis,
    rating: 9.5,
    viewsCount: 0,
    likesCount: 0,
    subscribersCount: 0,
    isFeatured: false,
    isOngoing: true,
    updatedAt: now.toISOString(),
    episodes: [],
  };

  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    await db.insert(schema.comicSeries).values({
      id: created.id,
      slug: created.slug,
      title: created.title,
      creator: created.creator,
      genre: created.genre,
      scheduleDay: created.scheduleDay,
      coverUrl: created.coverUrl,
      bannerUrl: null,
      synopsis: created.synopsis,
      rating: created.rating,
      viewsCount: 0,
      likesCount: 0,
      subscribersCount: 0,
      isFeatured: false,
      isOngoing: true,
      updatedAt: now,
    });
    return created;
  }

  const local = ensureLocalStore();
  local.series.push(created);
  saveLocalStore(local);
  return created;
}

export async function createEpisodeRecord(input: {
  seriesId: string;
  episodeNumber: number;
  title: string;
  creatorNote: string;
  thumbnailUrl?: string;
  status: 'published' | 'draft';
  panels: Array<{
    imageUrl: string;
    fileName: string;
    fileSizeBytes: number;
    width?: number;
    height?: number;
  }>;
}): Promise<Episode | null> {
  const epId = `ep-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date();
  const resolvedThumb = input.thumbnailUrl || input.panels[0]?.imageUrl || '';
  const panels: ComicPanel[] = input.panels.map((p, idx) => ({
    id: `panel-${epId}-${String(idx + 1).padStart(3, '0')}`,
    orderIndex: idx,
    imageUrl: p.imageUrl,
    fileName: p.fileName,
    fileSizeBytes: p.fileSizeBytes,
    width: p.width,
    height: p.height,
  }));

  const ep: Episode = {
    id: epId,
    seriesId: input.seriesId,
    episodeNumber: input.episodeNumber,
    title: input.title,
    creatorNote: input.creatorNote,
    thumbnailUrl: resolvedThumb,
    status: input.status,
    publishedAt: now.toISOString(),
    viewsCount: 0,
    likesCount: 0,
    commentsCount: 0,
    panels,
  };

  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const parent = await db
      .select({ id: schema.comicSeries.id })
      .from(schema.comicSeries)
      .where(eq(schema.comicSeries.id, input.seriesId))
      .limit(1);
    if (parent.length === 0) return null;

    await db.insert(schema.episodes).values({
      id: ep.id,
      seriesId: ep.seriesId,
      episodeNumber: ep.episodeNumber,
      title: ep.title,
      creatorNote: ep.creatorNote,
      thumbnailUrl: ep.thumbnailUrl,
      status: ep.status,
      publishedAt: now,
      viewsCount: 0,
      likesCount: 0,
    });
    for (const p of panels) {
      await db.insert(schema.episodePanels).values({
        id: p.id,
        episodeId: ep.id,
        orderIndex: p.orderIndex,
        imageUrl: p.imageUrl,
        fileName: p.fileName,
        fileSizeBytes: p.fileSizeBytes,
        width: p.width ?? null,
        height: p.height ?? null,
      });
    }
    await db
      .update(schema.comicSeries)
      .set({ updatedAt: now })
      .where(eq(schema.comicSeries.id, input.seriesId));
    return ep;
  }

  const local = ensureLocalStore();
  const target = local.series.find((s) => s.id === input.seriesId);
  if (!target) return null;
  target.episodes.push(ep);
  target.episodes.sort((a, b) => a.episodeNumber - b.episodeNumber);
  target.updatedAt = now.toISOString();
  saveLocalStore(local);
  return ep;
}

export async function deleteEpisodeRecord(seriesId: string, episodeId: string): Promise<boolean> {
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const existing = await db
      .select({ id: schema.episodes.id })
      .from(schema.episodes)
      .where(sql`${schema.episodes.id} = ${episodeId} AND ${schema.episodes.seriesId} = ${seriesId}`)
      .limit(1);
    if (existing.length === 0) return false;
    await db.delete(schema.episodes).where(eq(schema.episodes.id, episodeId));
    return true;
  }

  const local = ensureLocalStore();
  const target = local.series.find((s) => s.id === seriesId);
  if (!target) return false;
  const before = target.episodes.length;
  target.episodes = target.episodes.filter((e) => e.id !== episodeId);
  if (target.episodes.length === before) return false;
  local.comments = local.comments.filter((c) => c.episodeId !== episodeId);
  saveLocalStore(local);
  return true;
}

export async function incrementEpisodeView(episodeId: string): Promise<void> {
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const rows = await db
      .select({ seriesId: schema.episodes.seriesId })
      .from(schema.episodes)
      .where(eq(schema.episodes.id, episodeId))
      .limit(1);
    if (rows.length === 0) return;
    await db
      .update(schema.episodes)
      .set({ viewsCount: sql`${schema.episodes.viewsCount} + 1` })
      .where(eq(schema.episodes.id, episodeId));
    await db
      .update(schema.comicSeries)
      .set({ viewsCount: sql`${schema.comicSeries.viewsCount} + 1` })
      .where(eq(schema.comicSeries.id, rows[0].seriesId));
    return;
  }

  const local = ensureLocalStore();
  for (const s of local.series) {
    const ep = s.episodes.find((e) => e.id === episodeId);
    if (ep) {
      ep.viewsCount += 1;
      s.viewsCount += 1;
      saveLocalStore(local);
      return;
    }
  }
}

export async function toggleEpisodeLike(
  episodeId: string,
  action: 'like' | 'unlike'
): Promise<number | null> {
  const delta = action === 'like' ? 1 : -1;
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(schema.episodes)
      .where(eq(schema.episodes.id, episodeId))
      .limit(1);
    if (rows.length === 0) return null;
    const nextLikes = Math.max(0, rows[0].likesCount + delta);
    await db
      .update(schema.episodes)
      .set({ likesCount: nextLikes })
      .where(eq(schema.episodes.id, episodeId));
    await db
      .update(schema.comicSeries)
      .set({ likesCount: sql`GREATEST(0, ${schema.comicSeries.likesCount} + ${delta})` })
      .where(eq(schema.comicSeries.id, rows[0].seriesId));
    return nextLikes;
  }

  const local = ensureLocalStore();
  for (const s of local.series) {
    const ep = s.episodes.find((e) => e.id === episodeId);
    if (ep) {
      ep.likesCount = Math.max(0, ep.likesCount + delta);
      s.likesCount = Math.max(0, s.likesCount + delta);
      saveLocalStore(local);
      return ep.likesCount;
    }
  }
  return null;
}

export async function toggleSeriesSubscribe(
  seriesId: string,
  action: 'subscribe' | 'unsubscribe'
): Promise<number | null> {
  const delta = action === 'subscribe' ? 1 : -1;
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(schema.comicSeries)
      .where(eq(schema.comicSeries.id, seriesId))
      .limit(1);
    if (rows.length === 0) return null;
    const nextSubs = Math.max(0, rows[0].subscribersCount + delta);
    await db
      .update(schema.comicSeries)
      .set({ subscribersCount: nextSubs })
      .where(eq(schema.comicSeries.id, seriesId));
    return nextSubs;
  }

  const local = ensureLocalStore();
  const s = local.series.find((item) => item.id === seriesId);
  if (!s) return null;
  s.subscribersCount = Math.max(0, s.subscribersCount + delta);
  saveLocalStore(local);
  return s.subscribersCount;
}

export async function listEpisodeComments(episodeId: string): Promise<CommentItem[]> {
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(schema.comments)
      .where(eq(schema.comments.episodeId, episodeId))
      .orderBy(desc(schema.comments.createdAt));
    return rows.map((r) => ({
      id: r.id,
      episodeId: r.episodeId,
      authorName: r.authorName,
      content: r.content,
      likesCount: r.likesCount,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  const local = ensureLocalStore();
  return local.comments
    .filter((c) => c.episodeId === episodeId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createCommentRecord(input: {
  episodeId: string;
  authorName: string;
  content: string;
}): Promise<CommentItem> {
  const created: CommentItem = {
    id: `cmt-${crypto.randomUUID().slice(0, 8)}`,
    episodeId: input.episodeId,
    authorName: input.authorName,
    content: input.content,
    likesCount: 0,
    createdAt: new Date().toISOString(),
  };

  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    await db.insert(schema.comments).values({
      id: created.id,
      episodeId: created.episodeId,
      authorName: created.authorName,
      content: created.content,
      likesCount: 0,
      createdAt: new Date(created.createdAt),
    });
    return created;
  }

  const local = ensureLocalStore();
  local.comments.unshift(created);
  saveLocalStore(local);
  return created;
}

export async function likeCommentRecord(commentId: string): Promise<number | null> {
  if (hasNeonUrl()) {
    await ensureNeonInitialized();
    const db = getNeonDb();
    const rows = await db
      .select()
      .from(schema.comments)
      .where(eq(schema.comments.id, commentId))
      .limit(1);
    if (rows.length === 0) return null;
    const next = rows[0].likesCount + 1;
    await db
      .update(schema.comments)
      .set({ likesCount: next })
      .where(eq(schema.comments.id, commentId));
    return next;
  }

  const local = ensureLocalStore();
  const target = local.comments.find((c) => c.id === commentId);
  if (!target) return null;
  target.likesCount += 1;
  saveLocalStore(local);
  return target.likesCount;
}
