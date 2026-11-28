/**
 * Phát âm (contract mục 5.1 v0.22): ưu tiên audio_url của từ điển, không có thì speechSynthesis của
 * trình duyệt với giọng khớp source_lang (so theo tiền tố: "ja" khớp "ja-JP", "zh-cn" khớp "zh-CN").
 * Chỉ một âm thanh tại một thời điểm: phát mới hoặc đổi thẻ thì dừng âm cũ.
 */
import { useEffect, useState } from 'react';
import type { Word } from '@/api/types';
import { languageLabels } from './wordGroups';

type Speakable = Pick<Word, 'text' | 'audio_url' | 'source_lang'>;

let current: HTMLAudioElement | null = null;

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

// ---------------------------------------------------------------- giọng đọc của máy

let voices: SpeechSynthesisVoice[] = [];
let voicesLoaded = false;
const listeners = new Set<() => void>();

function loadVoices() {
  if (!canSpeak()) return;
  const list = window.speechSynthesis.getVoices();
  if (list.length) {
    voices = list;
    voicesLoaded = true;
  }
  listeners.forEach((l) => l());
}

if (canSpeak()) {
  loadVoices();
  window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
  // Một số trình duyệt không bắn voiceschanged khi máy không có giọng nào: coi như đã tải sau 1,5s
  window.setTimeout(() => {
    voicesLoaded = true;
    loadVoices();
  }, 1500);
}

const norm = (lang: string) => lang.toLowerCase().replace(/_/g, '-');

/** Giọng đọc khớp ngôn ngữ (ưu tiên khớp đúng, rồi khớp tiền tố; ưu tiên giọng cục bộ). */
export function voiceFor(lang: string): SpeechSynthesisVoice | null {
  const want = norm(lang);
  const match = (v: SpeechSynthesisVoice) => {
    const have = norm(v.lang);
    return have === want || have.startsWith(want + '-');
  };
  const list = voices.filter(match);
  return (
    list.find((v) => norm(v.lang) === want && v.localService) ??
    list.find((v) => v.localService) ??
    list[0] ??
    null
  );
}

/** Tên tiếng Việt của ngôn ngữ ("ja" → "Nhật"), dùng trong câu "Máy chưa có giọng đọc tiếng …". */
export function languageShortName(lang: string): string {
  const full = languageLabels([lang]).get(lang) ?? lang.toUpperCase();
  return full.replace(/^Tiếng\s+/i, '');
}

export interface SpeechSupport {
  /** Có thể phát âm (có audio_url hoặc máy có giọng đọc) */
  available: boolean;
  /** Đã biết chắc (danh sách giọng đã tải); trước đó coi như phát được */
  ready: boolean;
  /** Lý do không phát được, dùng làm tooltip */
  reason: string | null;
}

function supportOf(word: Pick<Word, 'audio_url' | 'source_lang'>, sentence = false): SpeechSupport {
  if (!sentence && word.audio_url) return { available: true, ready: true, reason: null };
  if (!canSpeak())
    return { available: false, ready: true, reason: 'Trình duyệt không hỗ trợ đọc thành tiếng' };
  if (!voicesLoaded) return { available: true, ready: false, reason: null };
  if (voiceFor(word.source_lang)) return { available: true, ready: true, reason: null };
  return {
    available: false,
    ready: true,
    reason: `Máy chưa có giọng đọc tiếng ${languageShortName(word.source_lang)}`,
  };
}

/** Từ này phát âm được ngay bây giờ không (dùng cho tự phát âm và phím P) */
export const canPronounce = (word: Pick<Word, 'audio_url' | 'source_lang'>) =>
  supportOf(word).available;

/** Theo dõi khả năng phát âm của một từ (cập nhật khi danh sách giọng đọc tải xong). */
export function useSpeechSupport(
  word: Pick<Word, 'audio_url' | 'source_lang'>,
  sentence = false,
): SpeechSupport {
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return supportOf(word, sentence);
}

// ---------------------------------------------------------------- phát

/** Dừng mọi âm thanh đang phát (đổi thẻ, phát âm khác) */
export function stopSpeaking(): void {
  current?.pause();
  current = null;
  if (canSpeak()) window.speechSynthesis.cancel();
}

/** Phát âm một từ: ưu tiên audio_url, không có (hoặc lỗi) thì dùng giọng đọc của máy. */
export function speakWord(word: Speakable): void {
  stopSpeaking();
  if (word.audio_url) {
    const audio = new Audio(word.audio_url);
    current = audio;
    audio.play().catch(() => {
      if (current === audio) speakText(word.text, word.source_lang);
    });
    return;
  }
  speakText(word.text, word.source_lang);
}

/** Đọc một đoạn chữ (từ hoặc câu ngữ cảnh) bằng giọng của máy */
export function speakText(text: string, lang: string): void {
  if (!canSpeak()) return;
  current?.pause();
  current = null;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  const v = voiceFor(lang);
  try {
    if (v) u.voice = v;
  } catch {
    // giọng không hợp lệ (đổi danh sách giữa chừng): để trình duyệt tự chọn theo u.lang
  }
  u.rate = 0.9;
  try {
    window.speechSynthesis.speak(u);
  } catch {
    // phát âm lỗi không được làm hỏng màn ôn tập (có nơi gọi trong useEffect)
  }
}
