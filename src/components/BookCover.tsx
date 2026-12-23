import { useEffect, useState } from 'react';
import { BookOpen, Moon } from 'lucide-react';
import { isSafeHttpUrl } from '../utils/validators.ts';

interface BookCoverProps {
  imageUrl?: string;
  fallbackImageUrl?: string;
  title: string;
  className?: string;
  compact?: boolean;
}

export function BookCover({
  imageUrl,
  fallbackImageUrl,
  title,
  className = '',
  compact = false,
}: BookCoverProps) {
  const [stage, setStage] = useState<'primary' | 'fallback' | 'empty'>('primary');

  useEffect(() => {
    if (imageUrl && isSafeHttpUrl(imageUrl)) {
      setStage('primary');
    } else if (fallbackImageUrl && isSafeHttpUrl(fallbackImageUrl)) {
      setStage('fallback');
    } else {
      setStage('empty');
    }
  }, [imageUrl, fallbackImageUrl]);

  const activeSrc =
    stage === 'primary'
      ? imageUrl
      : stage === 'fallback'
        ? fallbackImageUrl
        : undefined;

  const handleError = () => {
    if (stage === 'primary' && fallbackImageUrl && isSafeHttpUrl(fallbackImageUrl)) {
      setStage('fallback');
    } else {
      setStage('empty');
    }
  };

  if (!activeSrc || !isSafeHttpUrl(activeSrc)) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden rounded-lg border border-[#2b2440] bg-gradient-to-b from-[#1e1930] to-[#120e1d] px-3 text-center select-none ${className}`}
        aria-label={`Capa indisponível para ${title}`}
      >
        <div className="mb-2 flex items-center justify-center gap-1.5 text-[#d4af37]/70">
          <Moon className={compact ? 'h-4 w-4' : 'h-5 w-5'} strokeWidth={1.5} />
          <BookOpen className={compact ? 'h-4 w-4' : 'h-5 w-5'} strokeWidth={1.5} />
        </div>
        <span
          className={`font-serif text-[#f3effa]/85 line-clamp-2 leading-tight ${
            compact ? 'text-xs' : 'text-sm'
          }`}
        >
          {title}
        </span>
        {!compact && (
          <span className="mt-2 text-[11px] tracking-wide text-[#827699]">
            Capa indisponível
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-lg border border-[#2b2440] bg-[#120e1d] ${className}`}
    >
      <img
        src={activeSrc}
        alt={`Capa do livro ${title}`}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={handleError}
        className="h-full w-full object-cover transition-transform duration-300"
      />
    </div>
  );
}
