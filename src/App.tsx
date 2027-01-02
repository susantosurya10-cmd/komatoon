import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { ComicSeries, SeriesSummary } from './types/comic.ts';
import { Navbar, type AppRoute } from './components/Navbar.tsx';
import { HomeView } from './components/HomeView.tsx';
import { SeriesDetailView } from './components/SeriesDetailView.tsx';
import { WebtoonReaderView } from './components/WebtoonReaderView.tsx';
import { SHOW_UPLOAD_EPISODE } from './config/features.ts';

const UploadStudioView = lazy(() =>
  import('./components/UploadStudioView.tsx').then((mod) => ({
    default: mod.UploadStudioView,
  }))
);

function loadSetFromStorage(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveSetToStorage(key: string, value: Set<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(value)));
  } catch {
    // ignore quota errors
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [seriesList, setSeriesList] = useState<SeriesSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [activeSeries, setActiveSeries] = useState<ComicSeries | null>(null);
  const [activeEpisodeId, setActiveEpisodeId] = useState<string | null>(null);
  const [studioSeriesId, setStudioSeriesId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [subscribedIds, setSubscribedIds] = useState<Set<string>>(() =>
    loadSetFromStorage('komatoon_subscribed')
  );
  const [likedEpisodeIds, setLikedEpisodeIds] = useState<Set<string>>(() =>
    loadSetFromStorage('komatoon_liked_episodes')
  );
  const [readEpisodeIds, setReadEpisodeIds] = useState<Set<string>>(() =>
    loadSetFromStorage('komatoon_read_episodes')
  );
  const [isSubscribing, setIsSubscribing] = useState(false);

  const fetchSeriesList = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch('/api/series');
      if (!res.ok) throw new Error('Gagal memuat katalog komik');
      const data = await res.json();
      setSeriesList(Array.isArray(data.series) ? data.series : []);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Koneksi gagal.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    fetchSeriesList();
  }, [fetchSeriesList]);

  const loadSeriesDetail = useCallback(async (seriesId: string): Promise<ComicSeries | null> => {
    setDetailLoading(true);
    try {
      const res = await fetch(`/api/series/${seriesId}`);
      if (!res.ok) return null;
      const data = await res.json();
      const loaded = data.series as ComicSeries;
      setActiveSeries(loaded);
      return loaded;
    } catch {
      return null;
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const handleOpenSeries = async (seriesId: string) => {
    const loaded = await loadSeriesDetail(seriesId);
    if (loaded) {
      setRoute('series');
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  const handleReadFirstEpisode = async (seriesId: string) => {
    const loaded = await loadSeriesDetail(seriesId);
    if (!loaded) return;
    const first = loaded.episodes[0];
    if (first) {
      setActiveEpisodeId(first.id);
      setReadEpisodeIds((prev) => {
        const next = new Set(prev).add(first.id);
        saveSetToStorage('komatoon_read_episodes', next);
        return next;
      });
      setRoute('reader');
    } else {
      setRoute('series');
    }
  };

  const handleReadEpisode = (episodeId: string) => {
    setActiveEpisodeId(episodeId);
    setReadEpisodeIds((prev) => {
      const next = new Set(prev).add(episodeId);
      saveSetToStorage('komatoon_read_episodes', next);
      return next;
    });
    setRoute('reader');
  };

  const handleToggleSubscribe = async () => {
    if (!activeSeries) return;
    const currentlySub = subscribedIds.has(activeSeries.id);
    const action = currentlySub ? 'unsubscribe' : 'subscribe';
    setIsSubscribing(true);
    try {
      const res = await fetch(`/api/series/${activeSeries.id}/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setActiveSeries((prev) =>
        prev ? { ...prev, subscribersCount: data.subscribersCount } : null
      );
      setSeriesList((list) =>
        list.map((s) =>
          s.id === activeSeries.id ? { ...s, subscribersCount: data.subscribersCount } : s
        )
      );
      setSubscribedIds((prev) => {
        const next = new Set(prev);
        if (currentlySub) next.delete(activeSeries.id);
        else next.add(activeSeries.id);
        saveSetToStorage('komatoon_subscribed', next);
        return next;
      });
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleToggleLike = async (episodeId: string) => {
    const currentlyLiked = likedEpisodeIds.has(episodeId);
    const action = currentlyLiked ? 'unlike' : 'like';
    setLikedEpisodeIds((prev) => {
      const next = new Set(prev);
      if (currentlyLiked) next.delete(episodeId);
      else next.add(episodeId);
      saveSetToStorage('komatoon_liked_episodes', next);
      return next;
    });

    try {
      const res = await fetch(`/api/episodes/${episodeId}/like`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setActiveSeries((prev) =>
        prev
          ? {
              ...prev,
              episodes: prev.episodes.map((ep) =>
                ep.id === episodeId ? { ...ep, likesCount: data.likesCount } : ep
              ),
            }
          : null
      );
      fetchSeriesList();
    } catch {
      // keep local state on transient failure
    }
  };

  const handleNavigate = (target: 'home' | 'schedule' | 'popular' | 'studio') => {
    setRoute(target);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const activeEpisode =
    activeSeries?.episodes.find((e) => e.id === activeEpisodeId) ?? null;

  if (route === 'reader' && activeSeries && activeEpisode) {
    return (
      <WebtoonReaderView
        series={activeSeries}
        episode={activeEpisode}
        isLiked={likedEpisodeIds.has(activeEpisode.id)}
        onBackToSeries={() => {
          loadSeriesDetail(activeSeries.id);
          setRoute('series');
          window.scrollTo({ top: 0, behavior: 'auto' });
        }}
        onSelectEpisode={handleReadEpisode}
        onToggleLike={handleToggleLike}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-white text-neutral-900">
      <Navbar activeRoute={route} onNavigate={handleNavigate} />

      <main className="flex-1">
        {loadingList ? (
          <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-20 text-center text-sm text-neutral-500">
            Memuat katalog komik...
          </div>
        ) : loadError ? (
          <div className="max-w-[600px] mx-auto px-4 py-20 text-center">
            <p className="font-display text-lg font-bold text-neutral-900">Gagal memuat data</p>
            <p className="text-sm text-neutral-600 mt-1">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setLoadingList(true);
                fetchSeriesList();
              }}
              className="mt-4 px-5 py-2 text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : route === 'series' && activeSeries ? (
          detailLoading ? (
            <div className="max-w-[1040px] mx-auto px-4 py-20 text-center text-sm text-neutral-500">
              Memuat detail komik...
            </div>
          ) : (
            <SeriesDetailView
              series={activeSeries}
              isSubscribed={subscribedIds.has(activeSeries.id)}
              isSubscribing={isSubscribing}
              readEpisodeIds={readEpisodeIds}
              onBack={() => handleNavigate('home')}
              onToggleSubscribe={handleToggleSubscribe}
              onReadEpisode={handleReadEpisode}
              onUploadForSeries={(sid) => {
                setStudioSeriesId(sid);
                setRoute('studio');
                window.scrollTo({ top: 0, behavior: 'auto' });
              }}
            />
          )
        ) : route === 'studio' && SHOW_UPLOAD_EPISODE ? (
          <Suspense
            fallback={
              <div className="max-w-[1040px] mx-auto px-4 py-20 text-center text-sm text-neutral-500">
                Memuat Studio Kreator...
              </div>
            }
          >
            <UploadStudioView
              seriesList={seriesList}
              initialSeriesId={studioSeriesId}
              onEpisodePublished={async (sid, epId) => {
                await fetchSeriesList();
                const loaded = await loadSeriesDetail(sid);
                if (loaded) {
                  setActiveEpisodeId(epId);
                  setRoute('reader');
                }
              }}
              onSeriesCreated={(newSeries) => {
                setSeriesList((prev) => [newSeries, ...prev]);
              }}
              onOpenSeries={handleOpenSeries}
              onDataChanged={fetchSeriesList}
            />
          </Suspense>
        ) : (
          <HomeView
            series={seriesList}
            initialSection={route === 'schedule' || route === 'popular' ? route : 'home'}
            subscribedIds={subscribedIds}
            onOpenSeries={handleOpenSeries}
            onReadFirstEpisode={handleReadFirstEpisode}
            onOpenStudio={() => {
              setStudioSeriesId(null);
              handleNavigate('studio');
            }}
          />
        )}
      </main>

      <footer className="border-t border-neutral-200 bg-white">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-neutral-500">
          <p>
            <span className="font-display font-bold text-neutral-900">KomaToon</span>
            <span aria-hidden="true"> · </span>
            Platform Komik Webtoon Indonesia
          </p>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => handleNavigate('home')} className="hover:text-neutral-900 cursor-pointer">
              Beranda
            </button>
            <button type="button" onClick={() => handleNavigate('schedule')} className="hover:text-neutral-900 cursor-pointer">
              Jadwal
            </button>
            <button type="button" onClick={() => handleNavigate('popular')} className="hover:text-neutral-900 cursor-pointer">
              Populer
            </button>
            {SHOW_UPLOAD_EPISODE && (
              <button type="button" onClick={() => handleNavigate('studio')} className="hover:text-neutral-900 cursor-pointer">
                Studio Kreator
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
