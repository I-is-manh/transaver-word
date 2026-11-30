import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { settingsApi, themesApi } from '@/api/endpoints';
import { ApiError } from '@/api/client';
import type { Settings, SettingsResponse } from '@/api/types';
import { useAuth } from '@/auth/authContext';
import { effectSet, effects, useThemeEffects } from '@/lib/effects';
import { useAppearance } from './appearanceContext';
import { qk } from '@/lib/queryKeys';
import {
  DEFAULT_THEME,
  applyTheme,
  bundledSeasons,
  effectSetOf,
  localToday,
  markGreetingSeenLocal,
  msUntilMidnight,
  readSeenGreetings,
  readStoredMotion,
  resolveActiveTheme,
} from '@/lib/themes';
import { ThemeContext } from './themeContext';
import { useToast } from './toastContext';

/**
 * Theme đang hiển thị (contract mục 6.5).
 * - Đã đăng nhập: active_theme do server tính (theo users.timezone); qua nửa đêm thì tải lại.
 * - Chưa đăng nhập / đang impersonate: teal + theme dịp tính từ GET /seasons theo ngày trên máy.
 * Áp dụng bằng data-tv-theme / data-tv-motion trên <html> (index.html làm trước khi React render).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const { status, impersonating } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const canSync = status === 'authenticated' && !impersonating;

  const [today, setToday] = useState(localToday);
  const [localMotion, setLocalMotion] = useState(readStoredMotion);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [seenLocal, setSeenLocal] = useState(readSeenGreetings);

  const settings = useQuery({
    queryKey: qk.settings,
    queryFn: settingsApi.get,
    enabled: canSync,
    staleTime: 60_000,
  });
  const seasons = useQuery({
    queryKey: qk.seasons,
    queryFn: () => themesApi.seasons().then((r) => r.events),
    staleTime: 6 * 3600_000,
    retry: 1,
  });
  const events = useMemo(
    () => (seasons.data?.length ? seasons.data : bundledSeasons(today)),
    [seasons.data, today],
  );

  // Qua nửa đêm: tính lại ngày, server tính lại active_theme
  useEffect(() => {
    const t = window.setTimeout(() => {
      setToday(localToday());
      if (canSync) void qc.invalidateQueries({ queryKey: qk.settings });
    }, msUntilMidnight());
    return () => window.clearTimeout(t);
  }, [today, canSync, qc]);
  // Mở lại tab sau khi máy ngủ qua đêm: setTimeout có thể trễ
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && localToday() !== today) {
        setToday(localToday());
        if (canSync) void qc.invalidateQueries({ queryKey: qk.settings });
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [today, canSync, qc]);

  const server = canSync ? settings.data : undefined;
  const chosen = server?.settings.theme ?? DEFAULT_THEME;
  const motion = server ? server.settings.motion : localMotion;
  const seasonal = server ? server.settings.seasonal_theme : true;
  const active = useMemo(
    () =>
      server
        ? server.active_theme
        : resolveActiveTheme({
            chosen: DEFAULT_THEME,
            seasonalEnabled: true,
            date: today,
            events,
            seenKeys: seenLocal,
          }),
    [server, today, events, seenLocal],
  );
  // Đã đăng nhập mà settings chưa về: giữ nguyên giá trị index.html đã áp dụng
  const ready = !canSync || !!server;
  const shown = previewing ?? active.theme;

  useEffect(() => {
    if (!ready) return;
    applyTheme(shown, motion, previewing === null);
  }, [ready, shown, motion, previewing]);

  // Hiệu ứng theo bộ của theme đang hiển thị (nền động chỉ trang chủ bật, xem useAmbientBackground)
  const { mode } = useAppearance();
  const setName = effectSetOf(shown);
  useThemeEffects({ set: setName, motion, theme: shown, mode });

  // ---------------------------------------------------------------- lưu lựa chọn

  /** Đổi cài đặt theme ngay trên cache (tính lại active_theme), rồi PATCH; lỗi thì trả lại. */
  const patch = useCallback(
    (body: Partial<Pick<Settings, 'theme' | 'motion' | 'seasonal_theme'>>) => {
      const prev = qc.getQueryData<SettingsResponse>(qk.settings);
      if (!prev) return;
      const next = { ...prev.settings, ...body };
      const seen = new Set(
        prev.active_theme.event?.greeting_seen ? [prev.active_theme.event.key] : [],
      );
      qc.setQueryData<SettingsResponse>(qk.settings, {
        settings: next,
        active_theme: resolveActiveTheme({
          chosen: next.theme,
          seasonalEnabled: next.seasonal_theme,
          date: today,
          events,
          seenKeys: seen,
        }),
      });
      settingsApi
        .update(body)
        .then((res) => qc.setQueryData(qk.settings, res))
        .catch((e: unknown) => {
          qc.setQueryData(qk.settings, prev);
          toast.show({
            tone: 'error',
            message:
              e instanceof ApiError
                ? (e.field('theme') ?? e.message)
                : 'Chưa lưu được giao diện. Thử lại sau nhé.',
          });
        });
    },
    [qc, today, events, toast],
  );

  const setChosen = useCallback((id: string) => patch({ theme: id }), [patch]);
  const setSeasonal = useCallback((on: boolean) => patch({ seasonal_theme: on }), [patch]);
  const setMotion = useCallback(
    (on: boolean) => {
      if (canSync) patch({ motion: on });
      else setLocalMotion(on);
    },
    [canSync, patch],
  );

  // ---------------------------------------------------------------- lời chào dịp (1 lần mỗi dịp)

  const greeted = useRef(new Set<string>());
  const event = ready && active.reason === 'season' ? active.event : null;
  useEffect(() => {
    if (!event || event.greeting_seen || greeted.current.has(event.key)) return;
    const done = greeted.current;
    done.add(event.key);
    let fired = false;
    const t = window.setTimeout(() => {
      fired = true;
      const fx = effects();
      // Biểu tượng của bộ hiệu ứng theme dịp (đang hiển thị)
      fx?.setSet(effectSetOf(event.theme));
      fx?.announce({ title: event.name, sub: event.greeting });
      if (canSync) {
        themesApi
          .greetingSeen(event.key)
          .then(() =>
            qc.setQueryData<SettingsResponse>(qk.settings, (old) =>
              old?.active_theme.event?.key === event.key
                ? {
                    ...old,
                    active_theme: {
                      ...old.active_theme,
                      event: { ...old.active_theme.event, greeting_seen: true },
                    },
                  }
                : old,
            ),
          )
          .catch(() => undefined);
      } else {
        markGreetingSeenLocal(event.key);
        setSeenLocal(readSeenGreetings());
      }
    }, 700);
    return () => {
      window.clearTimeout(t);
      // bị hủy trước khi kịp hiện (render lại): lần sau thử lại
      if (!fired) done.delete(event.key);
    };
  }, [event, canSync, qc]);

  const value = useMemo(
    () => ({
      active,
      chosen,
      motion,
      seasonal,
      canSync,
      today,
      events,
      setChosen,
      setMotion,
      setSeasonal,
      preview: setPreviewing,
      previewing,
      effects: effectSet(setName),
    }),
    [
      active,
      chosen,
      motion,
      seasonal,
      canSync,
      today,
      events,
      setChosen,
      setMotion,
      setSeasonal,
      previewing,
      setName,
    ],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
