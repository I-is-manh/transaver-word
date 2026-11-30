/**
 * Hiệu ứng theme dùng chung cho cả app (theme-system.md mục 4–5, 10.3).
 * Một engine duy nhất, khởi tạo bởi useThemeEffects() ở ThemeProvider (gốc cây React);
 * các trang gọi effects()?.correct(el)… như trước.
 */
import { useEffect } from 'react';
import { createEffects, type EffectsApi } from './fx/engine';
import { SETS, isSetName, type EffectSet } from './fx/data';

let instance: EffectsApi | null = null;
const ensure = () => {
  instance ??= createEffects();
  // Chỉ bản dev: để script kiểm tra gọi thử từng hiệu ứng (không có trong bản build)
  if (import.meta.env.DEV) (window as unknown as { __tvFx?: EffectsApi }).__tvFx = instance;
  return instance;
};

/** Engine hiệu ứng (null khi chưa khởi tạo, ví dụ lúc render phía server/test). */
export function effects(): EffectsApi | null {
  return instance;
}

/** Bộ hiệu ứng theo tên (basic khi không rõ): dùng cho data-tv-flip / data-tv-progress. */
export function effectSet(name: string): EffectSet {
  return isSetName(name) ? SETS[name] : SETS.basic;
}

/**
 * Khởi tạo engine một lần và giữ đồng bộ với theme đang hiển thị:
 * đổi bộ hiệu ứng khi đổi theme, đọc lại màu khi đổi theme hoặc sáng/tối, bật/tắt chuyển động.
 */
export function useThemeEffects(opts: {
  set: string;
  motion: boolean;
  theme: string;
  mode: string;
}) {
  const { set, motion, theme, mode } = opts;
  // Engine sống suốt vòng đời trang (StrictMode gọi effect hai lần); không destroy ở cleanup.
  useEffect(() => {
    const fx = ensure();
    fx.setMotion(motion);
    fx.setSet(set);
    // đọc lại biến màu sau khi data-tv-theme / data-tv-mode trên <html> đã đổi
    const id = requestAnimationFrame(() => instance?.refresh());
    return () => cancelAnimationFrame(id);
  }, [set, motion, theme, mode]);
}

/** Bật nền động + nền tĩnh của theme trong lúc trang đang mở (chỉ dùng ở trang chủ, mục 4.2). */
export function useAmbientBackground() {
  useEffect(() => {
    // effect của trang con chạy trước ThemeProvider: tạo engine nếu chưa có
    ensure().setAmbient(true);
    return () => instance?.setAmbient(false);
  }, []);
}

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
