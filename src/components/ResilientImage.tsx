import { useState } from 'react';
import { SunMedium } from 'lucide-react';

interface ResilientImageProps {
  src: string;
  alt: string;
  className?: string;
}

export function ResilientImage({ src, alt, className = '' }: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#0D2621] via-[#13382F] to-[#1D4E42] text-white/90 p-3 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <SunMedium className="w-7 h-7 text-[#F59E0B] mb-1.5" />
        <span className="text-[11px] font-medium leading-tight line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
