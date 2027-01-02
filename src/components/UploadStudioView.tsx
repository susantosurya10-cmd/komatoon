import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  FileImage,
  FileText,
  FolderPlus,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppStorageInfo,
  ComicSeries,
  GenreName,
  ScheduleDay,
  SeriesSummary,
} from '../types/comic.ts';
import {
  SCHEDULE_DAYS,
  calculateUploadPercent,
  formatBytes,
  moveItemInArray,
} from '../utils/comicLogic.ts';
import {
  compressImageToWebp,
  uploadFileSmart,
  type UploadFileProgress,
} from '../utils/uploader.ts';
import { ComicCover } from './ComicCover.tsx';

interface DraftPanel {
  localId: string;
  file: File;
  previewUrl: string;
  width?: number;
  height?: number;
}

interface UploadStudioViewProps {
  seriesList: SeriesSummary[];
  initialSeriesId?: string | null;
  onEpisodePublished: (seriesId: string, episodeId: string) => void;
  onSeriesCreated: (newSeries: SeriesSummary) => void;
  onOpenSeries: (seriesId: string) => void;
  onDataChanged: () => void;
}

const GENRE_OPTIONS: GenreName[] = [
  'Budaya & Misteri',
  'Slice of Life',
  'Aksi & Fantasi',
  'Kuliner',
  'Drama',
  'Komedi',
  'Romantis',
];

