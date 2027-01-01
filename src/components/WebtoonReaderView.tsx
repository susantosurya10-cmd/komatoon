import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Heart,
  MessageSquare,
  Send,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import type { ComicSeries, CommentItem, Episode } from '../types/comic.ts';
import {
  calculateScrollProgress,
  findAdjacentEpisodes,
  formatCompactId,
} from '../utils/comicLogic.ts';

type ReaderTheme = 'light' | 'sepia' | 'dark';
type ReadingMode = 'vertical' | 'paged';

interface WebtoonReaderViewProps {
  series: ComicSeries;
  episode: Episode;
  isLiked: boolean;
  onBackToSeries: () => void;
  onSelectEpisode: (episodeId: string) => void;
  onToggleLike: (episodeId: string) => void;
}

const THEME_STYLES: Record<ReaderTheme, { outer: string; card: string; text: string; muted: string; border: string; bar: string }> = {
  light: {
    outer: 'bg-neutral-100 text-neutral-900',
    card: 'bg-white',
    text: 'text-neutral-900',
    muted: 'text-neutral-600',
    border: 'border-neutral-200',
    bar: 'bg-white/95 border-neutral-200 text-neutral-900',
  },
  sepia: {
    outer: 'bg-[#f4efe4] text-[#2e261d]',
    card: 'bg-[#faf6ee]',
    text: 'text-[#2e261d]',
    muted: 'text-[#6a5c4d]',
    border: 'border-[#dfd5c3]',
    bar: 'bg-[#faf6ee]/95 border-[#dfd5c3] text-[#2e261d]',
  },
  dark: {
    outer: 'bg-[#111315] text-neutral-100',
    card: 'bg-[#1a1d21]',
    text: 'text-neutral-100',
    muted: 'text-neutral-400',
    border: 'border-neutral-800',
    bar: 'bg-[#16191d]/95 border-neutral-800 text-neutral-100',
  },
};

