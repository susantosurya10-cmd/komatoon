import { useState } from 'react';
import { BookOpen } from 'lucide-react';

interface ComicCoverProps {
  src: string;
  alt: string;
  title?: string;
  className?: string;
  loading?: 'lazy' | 'eager';
}

export function ComicCover({
  src,
  alt,
  title,
  className = '',
  loading = 'lazy',
}: ComicCoverProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-emerald-50 via-neutral-100 to-amber-50 text-neutral-600 p-4 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <BookOpen className="w-7 h-7 text-[#009944] mb-2" strokeWidth={1.75} />
        {title && (
          <span className="text-xs font-semibold text-neutral-800 line-clamp-2">{title}</span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
