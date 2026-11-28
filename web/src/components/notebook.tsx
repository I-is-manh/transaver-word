/**
 * Thành phần nhận diện v2 "Sổ tay của người đọc" (docs/brand-v2-design.md mục 4).
 * Chỉ export component (fast refresh); helper đặt trong lib/.
 */
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Context, Word } from '@/api/types';
import { domainOf, formatAgo } from '@/lib/format';
import { speakWord, useSpeechSupport } from '@/lib/speech';
import { ArrowIcon } from './ArrowIcon';
import { Icon } from './Icon';
import { useTheme } from './themeContext';
import { UiIcon } from './UiIcon';
import styles from './notebook.module.css';

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Vệt bút highlight vàng nằm sau chữ (chữ ký thị giác). thin: vệt thấp hơn, dùng trong câu. */
export function Highlight({
  children,
  thin = false,
  wrap = false,
  as: Tag = 'span',
  className,
}: {
  children: ReactNode;
  thin?: boolean;
  /** Cho phép xuống dòng (cụm từ dài trong câu) */
  wrap?: boolean;
  as?: 'span' | 'strong' | 'b';
  className?: string;
}) {
  return (
    <Tag className={cx(styles.hl, thin && styles.thin, wrap && styles.wrap, className)}>
      {children}
    </Tag>
  );
}

/** Câu ngữ cảnh có vệt highlight đúng đoạn từ (word_offset/word_length; thiếu thì tìm theo chữ). */
export function HighlightedSentence({
  sentence,
  offset,
  length,
  text,
}: {
  sentence: string;
  offset: number | null;
  length: number | null;
  /** Từ cần tô khi không có vị trí */
  text?: string;
}) {
  let start = offset ?? -1;
  let len = length ?? 0;
  if (start < 0 || len <= 0 || start + len > sentence.length) {
    start = text ? sentence.toLowerCase().indexOf(text.toLowerCase()) : -1;
    len = text?.length ?? 0;
  }
  if (start < 0 || len <= 0) return <>{sentence}</>;
  const part = sentence.slice(start, start + len);
  return (
    <>
      {sentence.slice(0, start)}
      <Highlight thin wrap={part.length > 18}>
        {part}
      </Highlight>
      {sentence.slice(start + len)}
    </>
  );
}

/** Ruy băng bookmark (đáy cắt chữ V như logo), đặt trong phần tử position: relative */
export function Ribbon({ className, style }: { className?: string; style?: CSSProperties }) {
  return <span className={cx(styles.ribbon, className)} style={style} aria-hidden="true" />;
}

/** Ô chữ cái thay favicon của trang nguồn */
function SourceMark({ domain }: { domain: string }) {
  return (
    <span className={styles.fav} aria-hidden="true">
      {domain.charAt(0)}
    </span>
  );
}

/** Mẩu cắt từ web: dòng nguồn + câu Fraunces có highlight + nghĩa dưới đường gạch đứt */
export function Clipping({
  context,
  word,
  ribbon = false,
  compact = false,
  className,
  style,
  as: Tag = 'article',
}: {
  context: Pick<Context, 'sentence' | 'word_offset' | 'word_length' | 'page_url' | 'created_at'>;
  word: Pick<Word, 'text' | 'meaning'> & { phonetic?: string | null };
  ribbon?: boolean;
  /** Nghĩa một dòng (chồng thẻ trang chủ, popup nhỏ) */
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
  as?: 'article' | 'div' | 'li';
}) {
  const domain = domainOf(context.page_url);
  return (
    <Tag className={cx(styles.clip, className)} style={style}>
      {ribbon && <Ribbon />}
      <div className={styles.src}>
        {domain && <SourceMark domain={domain} />}
        <span className={styles.srcText}>
          {domain ? `${domain} · ` : ''}
          {formatAgo(context.created_at)}
        </span>
      </div>
      <q className={styles.quote} style={{ quotes: 'none' }}>
        <HighlightedSentence
          sentence={context.sentence}
          offset={context.word_offset}
          length={context.word_length}
          text={word.text}
        />
      </q>
      {word.meaning && (
        <div className={cx(styles.gloss, compact && styles.glossCompact)}>
          <b>{word.text}</b>
          {word.phonetic ? ` ${word.phonetic}` : ''}: {word.meaning}
        </div>
      )}
    </Tag>
  );
}