export function WebtoonReaderView({
  series,
  episode,
  isLiked,
  onBackToSeries,
  onSelectEpisode,
  onToggleLike,
}: WebtoonReaderViewProps) {
  const [theme, setTheme] = useState<ReaderTheme>('light');
  const [mode, setMode] = useState<ReadingMode>('vertical');
  const [pageIndex, setPageIndex] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [hudVisible, setHudVisible] = useState(true);
  const [copied, setCopied] = useState(false);

  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [authorName, setAuthorName] = useState('');
  const [commentText, setCommentText] = useState('');
  const [commentError, setCommentError] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [likedCommentIds, setLikedCommentIds] = useState<Set<string>>(() => new Set());

  const lastScrollY = useRef(0);
  const styles = THEME_STYLES[theme];

  const { prev, next } = useMemo(
    () => findAdjacentEpisodes(series.episodes, episode.id),
    [series.episodes, episode.id]
  );

  // Reset reader scroll & load comments whenever episode changes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setPageIndex(0);
    setScrollProgress(0);
    setHudVisible(true);

    // Record view
    fetch(`/api/episodes/${episode.id}/view`, { method: 'POST' }).catch(() => {});

    let cancelled = false;
    setCommentsLoading(true);
    fetch(`/api/episodes/${episode.id}/comments`)
      .then((res) => (res.ok ? res.json() : { comments: [] }))
      .then((data) => {
        if (!cancelled) {
          setComments(Array.isArray(data.comments) ? data.comments : []);
          setCommentsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setCommentsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [episode.id]);

  // Scroll progress tracking + subtle auto-hide top bar on downward scroll
  useEffect(() => {
    const handleScroll = () => {
      const top = window.scrollY;
      const pct =
        mode === 'paged' && episode.panels.length > 0
          ? Math.round(((pageIndex + 1) / episode.panels.length) * 100)
          : calculateScrollProgress(top, document.documentElement.scrollHeight, window.innerHeight);
      setScrollProgress(pct);

      if (top < 64) {
        setHudVisible(true);
      } else if (top > lastScrollY.current + 18) {
        setHudVisible(false);
      } else if (top < lastScrollY.current - 18) {
        setHudVisible(true);
      }
      lastScrollY.current = top;
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [mode, pageIndex, episode.panels.length]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (mode === 'paged') {
        if (e.key === 'ArrowRight') {
          setPageIndex((i) => Math.min(episode.panels.length - 1, i + 1));
        } else if (e.key === 'ArrowLeft') {
          setPageIndex((i) => Math.max(0, i - 1));
        }
      } else {
        if (e.key === 'ArrowRight' && next) onSelectEpisode(next.id);
        if (e.key === 'ArrowLeft' && prev) onSelectEpisode(prev.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, episode.panels.length, next, prev, onSelectEpisode]);

  const handleShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    setCommentError('');
    if (authorName.trim().length < 2 || commentText.trim().length < 2) {
      setCommentError('Nama dan komentar minimal 2 karakter.');
      return;
    }
    setPostingComment(true);
    try {
      const res = await fetch(`/api/episodes/${episode.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: authorName.trim(),
          content: commentText.trim(),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Gagal mengirim komentar.');
      }
      const data = await res.json();
      setComments((prevComments) => [data.comment, ...prevComments]);
      setCommentText('');
    } catch (err) {
      setCommentError(err instanceof Error ? err.message : 'Gagal mengirim komentar.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleLikeComment = async (commentId: string) => {
    if (likedCommentIds.has(commentId)) return;
    setLikedCommentIds((s) => new Set(s).add(commentId));
    setComments((list) =>
      list.map((c) => (c.id === commentId ? { ...c, likesCount: c.likesCount + 1 } : c))
    );
    try {
      await fetch(`/api/comments/${commentId}/like`, { method: 'POST' });
    } catch {
      // ignore optimistic failure
    }
  };

  const activePanel = episode.panels[pageIndex] ?? episode.panels[0];

  return (
    <div className={`min-h-screen transition-colors duration-200 ${styles.outer}`}>
      {/* Sticky Minimal Reader Header (h-12, <= 15% mobile height) */}
      <header
        className={`fixed top-0 inset-x-0 z-50 h-12 border-b backdrop-blur-sm transition-transform duration-200 ${
          styles.bar
        } ${hudVisible ? 'translate-y-0' : '-translate-y-full'}`}
      >
        <div className="max-w-[1040px] mx-auto h-full px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToSeries}
              aria-label="Kembali ke detail komik"
              className="p-1.5 rounded-md hover:bg-black/5 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <p className="text-[11px] leading-none opacity-70 truncate">{series.title}</p>
              <p className="text-xs sm:text-sm font-semibold truncate leading-tight">
                Ep. {episode.episodeNumber}: {episode.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Pilih episode"
              value={episode.id}
              onChange={(e) => onSelectEpisode(e.target.value)}
              className={`hidden md:block text-xs font-medium py-1 px-2 rounded border bg-transparent ${styles.border}`}
            >
              {series.episodes.map((ep) => (
                <option key={ep.id} value={ep.id} className="text-neutral-900 bg-white">
                  Ep. {ep.episodeNumber} — {ep.title}
                </option>
              ))}
            </select>

            <div className={`inline-flex items-center rounded-md border overflow-hidden ${styles.border}`}>
              <button
                type="button"
                onClick={() => setMode('vertical')}
                className={`px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  mode === 'vertical' ? 'bg-[#009944] text-white' : 'hover:bg-black/5'
                }`}
              >
                Gulir
              </button>
              <button
                type="button"
                onClick={() => setMode('paged')}
                className={`px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                  mode === 'paged' ? 'bg-[#009944] text-white' : 'hover:bg-black/5'
                }`}
              >
                Halaman
              </button>
            </div>

            <div className={`hidden sm:inline-flex items-center rounded-md border overflow-hidden ${styles.border}`}>
              {(
                [
                  { id: 'light', label: 'Terang' },
                  { id: 'sepia', label: 'Sepia' },
                  { id: 'dark', label: 'Gelap' },
                ] as Array<{ id: ReaderTheme; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  aria-pressed={theme === opt.id}
                  className={`px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                    theme === opt.id ? 'bg-neutral-900 text-white' : 'hover:bg-black/5'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setTheme((t) => (t === 'light' ? 'sepia' : t === 'sepia' ? 'dark' : 'light'))
              }
              aria-label="Ganti tema pembaca"
              className={`sm:hidden px-2 py-1 text-[11px] font-semibold rounded-md border cursor-pointer whitespace-nowrap ${styles.border}`}
            >
              {theme === 'light' ? 'Terang' : theme === 'sepia' ? 'Sepia' : 'Gelap'}
            </button>

            <span className="hidden sm:inline font-mono text-[11px] tabular-nums opacity-75 w-9 text-right">
              {scrollProgress}%
            </span>
          </div>
        </div>

        {/* Reading Progress Bar */}
        <div className="h-[2px] w-full bg-black/10">
          <div
            className="h-full bg-[#00DC64] transition-all duration-100"
            style={{ width: `${scrollProgress}%` }}
          />
        </div>
      </header>

      {/* Main Seamless Comic Strip Canvas */}
      <main className="pt-12 pb-16">
        {mode === 'vertical' ? (
          <div
            onClick={() => setHudVisible((v) => !v)}
            data-testid="reader-strip"
            className="max-w-[760px] mx-auto bg-white shadow-sm"
          >
            {episode.panels.map((panel, idx) => (
              <img
                key={panel.id}
                src={panel.imageUrl}
                alt={`${series.title} Episode ${episode.episodeNumber} halaman ${idx + 1}`}
                loading={idx < 3 ? 'eager' : 'lazy'}
                decoding="async"
                referrerPolicy="no-referrer"
                className="block w-full h-auto m-0 p-0 select-none"
              />
            ))}
          </div>
        ) : (
          <div className="max-w-[760px] mx-auto px-3 pt-4">
            {activePanel && (
              <div className="bg-white shadow-sm overflow-hidden rounded-md">
                <img
                  src={activePanel.imageUrl}
                  alt={`${series.title} Episode ${episode.episodeNumber} halaman ${pageIndex + 1}`}
                  referrerPolicy="no-referrer"
                  className="block w-full h-auto select-none"
                />
              </div>
            )}
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={pageIndex === 0}
                onClick={() => {
                  setPageIndex((i) => Math.max(0, i - 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border cursor-pointer disabled:opacity-40 ${styles.border} ${styles.card}`}
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Sebelumnya</span>
              </button>
              <span className="font-mono text-sm tabular-nums font-medium">
                {pageIndex + 1} / {episode.panels.length}
              </span>
              <button
                type="button"
                disabled={pageIndex >= episode.panels.length - 1}
                onClick={() => {
                  setPageIndex((i) => Math.min(episode.panels.length - 1, i + 1));
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-lg border cursor-pointer disabled:opacity-40 ${styles.border} ${styles.card}`}
              >
                <span>Berikutnya</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Bottom Creator Note, Actions & Prev/Next Episode */}
        <section className="max-w-[760px] mx-auto px-4 mt-8">
          <div className={`rounded-xl border p-5 sm:p-6 ${styles.card} ${styles.border}`}>
            {episode.creatorNote && (
              <div className={`pb-5 mb-5 border-b ${styles.border}`}>
                <p className={`text-xs font-semibold mb-1.5 ${styles.muted}`}>Catatan Kreator</p>
                <p className="text-sm leading-relaxed">{episode.creatorNote}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onToggleLike(episode.id)}
                  aria-pressed={isLiked}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border transition-colors cursor-pointer tabular-nums ${
                    isLiked
                      ? 'bg-[#009944] text-white border-[#009944]'
                      : `${styles.border} hover:bg-black/5`
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                  <span>{formatCompactId(episode.likesCount)}</span>
                </button>

                <button
                  type="button"
                  onClick={handleShare}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg border transition-colors cursor-pointer ${styles.border} hover:bg-black/5`}
                >
                  {copied ? <Check className="w-4 h-4 text-[#009944]" /> : <Share2 className="w-4 h-4" />}
                  <span>{copied ? 'Tautan Disalin' : 'Bagikan'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!prev}
                  onClick={() => prev && onSelectEpisode(prev.id)}
                  className={`inline-flex items-center gap-1 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg border cursor-pointer disabled:opacity-40 ${styles.border} hover:bg-black/5`}
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Ep. Sblm</span>
                </button>
                <button
                  type="button"
                  disabled={!next}
                  onClick={() => next && onSelectEpisode(next.id)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#009944] hover:bg-[#007a36] text-white cursor-pointer disabled:opacity-40"
                >
                  <span>Ep. Brkt</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Reader Comments */}
          <div className={`rounded-xl border p-5 sm:p-6 mt-6 ${styles.card} ${styles.border}`}>
            <div className="flex items-center gap-2 mb-5">
              <MessageSquare className="w-4 h-4 text-[#009944]" />
              <h2 className="font-display text-lg font-bold">
                Komentar Pembaca{' '}
                <span className={`font-mono text-sm font-normal tabular-nums ${styles.muted}`}>
                  ({comments.length})
                </span>
              </h2>
            </div>

            <form onSubmit={handlePostComment} className={`pb-6 mb-6 border-b ${styles.border} space-y-3`}>
              <div>
                <label htmlFor="comment-author" className={`block text-xs font-semibold mb-1 ${styles.muted}`}>
                  Nama
                </label>
                <input
                  id="comment-author"
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Nama panggilanmu"
                  maxLength={60}
                  className={`w-full sm:w-64 px-3 py-2 text-sm rounded-lg border bg-transparent focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944] ${styles.border}`}
                />
              </div>
              <div>
                <label htmlFor="comment-content" className={`block text-xs font-semibold mb-1 ${styles.muted}`}>
                  Komentar
                </label>
                <textarea
                  id="comment-content"
                  rows={3}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Tulis pendapatmu tentang episode ini..."
                  maxLength={800}
                  className={`w-full px-3 py-2 text-sm rounded-lg border bg-transparent focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944] ${styles.border}`}
                />
              </div>
              {commentError && (
                <p className="text-xs font-medium text-red-600" role="alert">
                  {commentError}
                </p>
              )}
              <button
                type="submit"
                disabled={postingComment}
                className="inline-flex items-center gap-2 px-5 py-2 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{postingComment ? 'Mengirim...' : 'Kirim Komentar'}</span>
              </button>
            </form>

            {commentsLoading ? (
              <p className={`text-sm ${styles.muted}`}>Memuat komentar...</p>
            ) : comments.length === 0 ? (
              <p className={`text-sm ${styles.muted}`}>
                Belum ada komentar. Jadilah yang pertama berkomentar!
              </p>
            ) : (
              <ul className={`divide-y ${styles.border}`}>
                {comments.map((cmt) => {
                  const dateText = new Date(cmt.createdAt).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  });
                  const liked = likedCommentIds.has(cmt.id);
                  return (
                    <li key={cmt.id} className="py-4">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-sm">{cmt.authorName}</span>
                        <span className={styles.muted}>{dateText}</span>
                      </div>
                      <p className="mt-1.5 text-sm leading-relaxed">{cmt.content}</p>
                      <button
                        type="button"
                        onClick={() => handleLikeComment(cmt.id)}
                        disabled={liked}
                        className={`mt-2 inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer tabular-nums ${
                          liked ? 'text-[#009944]' : styles.muted
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>{cmt.likesCount}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
