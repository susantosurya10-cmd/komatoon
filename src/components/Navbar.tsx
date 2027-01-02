import { Upload } from 'lucide-react';
import { SHOW_UPLOAD_EPISODE } from '../config/features.ts';

export type AppRoute = 'home' | 'schedule' | 'popular' | 'studio' | 'series' | 'reader';

interface NavbarProps {
  activeRoute: AppRoute;
  onNavigate: (route: 'home' | 'schedule' | 'popular' | 'studio') => void;
}

const NAV_LINKS: Array<{ key: 'home' | 'schedule' | 'popular' | 'studio'; label: string }> = [
  { key: 'home', label: 'Beranda' },
  { key: 'schedule', label: 'Jadwal' },
  { key: 'popular', label: 'Pilihan' },
  ...(SHOW_UPLOAD_EPISODE ? [{ key: 'studio' as const, label: 'Terbitan' }] : []),
];

export function Navbar({ activeRoute, onNavigate }: NavbarProps) {
  return (
    <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-sm border-b border-neutral-200/80">
      <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="font-display text-xl sm:text-[22px] font-extrabold tracking-tight text-neutral-950 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009944] rounded-md px-1"
          aria-label="KomaToon Beranda"
        >
          Koma<span className="text-[#009944]">Toon</span>
        </button>

        {/* Zone 2: Navigation links */}
        <nav
          aria-label="Navigasi utama"
          className={`${SHOW_UPLOAD_EPISODE ? 'hidden md:flex' : 'flex'} items-center gap-5 sm:gap-7 text-xs sm:text-sm font-medium text-neutral-600`}
        >
          {NAV_LINKS.map((link) => {
            const isActive =
              activeRoute === link.key || (activeRoute === 'series' && link.key === 'home');
            return (
              <button
                key={link.key}
                type="button"
                onClick={() => onNavigate(link.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#009944] rounded-sm ${
                  isActive
                    ? 'text-neutral-950 font-semibold after:absolute after:left-0 after:right-0 after:-bottom-[19px] after:h-[2px] after:bg-[#00DC64]'
                    : 'hover:text-neutral-950'
                }`}
              >
                {link.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary action button (hidden while SHOW_UPLOAD_EPISODE is false) */}
        {SHOW_UPLOAD_EPISODE && (
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('studio')}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#009944] hover:bg-[#007a36] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#009944]"
            >
              <Upload className="w-4 h-4 shrink-0" strokeWidth={2} />
              <span>Upload Episode</span>
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
