/**
 * Theme (contract mục 6.5, theme-system.md). Dữ liệu theme và lịch dịp lấy thẳng từ
 * brand/themes/themes.json (một nguồn duy nhất); màu nằm trong themes.css theo data-tv-theme.
 * Logic theme dịp chép đúng brand/themes/seasonal.js (backend cài cùng logic).
 */
import themesJson from '@brand/themes/themes.json';
import type { ActiveTheme, SeasonEvent, ThemeTier } from '@/api/types';

export interface ThemeMeta {
  id: string;
  name: string;
  tier: ThemeTier;
  study: string;
  concept: string;
  /** Bộ hiệu ứng (effect_sets) */
  effects: string;
}

interface RawSeason {
  theme: string;
  name: string;
  rule: 'fixed' | 'lunar';
  start?: string;
  end?: string;
  days_before?: number;
  days_after?: number;
  anchor_dates?: Record<string, string>;
  greeting: string;
}

export const THEMES: ThemeMeta[] = (themesJson.themes as unknown as ThemeMeta[]).map((t) => ({
  id: t.id,
  name: t.name,
  tier: t.tier,
  study: t.study,
  concept: t.concept,
  effects: t.effects,
}));

const BY_ID = new Map(THEMES.map((t) => [t.id, t]));
export const DEFAULT_THEME = 'teal';

export const themeMeta = (id: string): ThemeMeta | undefined => BY_ID.get(id);
export const isThemeId = (v: unknown): v is string => typeof v === 'string' && BY_ID.has(v);
/** Bộ hiệu ứng của theme (basic khi không rõ) */
export const effectSetOf = (id: string) => BY_ID.get(id)?.effects ?? 'basic';

// ---------------------------------------------------------------- lưu local + áp dụng

export const THEME_KEY = 'tv.theme';
export const MOTION_KEY = 'tv.motion';
/** Web phát sự kiện này khi đổi theme/motion để extension (web-bridge.js) cập nhật ngay */
export const THEME_EVENT = 'tv:theme-changed';

export function readStoredTheme(): string {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return isThemeId(v) ? v : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function readStoredMotion(): boolean {
  try {
    return localStorage.getItem(MOTION_KEY) !== 'off';
  } catch {
    return true;
  }
}

/**
 * Đặt data-tv-theme / data-tv-motion trên <html>, ghi localStorage, báo extension.
 * persist = false (xem trước theme): chỉ đổi màu trên trang này, không lưu, không báo extension.
 */
export function applyTheme(theme: string, motion: boolean, persist = true): void {
  const root = document.documentElement;
  const t = isThemeId(theme) ? theme : DEFAULT_THEME;
  const changed =
    root.getAttribute('data-tv-theme') !== t ||
    (root.getAttribute('data-tv-motion') === 'off') === motion;
  root.setAttribute('data-tv-theme', t);
  if (motion) root.removeAttribute('data-tv-motion');
  else root.setAttribute('data-tv-motion', 'off');
  if (!persist) return;
  try {
    localStorage.setItem(THEME_KEY, t);
    localStorage.setItem(MOTION_KEY, motion ? 'on' : 'off');
  } catch {
    // bỏ qua
  }
  if (changed) window.dispatchEvent(new Event(THEME_EVENT));
}

// ---------------------------------------------------------------- theme dịp

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d));
};
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

/** Ngày hôm nay YYYY-MM-DD theo giờ của máy */
export function localToday(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Số mili-giây tới nửa đêm kế tiếp theo giờ máy (+1s để chắc đã sang ngày) */
export function msUntilMidnight(now = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return next.getTime() - now.getTime();
}

function windowFor(e: RawSeason, year: number): { start: Date; end: Date } | null {
  if (e.rule === 'fixed' && e.start && e.end)
    return { start: parse(`${year}-${e.start}`), end: parse(`${year}-${e.end}`) };
  const anchor = e.anchor_dates?.[String(year)];
  if (!anchor) return null;
  const a = parse(anchor);
  return { start: addDays(a, -(e.days_before ?? 0)), end: addDays(a, e.days_after ?? 0) };
}

/**
 * Lịch dịp đóng gói sẵn (themes.json) cho năm trước, năm nay, năm sau: dùng khi chưa tải được
 * GET /seasons (offline). Khóa theo dạng server: "<theme>-<năm của ngày chính>".
 */
export function bundledSeasons(date = localToday()): SeasonEvent[] {
  const y = Number(date.slice(0, 4));
  const raw = (themesJson.seasons as unknown as { events: RawSeason[] }).events;
  const out: SeasonEvent[] = [];
  for (const e of raw)
    for (const year of [y - 1, y, y + 1]) {
      const w = windowFor(e, year);
      if (!w) continue;
      out.push({
        // contract v0.19: năm của ngày chính (mùng 1 / rằm với dịp âm lịch, starts_on với dương lịch)
        key: `${e.theme}-${year}`,
        theme: e.theme,
        name: e.name,
        starts_on: iso(w.start),
        ends_on: iso(w.end),
        greeting: e.greeting,
      });
    }
  return out.sort((a, b) => a.starts_on.localeCompare(b.starts_on));
}

/** Dịp đang diễn ra vào ngày `date` (gồm cả hai đầu) */
export function activeSeason(date: string, events: SeasonEvent[]): SeasonEvent | null {
  // Hai dịp chồng ngày: dịp bắt đầu muộn hơn thắng (contract v0.19)
  let hit: SeasonEvent | null = null;
  for (const e of events)
    if (e.starts_on <= date && date <= e.ends_on && (!hit || e.starts_on > hit.starts_on)) hit = e;
  return hit;
}

/** Dịp sắp tới gần nhất sau ngày `date` */
export function nextSeason(date: string, events: SeasonEvent[]): SeasonEvent | null {
  let best: SeasonEvent | null = null;
  for (const e of events)
    if (e.starts_on > date && (!best || e.starts_on < best.starts_on)) best = e;
  return best;
}

/** Như seasonal.js resolveActiveTheme, trả về dạng ActiveTheme của contract. */
export function resolveActiveTheme(opts: {
  chosen: string;
  seasonalEnabled: boolean;
  date: string;
  events: SeasonEvent[];
  seenKeys?: ReadonlySet<string>;
}): ActiveTheme {
  if (opts.seasonalEnabled) {
    const e = activeSeason(opts.date, opts.events);
    if (e)
      return {
        theme: e.theme,
        reason: 'season',
        event: { ...e, greeting_seen: opts.seenKeys?.has(e.key) ?? false },
      };
  }
  return {
    theme: isThemeId(opts.chosen) ? opts.chosen : DEFAULT_THEME,
    reason: 'chosen',
    event: null,
  };
}

/** "21/11" từ "2026-11-21" */
export const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

// ---------------------------------------------------------------- lời chào khi chưa đăng nhập

const SEEN_KEY = 'tv.greetings.seen';

export function readSeenGreetings(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function markGreetingSeenLocal(key: string): void {
  try {
    const s = readSeenGreetings();
    s.add(key);
    localStorage.setItem(SEEN_KEY, JSON.stringify([...s].slice(-20)));
  } catch {
    // bỏ qua
  }
}
