import { upload as vercelBlobUpload } from '@vercel/blob/client';
import type { UploadCompleteResponse, UploadInitResponse } from '../types/comic.ts';
import { planChunks, sanitizeFileName } from './comicLogic.ts';

export interface UploadFileProgress {
  fileIndex: number;
  fileName: string;
  uploadedBytes: number;
  totalBytes: number;
  currentChunk: number;
  totalChunks: number;
  status: 'pending' | 'compressing' | 'uploading' | 'completed' | 'error';
  errorMessage?: string;
}

export async function compressImageToWebp(
  file: File,
  maxWidth = 1080,
  quality = 0.86
): Promise<{ file: File; width?: number; height?: number }> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') {
    return { file };
  }

  const bitmap = await createImageBitmap(file);
  const scale = bitmap.width > maxWidth ? maxWidth / bitmap.width : 1;
  const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
  const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return { file };
  }
  ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', quality)
  );
  if (!blob || blob.size >= file.size) {
    return { file, width: targetWidth, height: targetHeight };
  }
  const baseName = file.name.replace(/\.[^.]+$/, '');
  const compressed = new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  return { file: compressed, width: targetWidth, height: targetHeight };
}

export async function uploadFileSmart(options: {
  file: File;
  useVercelBlob: boolean;
  onProgress?: (update: {
    uploadedBytes: number;
    totalBytes: number;
    currentChunk: number;
    totalChunks: number;
  }) => void;
}): Promise<UploadCompleteResponse> {
  const { file, useVercelBlob, onProgress } = options;

  // Attempt direct Vercel Blob client upload when configured on Vercel
  if (useVercelBlob) {
    try {
      const safeName = `${Date.now()}-${sanitizeFileName(file.name)}`;
      const blob = await vercelBlobUpload(safeName, file, {
        access: 'public',
        handleUploadUrl: '/api/blob/upload',
        onUploadProgress: (evt) => {
          onProgress?.({
            uploadedBytes: evt.loaded,
            totalBytes: evt.total || file.size,
            currentChunk: 1,
            totalChunks: 1,
          });
        },
      });
      return {
        fileUrl: blob.url,
        fileName: file.name,
        fileSizeBytes: file.size,
      };
    } catch {
      // Gracefully fall back to 2MB chunked upload API
    }
  }

  // Chunked upload API: splits files into 2MB pieces (safely under Vercel's 4.5MB limit)
  const chunkSizeBytes = 2 * 1024 * 1024;
  const plan = planChunks(file.size, chunkSizeBytes);

  const initRes = await fetch('/api/uploads/init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      mimeType: file.type || 'image/jpeg',
      totalBytes: file.size,
      chunkSizeBytes: plan.chunkSizeBytes,
    }),
  });
  if (!initRes.ok) {
    const errBody = await initRes.json().catch(() => ({}));
    throw new Error(errBody.error || 'Gagal memulai sesi upload.');
  }

  const session = (await initRes.json()) as UploadInitResponse;
  let uploadedBytes = 0;

  try {
    for (let i = 0; i < session.totalChunks; i++) {
      const start = i * session.chunkSizeBytes;
      const end = Math.min(file.size, start + session.chunkSizeBytes);
      const slice = file.slice(start, end);
      const chunkBuffer = await slice.arrayBuffer();

      let attempt = 0;
      let success = false;
      let lastError = '';

      while (attempt < 3 && !success) {
        attempt += 1;
        try {
          const chunkRes = await fetch(`/api/uploads/chunk/${session.uploadId}/${i}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/octet-stream' },
            body: chunkBuffer,
          });
          if (!chunkRes.ok) {
            const errJson = await chunkRes.json().catch(() => ({}));
            throw new Error(errJson.error || `Gagal mengunggah bagian ${i + 1}`);
          }
          success = true;
        } catch (err) {
          lastError = err instanceof Error ? err.message : 'Koneksi terputus';
          if (attempt < 3) {
            await new Promise((r) => setTimeout(r, 400 * attempt));
          }
        }
      }

      if (!success) {
        throw new Error(lastError || `Bagian ${i + 1} gagal diunggah setelah 3 percobaan.`);
      }

      uploadedBytes = end;
      onProgress?.({
        uploadedBytes,
        totalBytes: file.size,
        currentChunk: i + 1,
        totalChunks: session.totalChunks,
      });
    }

    const completeRes = await fetch('/api/uploads/complete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId: session.uploadId }),
    });
    if (!completeRes.ok) {
      const errBody = await completeRes.json().catch(() => ({}));
      throw new Error(errBody.error || 'Gagal menggabungkan bagian file.');
    }

    return (await completeRes.json()) as UploadCompleteResponse;
  } catch (err) {
    fetch(`/api/uploads/${session.uploadId}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  }
}
