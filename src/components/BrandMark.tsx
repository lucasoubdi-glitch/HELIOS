export function BrandMark({ light = true }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
      <svg
        width="26"
        height="26"
        viewBox="0 0 28 28"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="26"
          height="26"
          rx="7"
          fill="#14251C"
          stroke={light ? '#079B70' : '#263A30'}
          strokeWidth="1.5"
        />
        <path
          d="M7 18.5H21"
          stroke="#10B981"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M9.5 18.5C9.5 16.0147 11.5147 14 14 14C16.4853 14 18.5 16.0147 18.5 18.5"
          stroke="#FFFFFF"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M14 7.5V10.5M9 10.5L10.8 12.3M19 10.5L17.2 12.3"
          stroke="#10B981"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
      <span className="font-display font-bold tracking-tight text-base sm:text-lg whitespace-nowrap shrink-0 text-white">
        HELIOS VOLTA
      </span>
    </span>
  );
}
