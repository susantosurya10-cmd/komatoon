import {
  ArrowLeft,
  Bell,
  BellRing,
  BookOpen,
  Heart,
  MessageSquare,
  Plus,
  Star,
} from 'lucide-react';
import type { ComicSeries } from '../types/comic.ts';
import { formatCompactId } from '../utils/comicLogic.ts';
import { ComicCover } from './ComicCover.tsx';
import { SHOW_UPLOAD_EPISODE } from '../config/features.ts';

interface SeriesDetailViewProps {
  series: ComicSeries;
  isSubscribed: boolean;
  isSubscribing: boolean;
  readEpisodeIds: Set<string>;
  onBack: () => void;
  onToggleSubscribe: () => void;
  onReadEpisode: (episodeId: string) => void;
  onUploadForSeries: (seriesId: string) => void;
}

export function SeriesDetailView({
  series,
  isSubscribed,
  isSubscribing,
  readEpisodeIds,
  onBack,
  onToggleSubscribe,
  onReadEpisode,
  onUploadForSeries,
}: SeriesDetailViewProps) {
  const firstEpisode = series.episodes[0] ?? null;

  return (
    <div className="bg-white min-h-[calc(100vh-4rem)]">
      {/* Top Series Banner */}
      <section className="border-b border-neutral-200 bg-neutral-50">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 pt-6 pb-10">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-950 transition-colors cursor-pointer mb-6"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Kembali ke Katalog</span>
          </button>

          <div className="flex flex-col md:flex-row gap-7 md:gap-9 items-start">
            <div className="w-44 sm:w-52 aspect-[3/4] rounded-xl overflow-hidden bg-neutral-200 border border-neutral-200 shrink-0 shadow-sm">
              <ComicCover
                src={series.coverUrl}
                alt={`Sampul ${series.title}`}
                title={series.title}
                loading="eager"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex-1 min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-[#007a36]">
                {series.genre}
                <span aria-hidden="true"> · </span>
                Terbit Setiap {series.scheduleDay}
                <span aria-hidden="true"> · </span>
                {series.isOngoing ? 'Berjalan' : 'Tamat'}
              </p>

              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-neutral-950 mt-2 [text-wrap:balance]">
                {series.title}
              </h1>

              <p className="text-sm font-medium text-neutral-600 mt-1.5">
                Karya <span className="text-neutral-900">{series.creator}</span>
              </p>

              <p className="mt-4 text-[15px] leading-relaxed text-neutral-700 max-w-[65ch]">
                {series.synopsis}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-neutral-600 tabular-nums">
                <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-900">
                  <Star className="w-4 h-4 fill-[#00DC64] text-[#009944]" aria-hidden="true" />
                  {series.rating.toFixed(1)}
                </span>
                <span>{formatCompactId(series.viewsCount)} pembaca</span>
                <span>{formatCompactId(series.likesCount)} suka</span>
                <span>{formatCompactId(series.subscribersCount)} langganan</span>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                {firstEpisode && (
                  <button
                    type="button"
                    onClick={() => onReadEpisode(firstEpisode.id)}
                    className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Baca Episode {firstEpisode.episodeNumber}</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isSubscribing}
                  onClick={onToggleSubscribe}
                  aria-pressed={isSubscribed}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-lg border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                    isSubscribed
                      ? 'bg-neutral-950 text-white border-neutral-950 hover:bg-neutral-800'
                      : 'bg-white text-neutral-900 border-neutral-300 hover:bg-neutral-100'
                  }`}
                >
                  {isSubscribed ? (
                    <>
                      <BellRing className="w-4 h-4 text-[#00DC64]" />
                      <span>Berlangganan</span>
                    </>
                  ) : (
                    <>
                      <Bell className="w-4 h-4" />
                      <span>Langganan</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Episode List */}
      <section className="max-w-[1040px] mx-auto px-4 sm:px-6 py-10">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-neutral-200">
          <div>
            <h2 className="font-display text-xl font-bold text-neutral-950">
              Daftar Episode
            </h2>
            <p className="text-sm text-neutral-600 tabular-nums mt-0.5">
              {series.episodes.length} episode tersedia
            </p>
          </div>
          {SHOW_UPLOAD_EPISODE && (
            <button
              type="button"
              onClick={() => onUploadForSeries(series.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-[#007a36] bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Episode</span>
            </button>
          )}
        </div>

        {series.episodes.length === 0 ? (
          <div className="py-14 text-center text-neutral-600">
            <p className="font-medium text-neutral-900">Belum ada episode di komik ini.</p>
            {SHOW_UPLOAD_EPISODE && (
              <p className="text-sm mt-1">Klik Tambah Episode untuk mengunggah halaman pertama.</p>
            )}
          </div>
        ) : (
          <ul className="divide-y divide-neutral-200/80">
            {series.episodes.map((ep) => {
              const isRead = readEpisodeIds.has(ep.id);
              const dateLabel = new Date(ep.publishedAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
              return (
                <li key={ep.id}>
                  <button
                    type="button"
                    onClick={() => onReadEpisode(ep.id)}
                    className="w-full py-4 flex items-center gap-4 text-left hover:bg-neutral-50 transition-colors px-2 -mx-2 rounded-lg cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009944]"
                  >
                    <div className="w-20 h-16 sm:w-24 sm:h-[72px] rounded-md overflow-hidden bg-neutral-100 border border-neutral-200 shrink-0">
                      <ComicCover
                        src={ep.thumbnailUrl || ep.panels[0]?.imageUrl || series.coverUrl}
                        alt={`Thumbnail Episode ${ep.episodeNumber} ${ep.title}`}
                        title={`Ep. ${ep.episodeNumber}`}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs text-neutral-500 tabular-nums">
                        <span className="font-mono font-semibold text-neutral-700">
                          Ep. {String(ep.episodeNumber).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{dateLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ep.panels.length} panel</span>
                        {isRead && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#007a36] font-semibold">Sudah dibaca</span>
                          </>
                        )}
                      </div>
                      <h3 className="font-display text-base font-bold text-neutral-950 group-hover:text-[#007a36] transition-colors mt-1 truncate">
                        {ep.title}
                      </h3>
                    </div>

                    <div className="hidden sm:flex items-center gap-4 text-xs text-neutral-500 tabular-nums shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <Heart className="w-3.5 h-3.5" aria-hidden="true" />
                        {formatCompactId(ep.likesCount)}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        {ep.commentsCount}
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
