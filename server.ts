import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import {
  createCommentRecord,
  createEpisodeRecord,
  createSeriesRecord,
  deleteEpisodeRecord,
  getSeriesDetail,
  getStorageInfo,
  incrementEpisodeView,
  likeCommentRecord,
  listEpisodeComments,
  listSeriesSummaries,
  toggleEpisodeLike,
  toggleSeriesSubscribe,
} from './src/db/store.ts';
import { isSafeMediaUrl, planChunks, sanitizeFileName } from './src/utils/comicLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');
const CHUNKS_DIR = path.resolve(process.cwd(), 'data', 'chunks');
const MAX_FILE_SIZE_BYTES = 200 * 1024 * 1024; // 200 MB per file via chunked upload
const DEFAULT_CHUNK_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB chunks (safe under Vercel 4.5 MB limit)
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);
const SAFE_UPLOAD_ID_RE = /^[a-f0-9-]{16,40}$/;

interface ActiveUploadMeta {
  uploadId: string;
  fileName: string;
  safeExtension: string;
  mimeType: string;
  totalBytes: number;
  chunkSizeBytes: number;
  totalChunks: number;
  receivedChunks: Set<number>;
  createdAt: number;
}

const activeUploads = new Map<string, ActiveUploadMeta>();

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function resolveSafePath(baseDir: string, fileName: string): string | null {
  const resolved = path.resolve(baseDir, fileName);
  const boundary = baseDir.endsWith(path.sep) ? baseDir : baseDir + path.sep;
  if (!resolved.startsWith(boundary)) {
    return null;
  }
  return resolved;
}

function getExtensionFromMime(mime: string, originalName: string): string {
  switch (mime) {
    case 'image/png':
      return '.png';
    case 'image/webp':
      return '.webp';
    case 'image/gif':
      return '.gif';
    case 'application/pdf':
      return '.pdf';
    case 'image/jpeg':
    case 'image/jpg':
      return '.jpg';
    default: {
      const ext = path.extname(originalName).toLowerCase();
      return ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf'].includes(ext) ? ext : '.jpg';
    }
  }
}

const ScheduleDaySchema = z.enum([
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
]);

const GenreSchema = z.enum([
  'Budaya & Misteri',
  'Slice of Life',
  'Aksi & Fantasi',
  'Kuliner',
  'Drama',
  'Komedi',
  'Romantis',
]);

const CreateSeriesSchema = z.object({
  title: z.string().trim().min(2).max(120),
  creator: z.string().trim().min(2).max(80),
  genre: GenreSchema,
  scheduleDay: ScheduleDaySchema,
  synopsis: z.string().trim().min(10).max(1200),
  coverUrl: z.string().trim().min(1).max(600).refine(isSafeMediaUrl, 'URL sampul tidak valid'),
});

const PanelInputSchema = z.object({
  imageUrl: z.string().trim().min(1).max(1000).refine(isSafeMediaUrl, 'URL panel tidak valid'),
  fileName: z.string().trim().min(1).max(160),
  fileSizeBytes: z.number().int().min(0).max(MAX_FILE_SIZE_BYTES),
  width: z.number().int().positive().max(12000).optional(),
  height: z.number().int().positive().max(50000).optional(),
});

const CreateEpisodeSchema = z.object({
  episodeNumber: z.number().int().min(1).max(10000),
  title: z.string().trim().min(2).max(140),
  creatorNote: z.string().trim().max(1000).default(''),
  thumbnailUrl: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .refine((v) => !v || isSafeMediaUrl(v), 'URL thumbnail tidak valid'),
  status: z.enum(['published', 'draft']).default('published'),
  panels: z.array(PanelInputSchema).min(1).max(200),
});

const CommentInputSchema = z.object({
  authorName: z.string().trim().min(2).max(60),
  content: z.string().trim().min(2).max(800),
});

const UploadInitSchema = z.object({
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(1).max(80),
  totalBytes: z.number().int().min(1).max(MAX_FILE_SIZE_BYTES),
  chunkSizeBytes: z.number().int().min(64 * 1024).max(4 * 1024 * 1024).optional(),
});