export function UploadStudioView({
  seriesList,
  initialSeriesId,
  onEpisodePublished,
  onSeriesCreated,
  onOpenSeries,
  onDataChanged,
}: UploadStudioViewProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'manage'>('upload');
  const [storageInfo, setStorageInfo] = useState<AppStorageInfo | null>(null);
  const [neonSql, setNeonSql] = useState('');
  const [sqlCopied, setSqlCopied] = useState(false);

  // Episode form state
  const [selectedSeriesId, setSelectedSeriesId] = useState<string>(
    initialSeriesId || seriesList[0]?.id || ''
  );
  const [uploadMode, setUploadMode] = useState<'images' | 'pdf'>('images');
  const [episodeNumber, setEpisodeNumber] = useState<number>(2);
  const [episodeTitle, setEpisodeTitle] = useState('');
  const [creatorNote, setCreatorNote] = useState('');
  const [autoCompress, setAutoCompress] = useState(true);
  const [draftPanels, setDraftPanels] = useState<DraftPanel[]>([]);
  const [slicingPdf, setSlicingPdf] = useState<{ current: number; total: number } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [fileProgressList, setFileProgressList] = useState<UploadFileProgress[]>([]);
  const [formError, setFormError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Create new series inline drawer
  const [showNewSeries, setShowNewSeries] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCreator, setNewCreator] = useState('');
  const [newGenre, setNewGenre] = useState<GenreName>('Budaya & Misteri');
  const [newDay, setNewDay] = useState<ScheduleDay>('Jumat');
  const [newSynopsis, setNewSynopsis] = useState('');
  const [creatingSeries, setCreatingSeries] = useState(false);
  const [newSeriesError, setNewSeriesError] = useState('');
  const [newCoverFile, setNewCoverFile] = useState<File | null>(null);

  // Manage tab state
  const [manageDetail, setManageDetail] = useState<ComicSeries | null>(null);
  const [manageLoading, setManageLoading] = useState(false);
  const [deletingEpId, setDeletingEpId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch('/api/meta/storage')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setStorageInfo(data))
      .catch(() => {});

    fetch('/api/meta/neon-sql')
      .then((r) => (r.ok ? r.text() : ''))
      .then((text) => setNeonSql(text))
      .catch(() => {});
  }, []);

  // Suggest next episode number when series changes
  useEffect(() => {
    const target = seriesList.find((s) => s.id === selectedSeriesId);
    if (target) {
      setEpisodeNumber((target.latestEpisodeNumber || 0) + 1);
    }
  }, [selectedSeriesId, seriesList]);

  useEffect(() => {
    if (activeTab !== 'manage' || !selectedSeriesId) return;
    let cancelled = false;
    setManageLoading(true);
    fetch(`/api/series/${selectedSeriesId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) {
          setManageDetail(data?.series ?? null);
          setManageLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setManageLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, selectedSeriesId]);

  const totalDraftBytes = useMemo(
    () => draftPanels.reduce((acc, p) => acc + p.file.size, 0),
    [draftPanels]
  );

  const overallProgressPercent = useMemo(() => {
    if (fileProgressList.length === 0) return 0;
    const total = fileProgressList.reduce((acc, p) => acc + p.totalBytes, 0);
    const done = fileProgressList.reduce((acc, p) => acc + p.uploadedBytes, 0);
    return calculateUploadPercent(done, total);
  }, [fileProgressList]);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFormError('');
    setSuccessMsg('');

    const files = Array.from(fileList);
    const pdfFile = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));

    if (pdfFile) {
      setUploadMode('pdf');
      setSlicingPdf({ current: 0, total: 1 });
      try {
        const { slicePdfToComicPanels } = await import('../utils/pdfSlicer.ts');
        const sliced = await slicePdfToComicPanels(pdfFile, (cur, total) => {
          setSlicingPdf({ current: cur, total });
        });
        const newDrafts: DraftPanel[] = sliced.map((page) => ({
          localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file: page.file,
          previewUrl: page.previewUrl,
          width: page.width,
          height: page.height,
        }));
        setDraftPanels((prev) => [...prev, ...newDrafts]);
      } catch (err) {
        setFormError(
          err instanceof Error
            ? `Gagal membaca PDF: ${err.message}`
            : 'Gagal memotong halaman PDF. Pastikan file PDF tidak rusak.'
        );
      } finally {
        setSlicingPdf(null);
      }
      return;
    }

    const validImages = files.filter((f) => f.type.startsWith('image/'));
    if (validImages.length === 0) {
      setFormError('Pilih file gambar (JPG, PNG, WebP) atau satu file PDF komik.');
      return;
    }

    const sorted = validImages.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    const additions: DraftPanel[] = sorted.map((file) => ({
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setDraftPanels((prev) => [...prev, ...additions]);
  };

  const handleRemovePanel = (localId: string) => {
    setDraftPanels((prev) => {
      const target = prev.find((p) => p.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.localId !== localId);
    });
  };

  const handleMovePanel = (index: number, direction: -1 | 1) => {
    setDraftPanels((prev) => moveItemInArray(prev, index, index + direction));
  };

  const handleCreateSeries = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewSeriesError('');
    if (newTitle.trim().length < 2 || newCreator.trim().length < 2 || newSynopsis.trim().length < 10) {
      setNewSeriesError('Lengkapi judul, nama kreator, dan sinopsis (min. 10 karakter).');
      return;
    }

    setCreatingSeries(true);
    try {
      let coverUrl = '/src/assets/images/cover_whisper_olehsari_1798814938536.jpg';
      if (newCoverFile) {
        const compressed = await compressImageToWebp(newCoverFile, 800, 0.86);
        const uploaded = await uploadFileSmart({
          file: compressed.file,
          useVercelBlob: storageInfo?.uploadEngine === 'vercel-blob',
        });
        coverUrl = uploaded.fileUrl;
      }

      const res = await fetch('/api/series', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle.trim(),
          creator: newCreator.trim(),
          genre: newGenre,
          scheduleDay: newDay,
          synopsis: newSynopsis.trim(),
          coverUrl,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Gagal membuat komik baru.');
      }
      const data = await res.json();
      const created: ComicSeries = data.series;
      const summary: SeriesSummary = {
        ...created,
        episodeCount: 0,
        latestEpisodeNumber: 0,
        latestEpisodeTitle: 'Belum ada episode',
      };
      onSeriesCreated(summary);
      setSelectedSeriesId(created.id);
      setShowNewSeries(false);
      setNewTitle('');
      setNewCreator('');
      setNewSynopsis('');
      setNewCoverFile(null);
      setSuccessMsg(`Komik "${created.title}" berhasil dibuat. Silakan upload episode pertamanya!`);
    } catch (err) {
      setNewSeriesError(err instanceof Error ? err.message : 'Gagal membuat komik.');
    } finally {
      setCreatingSeries(false);
    }
  };

  const handlePublishEpisode = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSuccessMsg('');

    if (!selectedSeriesId) {
      setFormError('Pilih seri komik terlebih dahulu.');
      return;
    }
    if (episodeTitle.trim().length < 2) {
      setFormError('Judul episode wajib diisi (minimal 2 karakter).');
      return;
    }
    if (draftPanels.length === 0) {
      setFormError('Tambahkan minimal 1 gambar panel atau file PDF komik.');
      return;
    }

    setUploading(true);
    const initialProgress: UploadFileProgress[] = draftPanels.map((p, idx) => ({
      fileIndex: idx,
      fileName: p.file.name,
      uploadedBytes: 0,
      totalBytes: Math.max(1, p.file.size),
      currentChunk: 0,
      totalChunks: Math.max(1, Math.ceil(p.file.size / (2 * 1024 * 1024))),
      status: 'pending',
    }));
    setFileProgressList(initialProgress);

    const uploadedPanels: Array<{
      imageUrl: string;
      fileName: string;
      fileSizeBytes: number;
      width?: number;
      height?: number;
    }> = [];

    try {
      for (let i = 0; i < draftPanels.length; i++) {
        const draft = draftPanels[i];
        let fileToUpload = draft.file;
        let width = draft.width;
        let height = draft.height;

        if (autoCompress && draft.file.type.startsWith('image/') && draft.file.size > 350 * 1024) {
          setFileProgressList((list) =>
            list.map((item, idx) => (idx === i ? { ...item, status: 'compressing' } : item))
          );
          const result = await compressImageToWebp(draft.file, 1080, 0.86);
          fileToUpload = result.file;
          width = result.width ?? width;
          height = result.height ?? height;
        }

        setFileProgressList((list) =>
          list.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  status: 'uploading',
                  totalBytes: Math.max(1, fileToUpload.size),
                  fileName: fileToUpload.name,
                }
              : item
          )
        );

        const completed = await uploadFileSmart({
          file: fileToUpload,
          useVercelBlob: storageInfo?.uploadEngine === 'vercel-blob',
          onProgress: (p) => {
            setFileProgressList((list) =>
              list.map((item, idx) =>
                idx === i
                  ? {
                      ...item,
                      uploadedBytes: p.uploadedBytes,
                      totalBytes: Math.max(1, p.totalBytes),
                      currentChunk: p.currentChunk,
                      totalChunks: p.totalChunks,
                    }
                  : item
              )
            );
          },
        });

        setFileProgressList((list) =>
          list.map((item, idx) =>
            idx === i
              ? {
                  ...item,
                  status: 'completed',
                  uploadedBytes: Math.max(1, fileToUpload.size),
                  currentChunk: item.totalChunks,
                }
              : item
          )
        );

        uploadedPanels.push({
          imageUrl: completed.fileUrl,
          fileName: completed.fileName,
          fileSizeBytes: completed.fileSizeBytes,
          width,
          height,
        });
      }

      const saveRes = await fetch(`/api/series/${selectedSeriesId}/episodes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          episodeNumber: Math.max(1, Math.floor(episodeNumber)),
          title: episodeTitle.trim(),
          creatorNote: creatorNote.trim(),
          thumbnailUrl: uploadedPanels[0]?.imageUrl,
          status: 'published',
          panels: uploadedPanels,
        }),
      });
      if (!saveRes.ok) {
        const err = await saveRes.json().catch(() => ({}));
        throw new Error(err.error || 'Gagal menyimpan episode ke database.');
      }

      const savedData = await saveRes.json();
      draftPanels.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      setDraftPanels([]);
      setEpisodeTitle('');
      setCreatorNote('');
      onDataChanged();
      onEpisodePublished(selectedSeriesId, savedData.episode.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Upload episode gagal.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteEpisode = async (seriesId: string, episodeId: string) => {
    setDeletingEpId(episodeId);
    try {
      const res = await fetch(`/api/series/${seriesId}/episodes/${episodeId}`, {
        method: 'DELETE',
      });
      if (!res.ok) return;
      setManageDetail((prev) =>
        prev
          ? { ...prev, episodes: prev.episodes.filter((ep) => ep.id !== episodeId) }
          : null
      );
      onDataChanged();
    } finally {
      setDeletingEpId(null);
    }
  };

  const handleCopySql = async () => {
    if (!neonSql) return;
    try {
      await navigator.clipboard.writeText(neonSql);
      setSqlCopied(true);
      setTimeout(() => setSqlCopied(false), 2000);
    } catch {
      setSqlCopied(false);
    }
  };

  return (
    <div className="bg-neutral-50 min-h-[calc(100vh-4rem)] py-8 sm:py-10">
      <div className="max-w-[1040px] mx-auto px-4 sm:px-6">
        {/* Studio Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-neutral-950">
              Studio Kreator
            </h1>
            <p className="mt-1 text-sm text-neutral-600">
              Unggah episode gambar resolusi tinggi atau PDF komik hingga 200 MB per file.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Menu studio kreator"
            className="inline-flex p-1 bg-neutral-200/70 rounded-lg shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'upload'}
              onClick={() => setActiveTab('upload')}
              className={`px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'upload'
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Upload Episode
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'manage'}
              onClick={() => setActiveTab('manage')}
              className={`px-4 py-1.5 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'manage'
                  ? 'bg-white text-neutral-950 shadow-sm'
                  : 'text-neutral-600 hover:text-neutral-950'
              }`}
            >
              Kelola &amp; Deploy
            </button>
          </div>
        </div>

        {activeTab === 'upload' ? (
          <div className="mt-7 space-y-6">
            {/* Inline Create New Series Panel */}
            {showNewSeries && (
              <form
                onSubmit={handleCreateSeries}
                className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200">
                  <h2 className="font-display text-lg font-bold text-neutral-950">
                    Buat Seri Komik Baru
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowNewSeries(false)}
                    className="text-xs font-semibold text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-series-title" className="block text-xs font-semibold text-neutral-700 mb-1">
                      Judul Komik
                    </label>
                    <input
                      id="new-series-title"
                      type="text"
                      value={newTitle}
                      onChange={(e) => setNewTitle(e.target.value)}
                      placeholder="Contoh: Misteri Kawah Ijen"
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-series-creator" className="block text-xs font-semibold text-neutral-700 mb-1">
                      Nama Kreator
                    </label>
                    <input
                      id="new-series-creator"
                      type="text"
                      value={newCreator}
                      onChange={(e) => setNewCreator(e.target.value)}
                      placeholder="Nama penulis / tim"
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                    />
                  </div>
                  <div>
                    <label htmlFor="new-series-genre" className="block text-xs font-semibold text-neutral-700 mb-1">
                      Genre
                    </label>
                    <select
                      id="new-series-genre"
                      value={newGenre}
                      onChange={(e) => setNewGenre(e.target.value as GenreName)}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                    >
                      {GENRE_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="new-series-day" className="block text-xs font-semibold text-neutral-700 mb-1">
                      Hari Terbit
                    </label>
                    <select
                      id="new-series-day"
                      value={newDay}
                      onChange={(e) => setNewDay(e.target.value as ScheduleDay)}
                      className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                    >
                      {SCHEDULE_DAYS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="new-series-synopsis" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Sinopsis
                  </label>
                  <textarea
                    id="new-series-synopsis"
                    rows={3}
                    value={newSynopsis}
                    onChange={(e) => setNewSynopsis(e.target.value)}
                    placeholder="Ceritakan secara singkat premis utama komikmu..."
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                  />
                </div>

                <div>
                  <label htmlFor="new-series-cover" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Sampul Komik (Opsional, 3:4)
                  </label>
                  <input
                    id="new-series-cover"
                    type="file"
                    accept="image/*"
                    onChange={(e) => setNewCoverFile(e.target.files?.[0] ?? null)}
                    className="text-xs text-neutral-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-[#007a36] hover:file:bg-emerald-100"
                  />
                </div>

                {newSeriesError && (
                  <p className="text-xs font-medium text-red-600" role="alert">
                    {newSeriesError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={creatingSeries}
                  className="px-5 py-2 text-sm font-semibold text-white bg-neutral-950 hover:bg-neutral-800 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {creatingSeries ? 'Menyimpan...' : 'Simpan Seri Baru'}
                </button>
              </form>
            )}

            {/* Main Episode Upload Form */}
            <form
              onSubmit={handlePublishEpisode}
              className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-7 space-y-6"
            >
              {/* Series & Episode Metadata */}
              <div className="grid sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6">
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="upload-series" className="text-xs font-semibold text-neutral-700">
                      Pilih Komik
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowNewSeries((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#007a36] hover:underline cursor-pointer"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      <span>Seri Baru</span>
                    </button>
                  </div>
                  <select
                    id="upload-series"
                    value={selectedSeriesId}
                    onChange={(e) => setSelectedSeriesId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                  >
                    {seriesList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title} ({s.episodeCount} ep)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="upload-ep-num" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Nomor Ep.
                  </label>
                  <input
                    id="upload-ep-num"
                    type="number"
                    min={1}
                    value={episodeNumber}
                    onChange={(e) => setEpisodeNumber(Number(e.target.value) || 1)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="upload-ep-title" className="block text-xs font-semibold text-neutral-700 mb-1">
                    Judul Episode
                  </label>
                  <input
                    id="upload-ep-title"
                    type="text"
                    value={episodeTitle}
                    onChange={(e) => setEpisodeTitle(e.target.value)}
                    placeholder="Contoh: Rahasia Desa Olehsari"
                    maxLength={140}
                    className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="upload-creator-note" className="block text-xs font-semibold text-neutral-700 mb-1">
                  Catatan Kreator (Opsional)
                </label>
                <textarea
                  id="upload-creator-note"
                  rows={2}
                  value={creatorNote}
                  onChange={(e) => setCreatorNote(e.target.value)}
                  placeholder="Pesan singkat yang tampil di bawah panel episode..."
                  maxLength={1000}
                  className="w-full px-3 py-2 text-sm border border-neutral-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
                />
              </div>

              {/* Upload Mode Toggle & Options */}
              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-neutral-100">
                <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setUploadMode('images')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      uploadMode === 'images' ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-600'
                    }`}
                  >
                    <FileImage className="w-3.5 h-3.5" />
                    <span>Banyak Gambar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setUploadMode('pdf')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      uploadMode === 'pdf' ? 'bg-white text-neutral-950 shadow-sm' : 'text-neutral-600'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>File PDF Komik</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoCompress}
                    onChange={(e) => setAutoCompress(e.target.checked)}
                    className="rounded border-neutral-300 text-[#009944] focus:ring-[#009944]"
                  />
                  <span>Kompres otomatis ke WebP tajam (hemat kuota &amp; cepat dimuat)</span>
                </label>
              </div>

              {/* Drag & Drop Upload Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  handleFilesSelected(e.dataTransfer.files);
                }}
                className={`rounded-xl border-2 border-dashed p-7 text-center transition-colors ${
                  dragOver
                    ? 'border-[#009944] bg-emerald-50/70'
                    : 'border-neutral-300 bg-neutral-50 hover:border-neutral-400'
                }`}
              >
                <Upload className="w-8 h-8 mx-auto text-[#009944] mb-3" strokeWidth={1.75} />
                <p className="font-display text-base font-bold text-neutral-900">
                  {uploadMode === 'pdf'
                    ? 'Tarik file PDF komik ke sini'
                    : 'Tarik banyak gambar panel ke sini'}
                </p>
                <p className="mt-1 text-xs sm:text-sm text-neutral-600">
                  {uploadMode === 'pdf'
                    ? 'Setiap halaman PDF otomatis dipotong menjadi panel webtoon berurutan di browser.'
                    : 'Mendukung JPG, PNG, WebP resolusi tinggi. File besar otomatis dipecah per 2 MB (aman dari batas 4,5 MB Vercel).'}
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple={uploadMode === 'images'}
                  accept={uploadMode === 'pdf' ? 'application/pdf,.pdf' : 'image/*,.pdf'}
                  onChange={(e) => {
                    handleFilesSelected(e.target.files);
                    e.target.value = '';
                  }}
                  className="sr-only"
                  aria-label="Pilih file panel komik"
                />
                <button
                  type="button"
                  disabled={uploading || Boolean(slicingPdf)}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 px-5 py-2 text-xs sm:text-sm font-semibold text-neutral-900 bg-white border border-neutral-300 hover:bg-neutral-100 rounded-lg cursor-pointer disabled:opacity-60"
                >
                  {slicingPdf
                    ? `Memotong PDF (${slicingPdf.current}/${slicingPdf.total})...`
                    : uploadMode === 'pdf'
                    ? 'Pilih File PDF'
                    : 'Pilih Gambar / PDF'}
                </button>
              </div>

              {/* Panel Preview & Reorder Strip */}
              {draftPanels.length > 0 && (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <p className="text-sm font-semibold text-neutral-900 tabular-nums">
                      Urutan Panel ({draftPanels.length} halaman · Total {formatBytes(totalDraftBytes)})
                    </p>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => {
                        draftPanels.forEach((p) => URL.revokeObjectURL(p.previewUrl));
                        setDraftPanels([]);
                      }}
                      className="text-xs font-semibold text-neutral-500 hover:text-red-600 cursor-pointer disabled:opacity-50"
                    >
                      Kosongkan semua
                    </button>
                  </div>

                  <ul className="divide-y divide-neutral-200 border border-neutral-200 rounded-lg overflow-hidden max-h-[380px] overflow-y-auto bg-white">
                    {draftPanels.map((panel, idx) => {
                      const prog = fileProgressList[idx];
                      return (
                        <li
                          key={panel.localId}
                          className="p-3 flex items-center gap-3 sm:gap-4"
                        >
                          <span className="font-mono text-xs font-semibold text-neutral-500 tabular-nums w-6 text-center shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <img
                            src={panel.previewUrl}
                            alt={`Pratinjau panel ${idx + 1}`}
                            className="w-12 h-16 object-cover rounded border border-neutral-200 bg-neutral-100 shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-neutral-900 truncate">
                              {panel.file.name}
                            </p>
                            <p className="text-xs font-mono text-neutral-500 tabular-nums">
                              {formatBytes(panel.file.size)}
                              {panel.width && panel.height ? ` · ${panel.width}×${panel.height}` : ''}
                              {prog && prog.status === 'compressing' && ' · Mengompres...'}
                              {prog && prog.status === 'uploading' &&
                                ` · Bagian ${prog.currentChunk}/${prog.totalChunks}`}
                              {prog && prog.status === 'completed' && ' · Selesai'}
                            </p>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={uploading || idx === 0}
                              onClick={() => handleMovePanel(idx, -1)}
                              aria-label={`Pindahkan panel ${idx + 1} ke atas`}
                              className="p-1.5 rounded hover:bg-neutral-100 text-neutral-600 cursor-pointer disabled:opacity-30"
                            >
                              <ArrowUp className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={uploading || idx === draftPanels.length - 1}
                              onClick={() => handleMovePanel(idx, 1)}
                              aria-label={`Pindahkan panel ${idx + 1} ke bawah`}
                              className="p-1.5 rounded hover:bg-neutral-100 text-neutral-600 cursor-pointer disabled:opacity-30"
                            >
                              <ArrowDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={uploading}
                              onClick={() => handleRemovePanel(panel.localId)}
                              aria-label={`Hapus panel ${idx + 1}`}
                              className="p-1.5 rounded hover:bg-red-50 text-neutral-500 hover:text-red-600 cursor-pointer disabled:opacity-30"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Chunked Upload Progress Bar */}
              {uploading && fileProgressList.length > 0 && (
                <div className="p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#007a36] tabular-nums">
                    <span>Mengunggah episode secara bertahap...</span>
                    <span>{overallProgressPercent}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-emerald-200/70 overflow-hidden">
                    <div
                      className="h-full bg-[#009944] transition-all duration-150"
                      style={{ width: `${overallProgressPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {formError && (
                <p className="text-sm font-medium text-red-600" role="alert">
                  {formError}
                </p>
              )}

              {successMsg && (
                <p className="text-sm font-medium text-[#007a36]" role="status">
                  {successMsg}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-neutral-100">
                <p className="text-xs text-neutral-500">
                  Urutan file di atas akan ditampilkan vertikal tanpa jeda di pembaca webtoon.
                </p>
                <button
                  type="submit"
                  disabled={uploading || Boolean(slicingPdf)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  <span>{uploading ? 'Mengunggah...' : 'Terbitkan Episode'}</span>
                </button>
              </div>
            </form>
          </div>
        ) : (
          /* Manage & Vercel + Neon Deployment Tab */
          <div className="mt-7 space-y-7">
            {/* Episode Management */}
            <section className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-neutral-200">
                <div>
                  <h2 className="font-display text-lg font-bold text-neutral-950">
                    Kelola Episode
                  </h2>
                  <p className="text-xs text-neutral-600 mt-0.5">
                    Pilih seri untuk meninjau atau menghapus episode.
                  </p>
                </div>
                <select
                  aria-label="Pilih seri untuk dikelola"
                  value={selectedSeriesId}
                  onChange={(e) => setSelectedSeriesId(e.target.value)}
                  className="px-3 py-1.5 text-sm border border-neutral-200 rounded-lg bg-white"
                >
                  {seriesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>

              {manageLoading ? (
                <p className="py-6 text-sm text-neutral-500">Memuat episode...</p>
              ) : !manageDetail || manageDetail.episodes.length === 0 ? (
                <p className="py-6 text-sm text-neutral-600">
                  Belum ada episode untuk komik ini.
                </p>
              ) : (
                <ul className="divide-y divide-neutral-200 mt-2">
                  {manageDetail.episodes.map((ep) => (
                    <li key={ep.id} className="py-3.5 flex items-center gap-4">
                      <div className="w-16 h-12 rounded overflow-hidden bg-neutral-100 shrink-0">
                        <ComicCover
                          src={ep.thumbnailUrl || manageDetail.coverUrl}
                          alt={`Ep. ${ep.episodeNumber}`}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-neutral-950 truncate">
                          Ep. {ep.episodeNumber}: {ep.title}
                        </p>
                        <p className="text-xs text-neutral-500 tabular-nums">
                          {ep.panels.length} panel · {ep.viewsCount.toLocaleString('id-ID')} pembaca
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenSeries(manageDetail.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 rounded-md cursor-pointer"
                        >
                          Lihat
                        </button>
                        <button
                          type="button"
                          disabled={deletingEpId === ep.id}
                          onClick={() => handleDeleteEpisode(manageDetail.id, ep.id)}
                          aria-label={`Hapus episode ${ep.episodeNumber}`}
                          className="p-1.5 text-neutral-500 hover:text-red-600 hover:bg-red-50 rounded-md cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Neon + Vercel Deployment Blueprint */}
            <section className="bg-white border border-neutral-200 rounded-xl p-5 sm:p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-neutral-950">
                  Panduan Deploy ke Vercel &amp; Neon PostgreSQL
                </h2>
                <p className="text-sm text-neutral-600 mt-1">
                  Aplikasi ini sudah dirancang agar bisa memproses file komik besar (chunk 2 MB + direct Vercel Blob) dan terhubung otomatis ke Neon saat variabel lingkungan diisi di Vercel.
                </p>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-sm">
                <div className="p-4 rounded-lg bg-neutral-50 border border-neutral-200">
                  <p className="text-xs font-semibold text-neutral-500">Mode Database Saat Ini</p>
                  <p className="font-display font-bold text-neutral-950 mt-1">
                    {storageInfo?.databaseEngine === 'neon-postgres'
                      ? 'Neon PostgreSQL Aktif'
                      : 'Penyimpanan Lokal (Siap Neon)'}
                  </p>
                  <p className="text-xs text-neutral-600 mt-1">
                    {storageInfo?.databaseIssue
                      ? storageInfo.databaseIssue
                      : <>Tambahkan <code className="font-mono">DATABASE_URL</code> di Vercel Environment Variables untuk beralih otomatis ke Neon.</>}
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-neutral-50 border border-neutral-200">
                  <p className="text-xs font-semibold text-neutral-500">Mode Upload File Besar</p>
                  <p className="font-display font-bold text-neutral-950 mt-1">
                    {storageInfo?.uploadEngine === 'vercel-blob'
                      ? 'Vercel Blob Direct Upload Aktif'
                      : 'Upload Bertahap (Chunk 2 MB)'}
                  </p>
                  <p className="text-xs text-neutral-600 mt-1">
                    Tambahkan <code className="font-mono">BLOB_READ_WRITE_TOKEN</code> di Vercel agar file besar diunggah langsung ke CDN tanpa batas 4,5 MB.
                  </p>
                </div>
              </div>

              <ol className="list-decimal list-inside space-y-2 text-sm text-neutral-700">
                <li>
                  Buat database baru di <strong>Neon Console</strong>, lalu jalankan skema SQL di bawah melalui menu <strong>SQL Editor</strong>.
                </li>
                <li>
                  Hubungkan repositori ke <strong>Vercel</strong> dan aktifkan integrasi <strong>Vercel Blob</strong> untuk penyimpanan panel komik berukuran besar.
                </li>
                <li>
                  Atur Environment Variables <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded">DATABASE_URL</code> dan <code className="font-mono text-xs bg-neutral-100 px-1.5 py-0.5 rounded">BLOB_READ_WRITE_TOKEN</code>, lalu deploy.
                </li>
              </ol>

              {neonSql && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-semibold text-neutral-700">
                      Skema Neon PostgreSQL (src/db/neon.sql)
                    </p>
                    <button
                      type="button"
                      onClick={handleCopySql}
                      className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-semibold text-neutral-700 bg-neutral-100 hover:bg-neutral-200 rounded-md cursor-pointer"
                    >
                      {sqlCopied ? <Check className="w-3.5 h-3.5 text-[#009944]" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{sqlCopied ? 'Disalin' : 'Salin SQL'}</span>
                    </button>
                  </div>
                  <pre className="p-4 rounded-lg bg-neutral-950 text-neutral-100 text-xs font-mono overflow-x-auto max-h-64 leading-relaxed">
                    {neonSql}
                  </pre>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