/** Dải sổ cái: các ô chia cột bằng đường mảnh, không khung thẻ */
export function Ledger({
  children,
  label,
  className,
}: {
  children: ReactNode;
  label: string;
  className?: string;
}) {
  return (
    <section className={cx(styles.ledger, className)} aria-label={label}>
      {children}
    </section>
  );
}

export function LedgerCell({
  kicker,
  aside,
  children,
}: {
  kicker: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.ledgerCell}>
      <div className={`tv-kicker ${styles.ledgerKicker}`}>
        <span>{kicker}</span>
        {aside && <span>{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** Số lớn Fraunces (kèm đơn vị nhỏ) */
export function BigNumber({
  children,
  unit,
  className,
}: {
  children: ReactNode;
  unit?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx(styles.big, className)}>
      {children}
      {unit && <small>{unit}</small>}
    </div>
  );
}

export function LedgerSub({ children }: { children: ReactNode }) {
  return <div className={styles.sub}>{children}</div>;
}

/**
 * Tiến độ = mép các trang giấy: mỗi vạch một thẻ; quá `max` vạch thì mỗi vạch là nhiều thẻ.
 * Đã xong tô brand, vạch thứ 5 cao hơn.
 */
export function PageProgress({
  done,
  total,
  label,
  max = 30,
  small = false,
}: {
  done: number;
  total: number;
  label: string;
  max?: number;
  small?: boolean;
}) {
  const { effects: set } = useTheme();
  const bars = Math.max(1, Math.min(total, max));
  const on = total <= 0 ? bars : Math.round((Math.min(done, total) / total) * bars);
  return (
    <div
      className={cx(styles.pages, small && styles.pagesSmall)}
      data-tv-progress={set.progress}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={Math.max(total, 1)}
      aria-valuenow={Math.min(done, Math.max(total, 1))}
    >
      {Array.from({ length: bars }, (_, i) => (
        <i
          key={i}
          className={cx(i < on && styles.on, i === on - 1 && styles.last) || undefined}
          style={i < on ? { animationDelay: `${Math.min(i, 30) * 18}ms` } : undefined}
        />
      ))}
    </div>
  );
}

export interface StampDay {
  date: string;
  label: string;
  studied: boolean;
  freeze?: boolean;
  today?: boolean;
}

/** 7 con dấu ngày học (ngày đã học: dấu đỏ xoay nhẹ; hôm nay: viền mực) */
export function StreakStamps({ days }: { days: StampDay[] }) {
  return (
    <ol className={styles.week} aria-label="7 ngày gần nhất">
      {days.map((d) => (
        <li
          key={d.date}
          className={cx(
            styles.day,
            d.studied && styles.dayOk,
            !d.studied && d.freeze && styles.dayFreeze,
            d.today && styles.dayToday,
          )}
        >
          <span className={styles.stamp} aria-hidden="true">
            {d.studied || d.freeze ? (
              <UiIcon name="check" size={16} />
            ) : d.today ? (
              <span className={styles.dot} />
            ) : null}
          </span>
          {d.label}
          <span className="sr-only">
            {d.studied ? ': đã học' : d.freeze ? ': dùng thẻ đóng băng' : ': chưa học'}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Chữ "Chương N" nghiêng */
export function ChapterTitle({ level }: { level: number }) {
  return <span className={cx(styles.big, styles.chapter)}>Chương {level}</span>;
}

/** Thanh chương: dải accent + con trỏ ruy băng brand ở vị trí tiến độ (0–1) */
export function ChapterBar({ progress, label }: { progress: number; label: string }) {
  const p = Math.max(0, Math.min(1, progress));
  return (
    <div
      className={styles.bm}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(p * 100)}
    >
      <b className={styles.bmFill} style={{ width: `${p * 100}%` }} />
      <i className={styles.bmMark} style={{ left: `${Math.max(3, Math.min(97, p * 100))}%` }} />
    </div>
  );
}

/** Tiêu đề khu vực kiểu mục lục: số mục nghiêng + tiêu đề + đường chấm + link */
export function SectionTitle({
  no,
  title,
  link,
  aside,
  as: Tag = 'h2',
  className,
  id,
}: {
  no?: string;
  title: ReactNode;
  link?: { to: string; label: string };
  /** Phần tử thêm ở cuối dòng (vd. nút chọn khoảng thời gian) */
  aside?: ReactNode;
  as?: 'h2' | 'h3';
  className?: string;
  id?: string;
}) {
  return (
    <div className={cx(styles.sec, className)}>
      {no && (
        <span className={styles.secNo} aria-hidden="true">
          {no}
        </span>
      )}
      <Tag className={styles.secTitle} id={id}>
        {title}
      </Tag>
      <span className={styles.secLine} aria-hidden="true" />
      {link && (
        <Link className={styles.secLink} to={link.to}>
          {link.label}
          <ArrowIcon dir="right" size={14} />
        </Link>
      )}
      {aside && <div className={styles.secAside}>{aside}</div>}
    </div>
  );
}

export type StatTone = 'brand' | 'accent' | 'muted' | 'danger';
const TONE: Record<StatTone, string> = {
  brand: styles.toneBrand!,
  accent: styles.toneAccent!,
  muted: styles.toneMuted!,
  danger: styles.toneDanger!,
};

export interface StatIndexItem {
  value: ReactNode;
  label: string;
  desc: ReactNode;
  icon: ReactNode;
  tone: StatTone;
  to?: string;
}

/** 4 cột số lớn ngăn bằng đường dọc, không khung thẻ */
export function StatIndex({ items, label }: { items: StatIndexItem[]; label: string }) {
  return (
    <section className={styles.toc} aria-label={label}>
      {items.map((it) => {
        const body = (
          <>
            <div className={styles.tocN}>
              <span>{it.value}</span>
              <span className={TONE[it.tone]}>{it.icon}</span>
            </div>
            <div className={styles.tocL}>{it.label}</div>
            <div className={styles.tocD}>{it.desc}</div>
          </>
        );
        return it.to ? (
          <Link key={it.label} className={styles.tocItem} to={it.to}>
            {body}
          </Link>
        ) : (
          <div key={it.label} className={styles.tocItem}>
            {body}
          </div>
        );
      })}
    </section>
  );
}

/** Thẻ giấy kẻ dòng 32px có lề đỏ (flashcard, "Từ của ngày") */
export function LinedCard({
  children,
  className,
  bodyClassName,
}: {
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <div className={cx(styles.entry, className)}>
      <div className={cx(styles.lined, bodyClassName)}>{children}</div>
    </div>
  );
}

/** Nút loa vuông 44px của dòng sổ */
export function SayButton({ word }: { word: Pick<Word, 'text' | 'audio_url' | 'source_lang'> }) {
  const support = useSpeechSupport(word);
  const off = !support.available;
  return (
    <button
      type="button"
      className={cx(styles.say, off && styles.sayOff)}
      onClick={(e) => {
        e.stopPropagation();
        if (!off) speakWord(word);
      }}
      aria-label={off ? `Phát âm ${word.text}: ${support.reason}` : `Phát âm ${word.text}`}
      aria-disabled={off || undefined}
      title={support.reason ?? `Phát âm ${word.text}`}
    >
      <Icon name="audio" size={20} />
    </button>
  );
}

/** Nhãn mã ngôn ngữ (EN, KO, DE) */
export function LangTag({ lang }: { lang: string }) {
  return (
    <span className={styles.lang} title={lang}>
      {lang.split('-')[0]}
    </span>
  );
}
