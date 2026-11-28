import { effects, prefersReducedMotion } from '@/lib/effects';

/** Hiệu ứng được phép chạy: không giảm chuyển động, công tắc Hiệu ứng đang bật */
export const motionAllowed = () =>
  !prefersReducedMotion() && document.documentElement.getAttribute('data-tv-motion') !== 'off';

export type Outcome = { correct: boolean; answer: string | null };

/** So khớp kiểu bài gõ: không phân biệt hoa thường, bỏ khoảng trắng hai đầu (mục 5.1). */
export function sameAnswer(a: string, b: string | null): boolean {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  return b !== null && norm(a) === norm(b);
}

export function playFeedback(el: Element | null, correct: boolean) {
  if (!el) return;
  const fx = effects();
  if (correct) fx?.correct(el);
  else fx?.wrong(el);
}
