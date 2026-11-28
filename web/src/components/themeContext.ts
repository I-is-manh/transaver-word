import { createContext, useContext } from 'react';
import type { ActiveTheme, SeasonEvent } from '@/api/types';
import type { EffectSet } from '@/lib/fx/data';

export interface ThemeContextValue {
  /** Theme đang áp dụng thực tế (theme dịp hoặc theme đã chọn) */
  active: ActiveTheme;
  /** Theme người dùng đã chọn (settings.theme); chưa đăng nhập luôn là teal */
  chosen: string;
  motion: boolean;
  /** "Tự đổi theme theo dịp" */
  seasonal: boolean;
  /** Đã đăng nhập (không impersonate): lựa chọn được lưu lên tài khoản */
  canSync: boolean;
  /** Ngày hôm nay YYYY-MM-DD (giờ máy), cập nhật lúc qua nửa đêm */
  today: string;
  /** Lịch dịp (GET /seasons, dự phòng lịch đóng gói) */
  events: SeasonEvent[];
  setChosen: (id: string) => void;
  setMotion: (on: boolean) => void;
  setSeasonal: (on: boolean) => void;
  /** Xem trước một theme (null = thôi xem trước) */
  preview: (id: string | null) => void;
  previewing: string | null;
  /** Bộ hiệu ứng của theme đang hiển thị (data-tv-flip, data-tv-progress…) */
  effects: EffectSet;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme phải dùng bên trong <ThemeProvider>.');
  return ctx;
}
