import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateScrollProgress,
  calculateUploadPercent,
  createSlug,
  filterSeries,
  findAdjacentEpisodes,
  formatBytes,
  formatCompactId,
  isSafeMediaUrl,
  moveItemInArray,
  parseNeonConnectionUrl,
  planChunks,
  sanitizeFileName,
  sortByPopularity,
} from './comicLogic';
import type { Episode, SeriesSummary } from '../types/comic';

const sampleSeries: SeriesSummary[] = [
  {
    id: 's1',
    slug: 'whisper-of-olehsari',
    title: 'Whisper of Olehsari',
    creator: 'Surya',
    genre: 'Budaya & Misteri',
    scheduleDay: 'Kamis',
    coverUrl: '/cover1.jpg',
    synopsis: 'Kisah budaya Banyuwangi dan Seblang Olehsari.',
    rating: 9.8,
    viewsCount: 150000,
    likesCount: 25000,
    subscribersCount: 18000,
    isOngoing: true,
    updatedAt: '2026-12-28T00:00:00Z',
    episodeCount: 1,
    latestEpisodeNumber: 1,
    latestEpisodeTitle: 'Tugas Budaya',
  },
  {
    id: 's2',
    slug: 'langit-kotagede',
    title: 'Langit Kotagede',
    creator: 'Raka',
    genre: 'Slice of Life',
    scheduleDay: 'Senin',
    coverUrl: '/cover2.jpg',
    synopsis: 'Cerita sore hari di gang batik Yogyakarta.',
    rating: 9.5,
    viewsCount: 80000,
    likesCount: 12000,
    subscribersCount: 9000,
    isOngoing: true,
    updatedAt: '2026-12-27T00:00:00Z',
    episodeCount: 1,
    latestEpisodeNumber: 1,
    latestEpisodeTitle: 'Sore Pertama',
  },
];

test('formatCompactId formats Indonesian counts cleanly', () => {
  assert.equal(formatCompactId(420), '420');
  assert.equal(formatCompactId(1500), '1,5 rb');
  assert.equal(formatCompactId(148200), '148,2 rb');
  assert.equal(formatCompactId(2000000), '2 jt');
  assert.equal(formatCompactId(-5), '0');
});

test('formatBytes formats file sizes accurately', () => {
  assert.equal(formatBytes(512), '512 B');
  assert.equal(formatBytes(2048), '2.0 KB');
  assert.equal(formatBytes(5 * 1024 * 1024), '5.00 MB');
});

test('planChunks splits large files into safe Vercel-compatible chunks', () => {
  const twoMb = 2 * 1024 * 1024;
  const plan = planChunks(11 * 1024 * 1024, twoMb);
  assert.equal(plan.totalChunks, 6);
  assert.equal(calculateUploadPercent(5.5 * 1024 * 1024, 11 * 1024 * 1024), 50);
  assert.equal(calculateUploadPercent(12 * 1024 * 1024, 11 * 1024 * 1024), 100);
});

test('isSafeMediaUrl blocks dangerous schemes and traversal', () => {
  assert.equal(isSafeMediaUrl('/uploads/panel-1.webp'), true);
  assert.equal(isSafeMediaUrl('https://blob.vercel-storage.com/a.webp'), true);
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.equal(isSafeMediaUrl('data:text/html,<script>'), false);
  assert.equal(isSafeMediaUrl('/../secret.env'), false);
  assert.equal(isSafeMediaUrl('//evil.example/a.jpg'), false);
});

test('createSlug and sanitizeFileName strip unsafe characters', () => {
  assert.equal(createSlug('Whisper of Olehsari!'), 'whisper-of-olehsari');
  assert.equal(sanitizeFileName('../../Episode 2 (Final).PNG'), 'episode-2-final-.png');
});

test('filterSeries filters by day, genre, and search query', () => {
  assert.equal(
    filterSeries(sampleSeries, { day: 'Kamis', genre: 'Semua', query: '' }).length,
    1
  );
  assert.equal(
    filterSeries(sampleSeries, { day: 'Semua', genre: 'Slice of Life', query: '' })[0].id,
    's2'
  );
  assert.equal(
    filterSeries(sampleSeries, { day: 'Semua', genre: 'Semua', query: 'seblang' })[0].id,
    's1'
  );
});

test('sortByPopularity ranks higher combined engagement first', () => {
  const ranked = sortByPopularity([sampleSeries[1], sampleSeries[0]]);
  assert.equal(ranked[0].id, 's1');
});

test('moveItemInArray reorders panels immutably', () => {
  const original = ['p1', 'p2', 'p3'];
  const moved = moveItemInArray(original, 2, 0);
  assert.deepEqual(moved, ['p3', 'p1', 'p2']);
  assert.deepEqual(original, ['p1', 'p2', 'p3']);
});

test('calculateScrollProgress bounds between 0 and 100', () => {
  assert.equal(calculateScrollProgress(0, 1000, 1000), 100);
  assert.equal(calculateScrollProgress(500, 2000, 1000), 50);
  assert.equal(calculateScrollProgress(1500, 2000, 1000), 100);
});

test('findAdjacentEpisodes resolves prev and next episodes correctly', () => {
  const eps: Episode[] = [
    {
      id: 'ep2',
      seriesId: 's1',
      episodeNumber: 2,
      title: 'Dua',
      creatorNote: '',
      thumbnailUrl: '',
      status: 'published',
      publishedAt: '',
      viewsCount: 0,
      likesCount: 0,
      commentsCount: 0,
      panels: [],
    },
    {
      id: 'ep1',
      seriesId: 's1',
      episodeNumber: 1,
      title: 'Satu',
      creatorNote: '',
      thumbnailUrl: '',
      status: 'published',
      publishedAt: '',
      viewsCount: 0,
      likesCount: 0,
      commentsCount: 0,
      panels: [],
    },
    {
      id: 'ep3',
      seriesId: 's1',
      episodeNumber: 3,
      title: 'Tiga',
      creatorNote: '',
      thumbnailUrl: '',
      status: 'published',
      publishedAt: '',
      viewsCount: 0,
      likesCount: 0,
      commentsCount: 0,
      panels: [],
    },
  ];
  const adj = findAdjacentEpisodes(eps, 'ep2');
  assert.equal(adj.prev?.id, 'ep1');
  assert.equal(adj.next?.id, 'ep3');
});

test('parseNeonConnectionUrl normalizes psql/quoted Neon URLs and rejects invalid ones', () => {
  const valid = 'postgresql://neondb_owner:secret123@ep-cool-rain-1234.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
  assert.equal(parseNeonConnectionUrl(valid).url, valid);
  assert.equal(parseNeonConnectionUrl(`psql '${valid}'`).url, valid);
  assert.equal(parseNeonConnectionUrl(`DATABASE_URL="${valid}"`).url, valid);
  assert.equal(parseNeonConnectionUrl(`  '${valid}'  `).url, valid);

  assert.equal(parseNeonConnectionUrl('').url, null);
  assert.equal(parseNeonConnectionUrl('postgresql://user:pass@myhost.neon.tech').url, null);
  assert.equal(parseNeonConnectionUrl('postgresql://ep-cool.neon.tech/neondb').url, null);
  assert.equal(parseNeonConnectionUrl('mysql://user:pass@host/db').url, null);
  assert.equal(
    parseNeonConnectionUrl('postgresql://user:pass@ep-example.ap-southeast-1.aws.neon.tech/komatoon?sslmode=require').url,
    null
  );
  assert.ok(parseNeonConnectionUrl('not-a-url').reason);
});

