import { useMemo, useState } from 'react';
import { ArrowRight, Heart, Search, Star, X } from 'lucide-react';
import type { ScheduleDay, SeriesSummary } from '../types/comic.ts';
import {
  DAY_SHORT_LABELS,
  SCHEDULE_DAYS,
  filterSeries,
  formatCompactId,
  sortByPopularity,
} from '../utils/comicLogic.ts';
import { ComicCover } from './ComicCover.tsx';
import { SHOW_UPLOAD_EPISODE } from '../config/features.ts';

interface HomeViewProps {
  series: SeriesSummary[];
  initialSection?: 'home' | 'schedule' | 'popular';
  subscribedIds: Set<string>;
  onOpenSeries: (seriesId: string) => void;
  onReadFirstEpisode: (seriesId: string) => void;
  onOpenStudio: () => void;
}

export function HomeView({
  series,
  initialSection = 'home',
  subscribedIds,
  onOpenSeries,
  onReadFirstEpisode,
  onOpenStudio,
}: HomeViewProps) {
  const [selectedDay, setSelectedDay] = useState<ScheduleDay | 'Semua'>('Semua');
  const [selectedGenre, setSelectedGenre] = useState<string>('Semua');
  const [searchQuery, setSearchQuery] = useState('');

  const featured = useMemo(
    () => series.find((s) => s.isFeatured) ?? series[0] ?? null,
    [series]
  );

  const genres = useMemo(() => {
    const unique = Array.from(new Set(series.map((s) => s.genre)));
    return ['Semua', ...unique];
  }, [series]);

  const filteredSeries = useMemo(
    () => filterSeries(series, { day: selectedDay, genre: selectedGenre, query: searchQuery }),
    [series, selectedDay, selectedGenre, searchQuery]
  );

  const popularRanked = useMemo(() => sortByPopularity(series), [series]);

  const resetFilters = () => {
    setSelectedDay('Semua');
    setSelectedGenre('Semua');
    setSearchQuery('');
  };

  const hasActiveFilter = selectedDay !== 'Semua' || selectedGenre !== 'Semua' || searchQuery.trim() !== '';

  return (
    <div className="bg-white">
      {/* Hero Spotlight Banner */}
      {featured && initialSection === 'home' && (
        <section
          aria-label="Komik Unggulan"
          className="relative overflow-hidden border-b border-neutral-200/80 bg-[#fff8f1]"
        >
          {/* Mobile: crisp full illustration on top, text cleanly below */}
          <div className="md:hidden">
            <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#fff4e8]">
              <img
                src={featured.bannerUrl || featured.coverUrl}
                alt={`Ilustrasi utama ${featured.title}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-right select-none"
              />
            </div>
            <div className="px-4 py-6">
              <p className="text-xs font-semibold tracking-wide text-[#007a36] mb-2">
                Unggulan Minggu Ini · {featured.genre} · Setiap {featured.scheduleDay}
              </p>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-neutral-950 leading-[1.1] [text-wrap:balance]">
                {featured.title}
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-neutral-700">
                {featured.synopsis}
              </p>
              <div className="mt-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-neutral-600 tabular-nums">
                <span>Karya {featured.creator}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-neutral-900">
                  <Star className="w-3.5 h-3.5 fill-[#00DC64] text-[#009944]" aria-hidden="true" />
                  {featured.rating.toFixed(1)}
                </span>
                <span aria-hidden="true">·</span>
                <span>{formatCompactId(featured.viewsCount)} pembaca</span>
              </div>
              <div className="mt-5 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onReadFirstEpisode(featured.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Baca Episode 1</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenSeries(featured.id)}
                  className="text-sm font-semibold text-neutral-800 hover:text-[#007a36] underline underline-offset-4 decoration-neutral-300 cursor-pointer whitespace-nowrap shrink-0 py-2"
                >
                  Daftar Episode
                </button>
              </div>
            </div>
          </div>

          {/* Desktop: seamless full-bleed panoramic spotlight */}
          <div className="hidden md:block relative min-h-[430px]">
            <div className="relative max-w-[1440px] mx-auto min-h-[430px] flex items-center">
              <img
                src={featured.bannerUrl || featured.coverUrl}
                alt={`Ilustrasi utama ${featured.title}`}
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover object-right select-none"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-[#fff8f1] via-[#fff8f1]/88 via-40% to-transparent"
                aria-hidden="true"
              />
              <div
                className="absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-[#fff8f1] to-transparent"
                aria-hidden="true"
              />
              <div
                className="absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-[#fff8f1] to-transparent"
                aria-hidden="true"
              />

              <div className="relative z-10 w-full max-w-[1200px] mx-auto px-6 py-16">
                <div className="max-w-lg">
                  <p className="text-xs font-semibold tracking-wide text-[#007a36] mb-3">
                    Unggulan Minggu Ini · {featured.genre} · Setiap {featured.scheduleDay}
                  </p>
                  <h1 className="font-display text-5xl font-extrabold tracking-tight text-neutral-950 leading-[1.08] [text-wrap:balance]">
                    {featured.title}
                  </h1>
                  <p className="mt-4 text-base leading-relaxed text-neutral-700 max-w-[50ch]">
                    {featured.synopsis}
                  </p>
                  <div className="mt-4 flex items-center gap-3 text-sm text-neutral-600 tabular-nums">
                    <span>Karya {featured.creator}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-neutral-900">
                      <Star className="w-3.5 h-3.5 fill-[#00DC64] text-[#009944]" aria-hidden="true" />
                      {featured.rating.toFixed(1)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatCompactId(featured.viewsCount)} pembaca</span>
                  </div>

                  <div className="mt-7 flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onReadFirstEpisode(featured.id)}
                      className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#009944]"
                    >
                      <span>Baca Episode 1</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={2} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSeries(featured.id)}
                      className="text-sm font-semibold text-neutral-800 hover:text-[#007a36] underline underline-offset-4 decoration-neutral-300 hover:decoration-[#009944] transition-colors cursor-pointer whitespace-nowrap shrink-0 py-2"
                    >
                      Daftar Episode
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Main Catalog: Schedule + Search + Grid */}
      {initialSection !== 'popular' && (
        <section
          id="jadwal-harian"
          aria-label="Jadwal dan Katalog Komik"
          className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-10 pb-12"
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-neutral-200">
            <div>
              <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-neutral-950">
                {initialSection === 'schedule' ? 'Jadwal Rilis Mingguan' : 'Terbitan Terbaru'}
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Pilih hari terbit atau cari judul komik favoritmu.
              </p>
            </div>

            <div className="relative w-full lg:w-72">
              <label htmlFor="catalog-search" className="sr-only">
                Cari judul atau kreator
              </label>
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="catalog-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari komik atau kreator..."
                className="w-full pl-9 pr-9 py-2 text-sm bg-neutral-50 border border-neutral-200 rounded-lg text-neutral-900 placeholder:text-neutral-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Interactive Day Tabs + Genre Select */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 py-5">
            <div
              role="tablist"
              aria-label="Filter hari rilis"
              className="flex flex-wrap sm:flex-nowrap items-center gap-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedDay === 'Semua'}
                onClick={() => setSelectedDay('Semua')}
                className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedDay === 'Semua'
                    ? 'bg-neutral-950 text-white'
                    : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                }`}
              >
                Semua
              </button>
              {SCHEDULE_DAYS.map((day) => {
                const active = selectedDay === day;
                return (
                  <button
                    key={day}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedDay(day)}
                    className={`px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#009944] text-white'
                        : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                    }`}
                  >
                    <span className="hidden sm:inline">{day}</span>
                    <span className="sm:hidden">{DAY_SHORT_LABELS[day]}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <label htmlFor="genre-filter" className="text-xs font-medium text-neutral-500">
                Genre
              </label>
              <select
                id="genre-filter"
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                className="py-1.5 pl-3 pr-8 text-xs sm:text-sm font-medium bg-white border border-neutral-200 rounded-md text-neutral-800 focus:outline-none focus:ring-2 focus:ring-[#009944]/40 focus:border-[#009944]"
              >
                {genres.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Series Grid */}
          {filteredSeries.length === 0 ? (
            <div className="py-16 text-center bg-neutral-50 border border-neutral-200 rounded-xl px-4">
              <p className="font-display text-lg font-bold text-neutral-900">
                Belum ada komik yang cocok
              </p>
              <p className="mt-1 text-sm text-neutral-600">
                Coba ganti hari rilis, kata kunci pencarian, atau terbitkan komik baru.
              </p>
              <div className="mt-5 flex items-center justify-center gap-3">
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 text-sm font-semibold text-neutral-800 bg-white border border-neutral-300 hover:bg-neutral-100 rounded-lg cursor-pointer"
                  >
                    Reset Filter
                  </button>
                )}
                {SHOW_UPLOAD_EPISODE && (
                  <button
                    type="button"
                    onClick={onOpenStudio}
                    className="px-4 py-2 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg cursor-pointer"
                  >
                    Upload Komik Baru
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-5 sm:gap-6">
              {filteredSeries.map((item) => {
                const isSub = subscribedIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onOpenSeries(item.id)}
                    className="group text-left flex flex-col cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009944] rounded-xl"
                  >
                    <div className="relative w-full aspect-[3/4] overflow-hidden rounded-xl bg-neutral-100 border border-neutral-200/80">
                      <ComicCover
                        src={item.coverUrl}
                        alt={`Sampul komik ${item.title}`}
                        title={item.title}
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/70 via-black/25 to-transparent pointer-events-none"
                        aria-hidden="true"
                      />
                      <div className="absolute bottom-2.5 inset-x-3 flex items-center justify-between text-[11px] font-medium text-white tabular-nums">
                        <span>{item.scheduleDay}</span>
                        <span className="inline-flex items-center gap-1">
                          <Heart className="w-3 h-3 fill-[#00DC64] text-[#00DC64]" aria-hidden="true" />
                          {formatCompactId(item.likesCount)}
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 flex flex-col gap-1">
                      <p className="text-[12px] text-neutral-500 truncate">
                        {item.genre}
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">Ep. {item.latestEpisodeNumber || 0}</span>
                        {isSub && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="text-[#007a36] font-semibold">Berlangganan</span>
                          </>
                        )}
                      </p>
                      <h3 className="font-display text-[15px] sm:text-base font-bold text-neutral-950 group-hover:text-[#007a36] transition-colors line-clamp-1">
                        {item.title}
                      </h3>
                      <p className="text-xs text-neutral-600 truncate">{item.creator}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Top Popular Ranking */}
      <section
        aria-label="Peringkat Populer"
        className={`bg-neutral-50 border-t border-neutral-200/80 ${
          initialSection === 'popular' ? 'min-h-[60vh]' : ''
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-12">
          <div className="flex items-end justify-between gap-4 pb-6 border-b border-neutral-200">
            <div>
              <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-neutral-950">
                Paling Populer
              </h2>
              <p className="mt-1 text-sm text-neutral-600">
                Berdasarkan total pembaca dan jumlah suka terbanyak.
              </p>
            </div>
            {SHOW_UPLOAD_EPISODE && (
              <button
                type="button"
                onClick={onOpenStudio}
                className="hidden sm:inline-flex text-sm font-semibold text-[#007a36] hover:text-[#005c28] cursor-pointer whitespace-nowrap"
              >
                Terbitkan komikmu
              </button>
            )}
          </div>

          <ol className="divide-y divide-neutral-200/80">
            {popularRanked.map((item, idx) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => onOpenSeries(item.id)}
                  className="w-full py-4 flex items-center gap-4 sm:gap-5 text-left hover:bg-white/80 transition-colors px-2 -mx-2 rounded-lg cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009944]"
                >
                  <span
                    className={`font-mono text-lg sm:text-xl font-semibold tabular-nums w-8 text-center shrink-0 ${
                      idx === 0 ? 'text-[#009944]' : 'text-neutral-400'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </span>

                  <div className="w-12 h-16 sm:w-14 sm:h-[74px] rounded-md overflow-hidden bg-neutral-200 shrink-0">
                    <ComicCover
                      src={item.coverUrl}
                      alt={`Thumbnail ${item.title}`}
                      title={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-neutral-500">
                      {item.genre} · Setiap {item.scheduleDay}
                    </p>
                    <h3 className="font-display text-base font-bold text-neutral-950 group-hover:text-[#007a36] transition-colors truncate mt-0.5">
                      {item.title}
                    </h3>
                    <p className="text-xs text-neutral-600 truncate mt-0.5">{item.creator}</p>
                  </div>

                  <div className="hidden sm:flex flex-col items-end text-right shrink-0 tabular-nums">
                    <span className="text-sm font-semibold text-neutral-900">
                      {formatCompactId(item.viewsCount)} pembaca
                    </span>
                    <span className="text-xs text-neutral-500 mt-0.5">
                      {item.episodeCount} episode · {item.rating.toFixed(1)}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
