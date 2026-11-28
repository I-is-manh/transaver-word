// Dữ liệu SVG chép nguyên từ bản mẫu brand/themes/effects.js (không sửa tay hình vẽ).
const svg = (inner: string) =>
  `<svg viewBox="0 0 100 100" class="tv-overlay__icon" aria-hidden="true">${inner}</svg>`;
/** Biểu tượng lớp phủ (SVG, tô bằng biến màu của theme), chép từ brand/themes/effects.js */
export const ICONS: Record<string, string> = {
  flame:
    svg(`<path style="fill:var(--accent)" d="M50 6c4 16 22 26 22 50a22 22 0 0 1-44 0c0-12 6-20 12-26 0 8 4 13 9 15-3-13 0-27 1-39z"/>
    <path style="fill:var(--accent-tint)" d="M50 48c2 8 11 12 11 23a11 11 0 0 1-22 0c0-6 4-10 7-13 0 4 2 6 4 7-1-6 0-12 0-17z"/>`),
  nova: svg(`<circle cx="50" cy="50" r="30" style="fill:none;stroke:var(--brand);stroke-width:3;opacity:.6"/>
    <path style="fill:var(--accent)" d="M50 8l7 30 30-8-24 20 24 20-30-8-7 30-7-30-30 8 24-20-24-20 30 8z"/>
    <circle cx="50" cy="50" r="8" style="fill:var(--accent-tint)"/>`),
  'maple-glow':
    svg(`<path style="fill:var(--accent)" d="M50 8l7 16 10-6-2 15 15-4-7 13 12 6-15 8 3 8-17-3-3 13h-6l-3-13-17 3 3-8-15-8 12-6-7-13 15 4-2-15 10 6z"/>
    <path style="stroke:var(--brand);stroke-width:2.5;fill:none" d="M50 30v62"/>`),
  pearl:
    svg(`<defs><radialGradient id="tvPearl" cx="38%" cy="35%" r="70%"><stop offset="0" style="stop-color:var(--surface-1)"/><stop offset=".55" style="stop-color:var(--brand-tint)"/><stop offset="1" style="stop-color:var(--brand)"/></radialGradient></defs>
    <path style="fill:var(--brand);opacity:.35" d="M8 70c10-24 74-24 84 0-8 14-76 14-84 0z"/>
    <circle cx="50" cy="52" r="24" fill="url(#tvPearl)"/><circle cx="42" cy="44" r="5" style="fill:var(--surface-1);opacity:.85"/>`),
  'sakura-bloom':
    svg(`${[0, 72, 144, 216, 288].map((a) => `<path transform="rotate(${a} 50 50)" style="fill:var(--brand);opacity:.92" d="M50 50c-12-8-14-26-6-36 2 3 4 4 6 4s4-1 6-4c8 10 6 28-6 36z"/>`).join('')}
    <circle cx="50" cy="50" r="7" style="fill:var(--accent)"/>`),
  lantern: svg(`<rect x="44" y="8" width="12" height="8" rx="2" style="fill:var(--ink-muted)"/>
    <rect x="28" y="16" width="44" height="64" rx="18" style="fill:var(--accent)"/>
    <rect x="36" y="24" width="28" height="48" rx="12" style="fill:var(--accent-tint)"/>
    <rect x="40" y="80" width="20" height="8" rx="2" style="fill:var(--ink-muted)"/>`),
  'star-sticker':
    svg(`<g transform="rotate(-8 50 50)"><path style="fill:var(--accent);stroke:var(--surface-1);stroke-width:5;stroke-linejoin:round" d="M50 8l12 26 28 3-21 19 6 28-25-14-25 14 6-28-21-19 28-3z"/>
    <path style="fill:var(--accent-tint);opacity:.7" d="M50 22l6 13 14 2-10 9 3 14-13-7z"/></g>`),
  compass:
    svg(`<circle cx="50" cy="50" r="38" style="fill:var(--surface-1);stroke:var(--brand);stroke-width:5"/>
    <circle cx="50" cy="50" r="30" style="fill:none;stroke:var(--line-strong);stroke-width:1.5;stroke-dasharray:3 4"/>
    <path style="fill:var(--accent)" d="M50 16l8 34H42z"/><path style="fill:var(--ink-muted)" d="M50 84l-8-34h16z"/>
    <circle cx="50" cy="50" r="4" style="fill:var(--brand)"/>`),
  'jack-o-lantern': svg(`<path style="fill:#4E7D3A" d="M48 10h6l-2 14h-4z"/>
    <ellipse cx="32" cy="58" rx="20" ry="28" style="fill:#E07B1F"/><ellipse cx="68" cy="58" rx="20" ry="28" style="fill:#E07B1F"/>
    <ellipse cx="50" cy="58" rx="22" ry="30" style="fill:#F28C28"/>
    <path style="fill:var(--ink)" d="M36 48l8 8h-12zM64 48l4 8H56zM34 68c8 8 24 8 32 0l-4 8c-6 4-18 4-24 0z"/>`),
  bouquet: svg(`<path style="fill:var(--brand)" d="M36 60h28l-8 34H44z"/>
    <path style="stroke:#4E7D3A;stroke-width:3" d="M50 60V36M42 60l-8-20M58 60l8-20"/>
    <circle cx="50" cy="28" r="11" style="fill:#E8577A"/><circle cx="32" cy="36" r="9" style="fill:#F7C948"/><circle cx="68" cy="36" r="9" style="fill:#F4A3B5"/>
    <circle cx="50" cy="28" r="4" style="fill:var(--accent-tint)"/>`),
  gift: svg(`<rect x="18" y="40" width="64" height="48" rx="6" style="fill:var(--brand)"/>
    <rect x="14" y="30" width="72" height="14" rx="4" style="fill:var(--brand-strong)"/>
    <rect x="45" y="30" width="10" height="58" style="fill:#D7263D"/>
    <path style="fill:none;stroke:#D7263D;stroke-width:6;stroke-linecap:round" d="M50 30c-6-14-22-14-20-4 2 6 14 4 20 4zM50 30c6-14 22-14 20-4-2 6-14 4-20 4z"/>`),
  lixi: svg(`<rect x="24" y="10" width="52" height="80" rx="6" style="fill:#D7263D"/>
    <path style="fill:#B51E33" d="M24 16l26 22 26-22v-2a4 4 0 0 0-4-4H28a4 4 0 0 0-4 4z"/>
    <circle cx="50" cy="56" r="14" style="fill:var(--accent)"/><circle cx="50" cy="56" r="8" style="fill:none;stroke:#D7263D;stroke-width:2.5"/>`),
  'full-moon':
    svg(`<defs><radialGradient id="tvMoon" cx="40%" cy="38%" r="65%"><stop offset="0" style="stop-color:var(--accent-tint)"/><stop offset="1" style="stop-color:var(--accent)"/></radialGradient></defs>
    <circle cx="50" cy="46" r="32" fill="url(#tvMoon)"/><circle cx="40" cy="38" r="5" style="fill:var(--accent);opacity:.35"/><circle cx="60" cy="54" r="7" style="fill:var(--accent);opacity:.3"/>
    <path style="fill:var(--surface-1);opacity:.9" d="M22 80c4-10 18-10 22-4 6-6 20-4 22 4z"/>`),
  check: svg(`<circle cx="50" cy="50" r="40" style="fill:var(--brand)"/>
    <path d="M32 51l12 12 24-26" style="fill:none;stroke:var(--on-brand);stroke-width:8;stroke-linecap:round;stroke-linejoin:round"/>`),
  stamp:
    svg(`<g transform="rotate(-12 50 50)"><circle cx="50" cy="50" r="40" style="fill:none;stroke:var(--brand);stroke-width:5"/>
    <circle cx="50" cy="50" r="32" style="fill:none;stroke:var(--brand);stroke-width:1.5"/>
    <text x="50" y="62" text-anchor="middle" style="fill:var(--brand);font:700 34px var(--tv-font-display, sans-serif)">10</text>
    <text x="50" y="34" text-anchor="middle" textLength="46" lengthAdjust="spacingAndGlyphs" style="fill:var(--brand);font:600 7px sans-serif">HOÀN THÀNH</text></g>`),
  treasure:
    svg(`<circle cx="30" cy="30" r="5" style="fill:var(--accent)"/><circle cx="72" cy="24" r="4" style="fill:var(--accent)"/><circle cx="56" cy="16" r="3" style="fill:var(--accent)"/>
    <rect x="16" y="52" width="68" height="36" rx="4" style="fill:#8A5A2B"/>
    <path style="fill:#A06A33" d="M16 52c0-14 10-20 34-20s34 6 34 20z"/>
    <rect x="16" y="50" width="68" height="6" style="fill:var(--accent)"/><rect x="44" y="50" width="12" height="16" rx="2" style="fill:var(--accent)"/>`),
};
