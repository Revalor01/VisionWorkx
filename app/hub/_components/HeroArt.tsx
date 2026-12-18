// A small-town main street, drawn inline. Decorative: the figure carries a text label.
export default function HeroArt() {
  return (
    <svg viewBox="0 0 600 460" style={{ width: "100%", display: "block" }} role="img" aria-label="Illustration of a row of local storefronts on a main street">
      <defs>
        <linearGradient id="hub-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#16326e" />
          <stop offset="1" stopColor="#24478c" />
        </linearGradient>
      </defs>
      <circle cx="470" cy="110" r="64" fill="#f0a37a" opacity=".9" />
      <path d="M0 300 Q120 230 240 270 T480 250 T600 240 V460 H0z" fill="#1c3a78" />
      <rect x="20" y="170" width="170" height="250" fill="#e9e4da" />
      <rect x="20" y="170" width="18" height="250" fill="#d6cfc1" />
      <rect x="14" y="160" width="182" height="16" rx="3" fill="#f5f1e8" />
      <path d="M30 260h150l-8 34H38z" fill="#b8572a" />
      <path d="M30 260h150v8H30z" fill="#9b4521" />
      <rect x="48" y="300" width="64" height="80" rx="4" fill="#24478c" />
      <rect x="48" y="300" width="64" height="16" fill="#2f57a6" opacity=".6" />
      <rect x="124" y="306" width="44" height="114" rx="3" fill="#0b1f4b" />
      <circle cx="160" cy="366" r="3" fill="#f0a37a" />
      <rect x="50" y="196" width="40" height="44" rx="3" fill="#24478c" />
      <rect x="120" y="196" width="40" height="44" rx="3" fill="#24478c" />
      <rect x="200" y="120" width="190" height="300" fill="#ffffff" />
      <rect x="372" y="120" width="18" height="300" fill="#e3e7f0" />
      <rect x="194" y="110" width="202" height="16" rx="3" fill="#f5f1e8" />
      <rect x="222" y="148" width="146" height="30" rx="4" fill="#0b1f4b" />
      <rect x="236" y="159" width="80" height="8" rx="4" fill="#f0a37a" />
      <rect x="222" y="196" width="40" height="50" rx="3" fill="#24478c" />
      <rect x="276" y="196" width="40" height="50" rx="3" fill="#24478c" />
      <rect x="330" y="196" width="38" height="50" rx="3" fill="#24478c" />
      <path d="M210 268h172l-10 36H220z" fill="#1c3a78" />
      <path d="M210 268h172v8H210z" fill="#0b1f4b" />
      <rect x="222" y="314" width="92" height="76" rx="4" fill="#24478c" />
      <rect x="232" y="350" width="30" height="40" rx="2" fill="#f0a37a" opacity=".85" />
      <rect x="326" y="314" width="42" height="106" rx="3" fill="#b8572a" />
      <circle cx="358" cy="370" r="3" fill="#fff" />
      <rect x="400" y="200" width="180" height="220" fill="#d8dfec" />
      <rect x="400" y="200" width="16" height="220" fill="#c3cde3" />
      <path d="M394 200 L490 150 L586 200z" fill="#b8572a" />
      <path d="M394 200 L490 150 L490 200z" fill="#9b4521" />
      <rect x="426" y="222" width="42" height="40" rx="3" fill="#24478c" />
      <rect x="514" y="222" width="42" height="40" rx="3" fill="#24478c" />
      <path d="M412 282h158l-8 30H420z" fill="#f0a37a" />
      <rect x="424" y="320" width="74" height="70" rx="4" fill="#24478c" />
      <rect x="512" y="320" width="44" height="100" rx="3" fill="#0b1f4b" />
      <rect x="594" y="330" width="6" height="90" fill="#0b1f4b" />
      <rect x="0" y="420" width="600" height="40" fill="#0f2759" />
      <rect x="0" y="420" width="600" height="5" fill="#33529a" />
      <g transform="translate(250 372)">
        <ellipse cx="80" cy="74" rx="92" ry="6" fill="#071538" opacity=".6" />
        <path d="M0 22a8 8 0 0 1 8-8h104l30 24v28H0z" fill="#ffffff" />
        <path d="M112 14l30 24h-30z" fill="#9fb4dc" />
        <rect x="0" y="40" width="142" height="7" fill="#b8572a" />
        <rect x="14" y="20" width="44" height="13" rx="3" fill="#0b1f4b" />
        <circle cx="32" cy="66" r="11" fill="#0b1f4b" />
        <circle cx="32" cy="66" r="4" fill="#c3cde3" />
        <circle cx="114" cy="66" r="11" fill="#0b1f4b" />
        <circle cx="114" cy="66" r="4" fill="#c3cde3" />
      </g>
    </svg>
  );
}
