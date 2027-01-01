import type { ComicPanel, ComicSeries, Episode, ScheduleDay, SeriesSummary } from '../types/comic.ts';

export const SCHEDULE_DAYS: ScheduleDay[] = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
];

export const DAY_SHORT_LABELS: Record<ScheduleDay, string> = {
  Senin: 'Sen',
  Selasa: 'Sel',
  Rabu: 'Rab',
  Kamis: 'Kam',
  Jumat: 'Jum',
  Sabtu: 'Sab',
  Minggu: 'Min',
};

export function formatCompactId(count: number): string {
  const safe = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (safe >= 1_000_000) {
    const val = (safe / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${val} jt`;
  }
  if (safe >= 1_000) {
    const val = (safe / 1_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${val} rb`;
  }
  return String(safe);
}

export function formatBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) ? Math.max(0, bytes) : 0;
  if (safe < 1024) return `${safe} B`;
  if (safe < 1024 * 1024) return `${(safe / 1024).toFixed(1)} KB`;
  return `${(safe / (1024 * 1024)).toFixed(2)} MB`;
}

export function createSlug(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || 'komik-baru';
}

export function isSafeMediaUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? 'panel.jpg';
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 96) || 'panel.jpg';
}

export interface ChunkPlan {
  totalBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
}

export function planChunks(totalBytes: number, chunkSizeBytes = 2 * 1024 * 1024): ChunkPlan {
  const safeTotal = Math.max(0, Math.floor(totalBytes));
  const safeChunkSize = Math.max(64 * 1024, Math.floor(chunkSizeBytes));
  const totalChunks = safeTotal === 0 ? 1 : Math.ceil(safeTotal / safeChunkSize);
  return {
    totalBytes: safeTotal,
    chunkSizeBytes: safeChunkSize,
    totalChunks,
  };
}

export function calculateUploadPercent(uploadedBytes: number, totalBytes: number): number {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, uploadedBytes / totalBytes));
  return Math.round(ratio * 100);
}

export function calculateScrollProgress(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number
): number {
  const scrollable = scrollHeight - clientHeight;
  if (scrollable <= 0) return 100;
  const pct = Math.round((Math.max(0, scrollTop) / scrollable) * 100);
  return Math.min(100, Math.max(0, pct));
}

export function moveItemInArray<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items.slice();
  }
  const next = items.slice();
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function reindexPanels(panels: ComicPanel[]): ComicPanel[] {
  return panels.map((panel, index) => ({
    ...panel,
    orderIndex: index,
  }));
}

export function filterSeries(
  list: SeriesSummary[],
  options: { day: ScheduleDay | 'Semua'; genre: string; query: string }
): SeriesSummary[] {
  const normalizedQuery = options.query.trim().toLowerCase();
  return list.filter((item) => {
    const matchDay = options.day === 'Semua' || item.scheduleDay === options.day;
    const matchGenre = options.genre === 'Semua' || item.genre === options.genre;
    const matchQuery =
      !normalizedQuery ||
      item.title.toLowerCase().includes(normalizedQuery) ||
      item.creator.toLowerCase().includes(normalizedQuery) ||
      item.genre.toLowerCase().includes(normalizedQuery) ||
      item.synopsis.toLowerCase().includes(normalizedQuery);
    return matchDay && matchGenre && matchQuery;
  });
}

export function sortByPopularity(list: SeriesSummary[]): SeriesSummary[] {
  return list
    .slice()
    .sort((a, b) => b.viewsCount + b.likesCount * 2 - (a.viewsCount + a.likesCount * 2));
}

export function findAdjacentEpisodes(
  episodes: Episode[],
  currentEpisodeId: string
): { prev: Episode | null; next: Episode | null } {
  const sorted = episodes
    .slice()
    .sort((a, b) => a.episodeNumber - b.episodeNumber);
  const idx = sorted.findIndex((ep) => ep.id === currentEpisodeId);
  if (idx === -1) return { prev: null, next: null };
  return {
    prev: idx > 0 ? sorted[idx - 1] : null,
    next: idx < sorted.length - 1 ? sorted[idx + 1] : null,
  };
}

export function toSeriesSummary(series: ComicSeries): SeriesSummary {
  const published = series.episodes
    .filter((e) => e.status === 'published')
    .sort((a, b) => a.episodeNumber - b.episodeNumber);
  const latest = published[published.length - 1] ?? series.episodes[series.episodes.length - 1];
  return {
    id: series.id,
    slug: series.slug,
    title: series.title,
    creator: series.creator,
    genre: series.genre,
    scheduleDay: series.scheduleDay,
    coverUrl: series.coverUrl,
    bannerUrl: series.bannerUrl,
    synopsis: series.synopsis,
    rating: series.rating,
    viewsCount: series.viewsCount,
    likesCount: series.likesCount,
    subscribersCount: series.subscribersCount,
    isFeatured: series.isFeatured,
    isOngoing: series.isOngoing,
    updatedAt: series.updatedAt,
    episodeCount: series.episodes.length,
    latestEpisodeNumber: latest ? latest.episodeNumber : 0,
    latestEpisodeTitle: latest ? latest.title : 'Belum ada episode',
  };
}

export interface ParsedNeonUrl {
  url: string | null;
  reason?: string;
}

export function parseNeonConnectionUrl(raw?: string): ParsedNeonUrl {
  if (!raw || !raw.trim()) {
    return { url: null };
  }

  let candidate = raw.trim();
  // Strip accidental "DATABASE_URL=" prefix
  candidate = candidate.replace(/^DATABASE_URL\s*=\s*/i, '').trim();
  // Strip accidental "psql " command prefix from Neon Console modal
  candidate = candidate.replace(/^psql\s+/i, '').trim();
  // Strip wrapping single/double quotes (possibly repeated)
  while (
    (candidate.startsWith('"') && candidate.endsWith('"')) ||
    (candidate.startsWith("'") && candidate.endsWith("'"))
  ) {
    candidate = candidate.slice(1, -1).trim();
  }

  // If still containing trailing flags after a quoted URL (e.g. psql 'postgres://...' -c ...)
  const schemeMatch = candidate.match(/postgres(?:ql)?:\/\/[^\s'"]+/i);
  if (schemeMatch) {
    candidate = schemeMatch[0];
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      url: null,
      reason: 'Format URL tidak valid. Gunakan format postgresql://user:password@host/database?sslmode=require.',
    };
  }

  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    return {
      url: null,
      reason: 'Skema URL harus diawali postgres:// atau postgresql://.',
    };
  }

  const dbName = parsed.pathname.replace(/^\/+/, '').trim();
  if (!parsed.username || !parsed.hostname || !dbName) {
    return {
      url: null,
      reason: 'URL Neon belum lengkap (harus memuat user, host, dan nama database).',
    };
  }

  if (/^ep-example\b/i.test(parsed.hostname)) {
    return {
      url: null,
      reason: 'DATABASE_URL masih berisi contoh placeholder dari .env.example.',
    };
  }

  return { url: candidate };
}

