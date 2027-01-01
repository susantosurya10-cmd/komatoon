export type ScheduleDay =
  | 'Senin'
  | 'Selasa'
  | 'Rabu'
  | 'Kamis'
  | 'Jumat'
  | 'Sabtu'
  | 'Minggu';

export type GenreName =
  | 'Budaya & Misteri'
  | 'Slice of Life'
  | 'Aksi & Fantasi'
  | 'Kuliner'
  | 'Drama'
  | 'Komedi'
  | 'Romantis';

export interface ComicPanel {
  id: string;
  orderIndex: number;
  imageUrl: string;
  fileName: string;
  fileSizeBytes: number;
  width?: number;
  height?: number;
}

export interface CommentItem {
  id: string;
  episodeId: string;
  authorName: string;
  content: string;
  likesCount: number;
  createdAt: string;
}

export interface Episode {
  id: string;
  seriesId: string;
  episodeNumber: number;
  title: string;
  creatorNote: string;
  thumbnailUrl: string;
  status: 'published' | 'draft';
  publishedAt: string;
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  panels: ComicPanel[];
}

export interface ComicSeries {
  id: string;
  slug: string;
  title: string;
  creator: string;
  genre: GenreName;
  scheduleDay: ScheduleDay;
  coverUrl: string;
  bannerUrl?: string;
  synopsis: string;
  rating: number;
  viewsCount: number;
  likesCount: number;
  subscribersCount: number;
  isFeatured?: boolean;
  isOngoing: boolean;
  updatedAt: string;
  episodes: Episode[];
}

export interface SeriesSummary extends Omit<ComicSeries, 'episodes'> {
  episodeCount: number;
  latestEpisodeNumber: number;
  latestEpisodeTitle: string;
}

export interface UploadInitResponse {
  uploadId: string;
  chunkSizeBytes: number;
  totalChunks: number;
  mode: 'chunked' | 'blob';
}

export interface UploadCompleteResponse {
  fileUrl: string;
  fileName: string;
  fileSizeBytes: number;
}

export interface AppStorageInfo {
  databaseEngine: 'neon-postgres' | 'local-persistent';
  databaseIssue?: string;
  uploadEngine: 'vercel-blob' | 'chunked-local';
  maxFileSizeMb: number;
  chunkSizeMb: number;
}
