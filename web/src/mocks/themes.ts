/** Mock theme, điểm học, theme dịp (contract mục 6.5). */
import type { ActiveTheme, SeasonEvent, Settings, ThemeItem } from '@/api/types';
import { DEFAULT_THEME, THEMES, bundledSeasons, resolveActiveTheme } from '@/lib/themes';
import { localDate, userTz, type MockState } from './db';

/** Giá theo backend/config/themes.php (contract 6.5) */
const PRICES: Record<string, number> = {
  grid: 30,
  ocean: 40,
  autumn: 50,
  sakura: 50,
  firefly: 60,
  starry: 70,
  map: 80,
};

export const tierOf = (id: string) => THEMES.find((t) => t.id === id)?.tier;

export function pointsOf(state: MockState, userId: number): number {
  return (state.points ??= {})[userId] ?? 0;
}

export function addPoints(state: MockState, userId: number, n: number): void {
  (state.points ??= {})[userId] = pointsOf(state, userId) + n;
}

export function unlocksOf(state: MockState, userId: number): string[] {
  return ((state.unlocks ??= {})[userId] ??= []);
}

/** Superadmin dùng thử mọi theme (contract v0.21) */
export const isSuperadmin = (state: MockState, userId: number) =>
  state.users.find((u) => u.id === userId)?.role === 'superadmin';

export function isUnlocked(state: MockState, userId: number, id: string): boolean {
  const tier = tierOf(id);
  if (!tier) return false;
  if (tier === 'free' || isSuperadmin(state, userId)) return true;
  return tier === 'premium' && unlocksOf(state, userId).includes(id);
}

/** Lịch dịp của năm nay và năm sau (như GET /seasons) */
export function seasonEvents(today: string): SeasonEvent[] {
  const y = Number(today.slice(0, 4));
  return bundledSeasons(today).filter((e) => {
    const sy = Number(e.starts_on.slice(0, 4));
    return sy === y || sy === y + 1 || e.ends_on >= today;
  });
}

export function themeItems(state: MockState, userId: number): ThemeItem[] {
  const today = localDate(userTz(state, userId));
  const events = seasonEvents(today);
  const order = { free: 0, premium: 1, seasonal: 2 } as const;
  return THEMES.map((t) => {
    // v0.20: dịp đang diễn ra hoặc gần nhất sắp tới (ends_on ≥ hôm nay)
    const ev =
      t.tier === 'seasonal'
        ? (events
            .filter((e) => e.theme === t.id && e.ends_on >= today)
            .sort((x, y) => x.starts_on.localeCompare(y.starts_on))[0] ?? null)
        : null;
    return {
      id: t.id,
      name: t.name,
      tier: t.tier,
      price_points: t.tier === 'premium' ? (PRICES[t.id] ?? 50) : 0,
      unlocked: isUnlocked(state, userId, t.id),
      season: ev ? { name: ev.name, next_starts_on: ev.starts_on } : null,
    };
  }).sort((a, b) => order[a.tier] - order[b.tier] || a.price_points - b.price_points);
}

/** Bổ sung trường theme cho settings mock cũ */
export function withThemeDefaults(s: Settings): Settings {
  return {
    ...s,
    appearance: s.appearance ?? 'system',
    theme: s.theme ?? DEFAULT_THEME,
    motion: s.motion ?? true,
    seasonal_theme: s.seasonal_theme ?? true,
    auto_pronounce: s.auto_pronounce ?? 'off',
  };
}

export function activeThemeOf(state: MockState, userId: number): ActiveTheme {
  const s = withThemeDefaults(state.settings[userId]!);
  const today = localDate(userTz(state, userId));
  const chosen = isUnlocked(state, userId, s.theme) ? s.theme : DEFAULT_THEME;
  return resolveActiveTheme({
    chosen,
    seasonalEnabled: s.seasonal_theme,
    date: today,
    events: seasonEvents(today),
    seenKeys: new Set((state.seenGreetings ??= {})[userId] ?? []),
  });
}

export function settingsResponse(state: MockState, userId: number) {
  return {
    settings: { ...withThemeDefaults(state.settings[userId]!), timezone: userTz(state, userId) },
    active_theme: activeThemeOf(state, userId),
  };
}
