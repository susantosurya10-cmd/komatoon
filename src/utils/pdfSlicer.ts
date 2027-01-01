import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface SlicedPdfPage {
  file: File;
  previewUrl: string;
  pageNumber: number;
  width: number;
  height: number;
}

export async function slicePdfToComicPanels(
  pdfFile: File,
  onPageProgress?: (current: number, total: number) => void
): Promise<SlicedPdfPage[]> {
  const arrayBuffer = await pdfFile.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdf = await loadingTask.promise;

  const baseName = pdfFile.name.replace(/\.pdf$/i, '') || 'episode';
  const results: SlicedPdfPage[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    onPageProgress?.(pageNum, pdf.numPages);
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    // Target crisp ~1000px webtoon strip width without exploding memory
    const targetScale = Math.min(2.2, Math.max(1.2, 1000 / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale: targetScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error(`Tidak dapat menyiapkan kanvas untuk halaman ${pageNum}.`);
    }

    await page.render({ canvas, canvasContext: context, viewport }).promise;

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.88)
    );
    if (!blob) {
      throw new Error(`Gagal mengekspor halaman ${pageNum}.`);
    }

    const padded = String(pageNum).padStart(2, '0');
    const file = new File([blob], `${baseName}-halaman-${padded}.webp`, {
      type: 'image/webp',
    });
    const previewUrl = URL.createObjectURL(file);

    results.push({
      file,
      previewUrl,
      pageNumber: pageNum,
      width: canvas.width,
      height: canvas.height,
    });
  }

  return results;
}
