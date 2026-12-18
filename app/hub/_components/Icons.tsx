// Small inline icons for the Hub pages. All decorative (aria-hidden).

const base = { fill: "none", strokeWidth: 2, "aria-hidden": true } as const;

export const PinIcon = ({ size = 20, color = "#6b7895" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...base}>
    <path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12z" />
    <circle cx="12" cy="10" r="2.5" />
  </svg>
);
export const SearchIcon = ({ size = 20, color = "#6b7895" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...base}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);
export const PhoneIcon = ({ size = 22, color = "#f0a37a" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...base}>
    <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
  </svg>
);
export const StarIcon = ({ size = 22, color = "#f0a37a" }: { size?: number; color?: string }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...base}>
    <path d="m12 2 3 6.5 7 .8-5.2 4.8 1.4 6.9L12 17.6 5.8 21l1.4-6.9L2 9.3l7-.8z" />
  </svg>
);
export const CheckIcon = ({ size = 20, color = "#b8572a", width = 2.4 }: { size?: number; color?: string; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" stroke={color} {...base} strokeWidth={width}>
    <path d="m5 12 5 5L20 7" />
  </svg>
);
export const BoltIcon = ({ size = 22 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" stroke="#fff" {...base} strokeWidth={2.2}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </svg>
);

/** The Revalor Hub logo mark. */
export const LogoMark = () => (
  <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
    <rect width="34" height="34" rx="9" fill="#b8572a" />
    <path d="M10 24V10h7.5a4.5 4.5 0 0 1 0 9H10m7 0 6 5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