async function startServer() {
  ensureDir(UPLOADS_DIR);
  ensureDir(CHUNKS_DIR);

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  // Serve assembled comic uploads securely
  app.get('/uploads/:fileName', (req, res) => {
    const safeName = path.basename(req.params.fileName);
    const fullPath = resolveSafePath(UPLOADS_DIR, safeName);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'File tidak ditemukan' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(fullPath);
  });

  // Storage mode & Neon/Blob status for Creator Studio deploy guide
  app.get('/api/meta/storage', (_req, res) => {
    res.json(getStorageInfo());
  });

  // Expose copy-ready Neon SQL migration safely (non-secret schema DDL)
  app.get('/api/meta/neon-sql', (_req, res) => {
    const sqlPath = path.resolve(process.cwd(), 'src', 'db', 'neon.sql');
    if (!fs.existsSync(sqlPath)) {
      res.status(404).json({ error: 'Schema SQL tidak ditemukan' });
      return;
    }
    res.type('text/plain').send(fs.readFileSync(sqlPath, 'utf8'));
  });

  // Series endpoints
  app.get('/api/series', async (_req, res) => {
    try {
      const items = await listSeriesSummaries();
      res.json({ series: items });
    } catch (err) {
      console.error('Error listing series:', err);
      res.status(500).json({ error: 'Gagal memuat daftar komik' });
    }
  });

  app.get('/api/series/:idOrSlug', async (req, res) => {
    try {
      const item = await getSeriesDetail(req.params.idOrSlug);
      if (!item) {
        res.status(404).json({ error: 'Komik tidak ditemukan' });
        return;
      }
      res.json({ series: item });
    } catch (err) {
      console.error('Error loading series detail:', err);
      res.status(500).json({ error: 'Gagal memuat detail komik' });
    }
  });

  app.post('/api/series', async (req, res) => {
    const parsed = CreateSeriesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data komik belum valid', details: parsed.error.flatten() });
      return;
    }
    try {
      const created = await createSeriesRecord(parsed.data);
      res.status(201).json({ series: created });
    } catch (err) {
      console.error('Error creating series:', err);
      res.status(500).json({ error: 'Gagal membuat komik baru' });
    }
  });

  app.post('/api/series/:seriesId/subscribe', async (req, res) => {
    const action = req.body?.action === 'unsubscribe' ? 'unsubscribe' : 'subscribe';
    try {
      const count = await toggleSeriesSubscribe(req.params.seriesId, action);
      if (count === null) {
        res.status(404).json({ error: 'Komik tidak ditemukan' });
        return;
      }
      res.json({ subscribersCount: count });
    } catch (err) {
      console.error('Error updating subscription:', err);
      res.status(500).json({ error: 'Gagal memperbarui langganan' });
    }
  });

  // Episodes endpoints
  app.post('/api/series/:seriesId/episodes', async (req, res) => {
    const parsed = CreateEpisodeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Data episode tidak valid', details: parsed.error.flatten() });
      return;
    }
    try {
      const created = await createEpisodeRecord({
        seriesId: req.params.seriesId,
        ...parsed.data,
      });
      if (!created) {
        res.status(404).json({ error: 'Komik tidak ditemukan' });
        return;
      }
      res.status(201).json({ episode: created });
    } catch (err) {
      console.error('Error creating episode:', err);
      res.status(500).json({ error: 'Gagal menyimpan episode baru' });
    }
  });

  app.delete('/api/series/:seriesId/episodes/:episodeId', async (req, res) => {
    try {
      const ok = await deleteEpisodeRecord(req.params.seriesId, req.params.episodeId);
      if (!ok) {
        res.status(404).json({ error: 'Episode tidak ditemukan' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Error deleting episode:', err);
      res.status(500).json({ error: 'Gagal menghapus episode' });
    }
  });

  app.post('/api/episodes/:episodeId/view', async (req, res) => {
    try {
      await incrementEpisodeView(req.params.episodeId);
      res.json({ ok: true });
    } catch (err) {
      console.error('Error incrementing view:', err);
      res.status(500).json({ error: 'Gagal mencatat tayangan' });
    }
  });

  app.post('/api/episodes/:episodeId/like', async (req, res) => {
    const action = req.body?.action === 'unlike' ? 'unlike' : 'like';
    try {
      const likesCount = await toggleEpisodeLike(req.params.episodeId, action);
      if (likesCount === null) {
        res.status(404).json({ error: 'Episode tidak ditemukan' });
        return;
      }
      res.json({ likesCount });
    } catch (err) {
      console.error('Error updating like:', err);
      res.status(500).json({ error: 'Gagal memperbarui suka' });
    }
  });

  // Comments endpoints
  app.get('/api/episodes/:episodeId/comments', async (req, res) => {
    try {
      const comments = await listEpisodeComments(req.params.episodeId);
      res.json({ comments });
    } catch (err) {
      console.error('Error loading comments:', err);
      res.status(500).json({ error: 'Gagal memuat komentar' });
    }
  });

  app.post('/api/episodes/:episodeId/comments', async (req, res) => {
    const parsed = CommentInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Nama dan komentar wajib diisi' });
      return;
    }
    try {
      const created = await createCommentRecord({
        episodeId: req.params.episodeId,
        ...parsed.data,
      });
      res.status(201).json({ comment: created });
    } catch (err) {
      console.error('Error posting comment:', err);
      res.status(500).json({ error: 'Gagal mengirim komentar' });
    }
  });

  app.post('/api/comments/:commentId/like', async (req, res) => {
    try {
      const likesCount = await likeCommentRecord(req.params.commentId);
      if (likesCount === null) {
        res.status(404).json({ error: 'Komentar tidak ditemukan' });
        return;
      }
      res.json({ likesCount });
    } catch (err) {
      console.error('Error liking comment:', err);
      res.status(500).json({ error: 'Gagal menyukai komentar' });
    }
  });

  // Vercel Blob direct-upload endpoint (active when BLOB_READ_WRITE_TOKEN is configured on Vercel)
  app.post('/api/blob/upload', async (req, res) => {
    if (!process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
      res.status(501).json({
        mode: 'chunked',
        error: 'Vercel Blob belum dikonfigurasi; menggunakan upload bertahap (chunked).',
      });
      return;
    }
    try {
      const body = req.body as HandleUploadBody;
      const jsonResponse = await handleUpload({
        body,
        request: new Request(`${req.protocol}://${req.get('host')}${req.originalUrl}`, {
          method: 'POST',
          headers: new Headers(
            Object.entries(req.headers)
              .filter(([, value]) => typeof value === 'string')
              .map(([key, value]) => [key, value as string])
          ),
        }),
        onBeforeGenerateToken: async () => ({
          allowedContentTypes: Array.from(ALLOWED_MIME_TYPES),
          maximumSizeInBytes: MAX_FILE_SIZE_BYTES,
          addRandomSuffix: true,
        }),
        onUploadCompleted: async () => {
          // Episode metadata is persisted explicitly via POST /api/series/:seriesId/episodes
        },
      });
      res.json(jsonResponse);
    } catch (err) {
      console.error('Blob upload error:', err);
      res.status(400).json({ error: 'Gagal membuat token Vercel Blob' });
    }
  });

  // Chunked Large-File Upload Engine (supports 200 MB+ files safely in 2 MB chunks)
  app.post('/api/uploads/init', (req, res) => {
    const parsed = UploadInitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Metadata file tidak valid' });
      return;
    }
    const { fileName, mimeType, totalBytes, chunkSizeBytes } = parsed.data;
    const normalizedMime = mimeType.toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
      res.status(400).json({ error: 'Format file tidak didukung. Gunakan JPG, PNG, WebP, GIF, atau PDF.' });
      return;
    }

    const plan = planChunks(totalBytes, chunkSizeBytes ?? DEFAULT_CHUNK_SIZE_BYTES);
    const uploadId = crypto.randomUUID();
    const sessionDir = resolveSafePath(CHUNKS_DIR, uploadId);
    if (!sessionDir) {
      res.status(400).json({ error: 'Upload ID tidak valid' });
      return;
    }
    ensureDir(sessionDir);

    activeUploads.set(uploadId, {
      uploadId,
      fileName: sanitizeFileName(fileName),
      safeExtension: getExtensionFromMime(normalizedMime, fileName),
      mimeType: normalizedMime,
      totalBytes: plan.totalBytes,
      chunkSizeBytes: plan.chunkSizeBytes,
      totalChunks: plan.totalChunks,
      receivedChunks: new Set(),
      createdAt: Date.now(),
    });

    res.status(201).json({
      uploadId,
      chunkSizeBytes: plan.chunkSizeBytes,
      totalChunks: plan.totalChunks,
      mode: 'chunked',
    });
  });

  app.put(
    '/api/uploads/chunk/:uploadId/:chunkIndex',
    express.raw({ type: 'application/octet-stream', limit: '4mb' }),
    (req, res) => {
      const { uploadId } = req.params;
      const chunkIndex = Number(req.params.chunkIndex);
      if (!SAFE_UPLOAD_ID_RE.test(uploadId) || !Number.isInteger(chunkIndex) || chunkIndex < 0) {
        res.status(400).json({ error: 'Parameter chunk tidak valid' });
        return;
      }

      const meta = activeUploads.get(uploadId);
      if (!meta) {
        res.status(404).json({ error: 'Sesi upload tidak ditemukan atau sudah berakhir' });
        return;
      }
      if (chunkIndex >= meta.totalChunks) {
        res.status(400).json({ error: 'Indeks chunk di luar batas' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Isi chunk kosong' });
        return;
      }

      const sessionDir = resolveSafePath(CHUNKS_DIR, uploadId);
      if (!sessionDir) {
        res.status(400).json({ error: 'Direktori chunk tidak valid' });
        return;
      }
      const chunkPath = resolveSafePath(sessionDir, `part-${String(chunkIndex).padStart(5, '0')}`);
      if (!chunkPath) {
        res.status(400).json({ error: 'Path chunk tidak valid' });
        return;
      }

      ensureDir(sessionDir);
      fs.writeFileSync(chunkPath, req.body);
      meta.receivedChunks.add(chunkIndex);

      res.json({
        ok: true,
        chunkIndex,
        receivedChunks: meta.receivedChunks.size,
        totalChunks: meta.totalChunks,
      });
    }
  );

  app.post('/api/uploads/complete', async (req, res) => {
    const uploadId = typeof req.body?.uploadId === 'string' ? req.body.uploadId : '';
    if (!SAFE_UPLOAD_ID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Upload ID tidak valid' });
      return;
    }
    const meta = activeUploads.get(uploadId);
    if (!meta) {
      res.status(404).json({ error: 'Sesi upload tidak ditemukan' });
      return;
    }
    if (meta.receivedChunks.size < meta.totalChunks) {
      res.status(400).json({
        error: `Upload belum lengkap (${meta.receivedChunks.size}/${meta.totalChunks} bagian diterima)`,
      });
      return;
    }

    const sessionDir = resolveSafePath(CHUNKS_DIR, uploadId);
    const outFileName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${meta.safeExtension}`;
    const finalPath = resolveSafePath(UPLOADS_DIR, outFileName);
    if (!sessionDir || !finalPath) {
      res.status(400).json({ error: 'Path tujuan tidak valid' });
      return;
    }

    try {
      ensureDir(UPLOADS_DIR);
      const writeStream = fs.createWriteStream(finalPath);
      let writtenBytes = 0;

      for (let i = 0; i < meta.totalChunks; i++) {
        const partPath = resolveSafePath(sessionDir, `part-${String(i).padStart(5, '0')}`);
        if (!partPath || !fs.existsSync(partPath)) {
          writeStream.destroy();
          if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
          res.status(400).json({ error: `Bagian ke-${i + 1} hilang` });
          return;
        }
        const chunkData = fs.readFileSync(partPath);
        writtenBytes += chunkData.length;
        await new Promise<void>((resolve, reject) => {
          writeStream.write(chunkData, (err) => (err ? reject(err) : resolve()));
        });
      }

      await new Promise<void>((resolve, reject) => {
        writeStream.end((err?: Error | null) => (err ? reject(err) : resolve()));
      });

      fs.rmSync(sessionDir, { recursive: true, force: true });
      activeUploads.delete(uploadId);

      res.json({
        fileUrl: `/uploads/${outFileName}`,
        fileName: meta.fileName,
        fileSizeBytes: writtenBytes,
      });
    } catch (err) {
      console.error('Error assembling chunked upload:', err);
      res.status(500).json({ error: 'Gagal menggabungkan bagian file' });
    }
  });

  app.delete('/api/uploads/:uploadId', (req, res) => {
    const { uploadId } = req.params;
    if (!SAFE_UPLOAD_ID_RE.test(uploadId)) {
      res.status(400).json({ error: 'Upload ID tidak valid' });
      return;
    }
    const sessionDir = resolveSafePath(CHUNKS_DIR, uploadId);
    if (sessionDir && fs.existsSync(sessionDir)) {
      fs.rmSync(sessionDir, { recursive: true, force: true });
    }
    activeUploads.delete(uploadId);
    res.json({ ok: true });
  });

  // Periodic cleanup of stale partial uploads (>2 hours)
  setInterval(() => {
    const cutoff = Date.now() - 2 * 60 * 60 * 1000;
    for (const [id, meta] of activeUploads.entries()) {
      if (meta.createdAt < cutoff) {
        const dir = resolveSafePath(CHUNKS_DIR, id);
        if (dir && fs.existsSync(dir)) {
          fs.rmSync(dir, { recursive: true, force: true });
        }
        activeUploads.delete(id);
      }
    }
  }, 30 * 60 * 1000).unref();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KomaToon server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
