import type { ReactNode } from 'react'

/**
 * Transcodify mark: two opposite transform arrows inside a deep forest tile.
 * The inline geometry is the same mark used for the application icon and site.
 */
export function BrandMark({ size = 36 }: { size?: number }): ReactNode {
  return (
    <svg
      className="brand-mark"
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Transcodify"
    >
      <defs>
        <linearGradient id="brandTile" x1="8" y1="4" x2="42" y2="46" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#183c32" />
          <stop offset="1" stopColor="#0b1b16" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill="url(#brandTile)" />
      <rect
        x="4.75"
        y="4.75"
        width="38.5"
        height="38.5"
        rx="9.5"
        fill="none"
        stroke="#f2f8f4"
        strokeOpacity="0.14"
        strokeWidth="1.5"
      />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="4.4">
        <path d="M12.5 17.5h19" stroke="#f2f8f4" />
        <path d="M26.5 12.5l5.5 5-5.5 5" stroke="#f2f8f4" />
        <path d="M35.5 30.5h-19" stroke="#c8f25a" />
        <path d="M21.5 25.5l-5.5 5 5.5 5" stroke="#c8f25a" />
      </g>
    </svg>
  )
}
