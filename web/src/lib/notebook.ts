/** Helper cho trang chủ v2 "Sổ tay của người đọc" (không phải component, để fast refresh đúng). */
import type { HeatmapDay, Word, Xp } from '@/api/types';
import type { StampDay } from '@/components/notebook';

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Cộng ngày cho chuỗi "YYYY-MM-DD" (tính theo UTC để không lệch múi giờ) */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 7 con dấu kết thúc ở hôm nay (ngày của người dùng). Hôm nay đã học thì lấy theo streak.today_done. */
export function lastSevenDays(today: string, days: HeatmapDay[], todayDone: boolean): StampDay[] {
  const byDate = new Map(days.map((d) => [d.date, d]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    const h = byDate.get(date);
    const isToday = i === 6;
    const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
    return {
      date,
      label: isToday ? 'Nay' : (WEEKDAY[wd] ?? ''),
      studied: isToday ? todayDone || (h?.reviews_count ?? 0) > 0 : (h?.reviews_count ?? 0) > 0,
      freeze: h?.freeze_used ?? false,
      today: isToday,
    };
  });
}

/** XP đã có trong chương hiện tại / XP cả chương (cấp n cần tổng 50·n·(n−1), contract 5.6) */
export function chapterSpan(xp: Xp): { inLevel: number; span: number } {
  const n = xp.level;
  const start = 50 * n * (n - 1);
  const next = 50 * (n + 1) * n;
  return { inLevel: Math.max(0, xp.total - start), span: next - start };
}

/** "Thứ Tư, 25 tháng 11" */
export function longDate(d = new Date()): string {
  const s = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Băm chuỗi ngày thành chỉ số ổn định trong ngày (FNV-1a) */
export function dayIndex(day: string, n: number): number {
  let h = 2166136261;
  for (let i = 0; i < day.length; i++) {
    h ^= day.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return n > 0 ? (h >>> 0) % n : 0;
}

/** Chọn "Từ của ngày": từ đang học có câu ngữ cảnh, cố định theo ngày */
export function pickWordOfDay(words: Word[], day: string): Word | null {
  const pool = words
    .filter((w) => w.status === 'learning' && w.latest_context?.sentence)
    .sort((a, b) => a.id - b.id);
  return pool[dayIndex(day, pool.length)] ?? null;
}

/** Câu gợi ý: thay đoạn từ trong câu bằng ___ (theo vị trí; thiếu thì tìm theo chữ) */
export function clozeSentence(word: Word): string | null {
  const c = word.latest_context;
  if (!c) return null;
  const s = c.sentence;
  let start = c.word_offset ?? -1;
  let len = c.word_length ?? 0;
  if (start < 0 || len <= 0 || start + len > s.length) {
    start = s.toLowerCase().indexOf(word.text.toLowerCase());
    len = word.text.length;
  }
  if (start < 0) return null;
  return `${s.slice(0, start)}___${s.slice(start + len)}`;
}

/** Nhãn trạng thái học của một từ */
export function wordStateOf(w: Word): { label: string; tone: 'new' | 'learn' | 'ok' } {
  if (w.status === 'known') return { label: 'Đã biết', tone: 'ok' };
  if (w.is_mastered) return { label: 'Thuộc', tone: 'ok' };
  if (w.fsrs_state === 0) return { label: 'Mới', tone: 'new' };
  return { label: 'Đang học', tone: 'learn' };
}
