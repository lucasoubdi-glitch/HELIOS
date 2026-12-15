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
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#080F0C] via-[#101C16] to-[#14251C] text-white/90 p-3 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <SunMedium className="w-7 h-7 text-[#10B981] mb-1.5" />
        <span className="text-[11px] font-medium leading-tight line-clamp-2 text-[#B5C5BC]">{alt}</span>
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
