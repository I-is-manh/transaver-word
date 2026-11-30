import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { statsApi } from '@/api/endpoints';
import type { Word } from '@/api/types';
import { wordsApi } from '@/api/words';
import { useAuth } from '@/auth/authContext';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import {
  BigNumber,
  ChapterBar,
  ChapterTitle,
  Clipping,
  Highlight,
  HighlightedSentence,
  LangTag,
  Ledger,
  LedgerCell,
  LedgerSub,
  LinedCard,
  PageProgress,
  SayButton,
  SectionTitle,
  StatIndex,
  StreakStamps,
} from '@/components/notebook';
import { UiIcon } from '@/components/UiIcon';
import { ErrorState, Skeleton } from '@/components/ui';
import { effects, useAmbientBackground } from '@/lib/effects';
import { domainOf, formatAgo, formatNumber, posLabel } from '@/lib/format';
import {
  addDays,
  chapterSpan,
  clozeSentence,
  lastSevenDays,
  longDate,
  pickWordOfDay,
  wordStateOf,
} from '@/lib/notebook';
import { languageShortName } from '@/lib/speech';
import { readLocal, writeLocal } from '@/lib/storage';
import { qk } from '@/lib/queryKeys';
import styles from './Home.module.css';

const STREAK_MILESTONES = [7, 30, 100, 365];

function greeting(): string {
  const h = new Date().getHours();
  if (h < 11) return 'Chào buổi sáng';
  if (h < 14) return 'Chào buổi trưa';
  if (h < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'].includes(el.tagName));

export function HomePage() {
  const { user, impersonating } = useAuth();
  const navigate = useNavigate();
  const summary = useQuery({ queryKey: qk.summary, queryFn: statsApi.summary });
  // Khoảnh khắc 1: nền động / nền tĩnh của theme chỉ ở trang chủ (theme-system mục 4.2)
  useAmbientBackground();

  // Khoảnh khắc 8: mốc streak, hiện ở lần mở app đầu tiên sau khi đạt (mỗi mốc một lần)
  useEffect(() => {
    // Đang "xem với tư cách" người khác: không ăn mừng, không đánh dấu đã xem mốc (của người đó)
    if (impersonating) return;
    const cur = summary.data?.streak.current ?? 0;
    const milestone = STREAK_MILESTONES.filter((m) => cur >= m).at(-1);
    const seen = readLocal<number>('tv.celebrated.streak', 0);
    if (milestone && milestone > seen) {
      writeLocal('tv.celebrated.streak', milestone);
      effects()?.streak(milestone);
    }
  }, [summary.data, impersonating]);

  const s = summary.data;
  const canStart = !!s && (s.due_today + s.new_available_today > 0 || s.today.due_remaining > 0);

  // Phím Space: bắt đầu ôn (khi không đang gõ / không đứng trên nút, link)
  useEffect(() => {
    if (!canStart) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(e.target) || (e.target as HTMLElement | null)?.closest?.('[role="button"]'))
        return;
      e.preventDefault();
      navigate('/review');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canStart, navigate]);

  if (summary.isPending) return <Skeleton lines={8} />;
  if (summary.isError || !s)
    return <ErrorState error={summary.error} onRetry={() => void summary.refetch()} />;
  const t = s.today;

  const newLeft = Math.max(
    0,
    Math.min(s.new_available_today, t.goal_new_words - t.new_words_learned),
  );
  const done = t.reviews_count;
  const total = done + t.due_remaining + newLeft;
  const percent = total === 0 ? (t.goal_met ? 100 : 0) : Math.round((done / total) * 100);
  const left = Math.max(0, total - done);
  const { inLevel, span } = chapterSpan(s.xp);
  const hello = user?.name ? `Chào ${user.name}` : greeting();
  // Khoảng 15 giây một thẻ
  const minutes = Math.max(1, Math.round((s.due_today * 15) / 60));

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <div className={styles.heroText}>
          <div className="tv-kicker">{longDate()}</div>
          {s.saved_count === 0 ? (
            <>
              <h1 className={styles.heroTitle}>
                {hello}, cuốn sổ của bạn <Highlight as="strong">còn trống</Highlight>.
              </h1>
              <p className={styles.lead}>
                Bôi đen một từ khi đọc web, bấm dấu Transaver rồi bấm Lưu. Từ đó sẽ nằm ở đây cùng
                câu gốc và trang nguồn.
              </p>
            </>
          ) : t.goal_met ? (
            <>
              <h1 className={styles.heroTitle}>
                {hello}, bạn đã <Highlight as="strong">xong mục tiêu</Highlight> hôm nay.
              </h1>
              <p className={styles.lead}>
                Ôn đúng lúc sắp quên là lúc nhớ lâu nhất. Mai gặp lại, muốn ôn thêm thì vẫn được.
              </p>
            </>
          ) : s.due_today > 0 ? (
            <>
              <h1 className={styles.heroTitle}>
                {hello}, hôm nay có <Highlight as="strong">{s.due_today} từ</Highlight> đang đợi bạn
                gặp lại.
              </h1>
              <p className={styles.lead}>
                Toàn là từ bạn tự nhặt được khi đọc web. Ôn khoảng {minutes} phút, đúng lúc sắp quên
                là lúc nhớ lâu nhất.
              </p>
            </>
          ) : s.new_available_today > 0 ? (
            <>
              <h1 className={styles.heroTitle}>
                {hello}, hôm nay có{' '}
                <Highlight as="strong">{s.new_available_today} từ mới</Highlight> đang chờ bạn làm
                quen.
              </h1>
              <p className={styles.lead}>Không còn từ nào đến hạn ôn. Học vài từ mới là đủ.</p>
            </>
          ) : (
            <>
              <h1 className={styles.heroTitle}>
                {hello}, hôm nay <Highlight as="strong">không còn từ</Highlight> nào cần ôn.
              </h1>
              <p className={styles.lead}>Đọc thêm vài trang và nhặt từ mới nhé.</p>
            </>
          )}
          <div className={styles.cta}>
            <Button size="lg" onClick={() => navigate('/review')} disabled={!canStart}>
              <Icon name="review" size={20} />
              {t.goal_met ? 'Ôn thêm' : 'Bắt đầu ôn'}
              {canStart && <kbd aria-hidden="true">Space</kbd>}
            </Button>
            {s.new_available_today > 0 && s.due_today > 0 && (
              <Link className={styles.tlink} to="/review">
                Học {s.new_available_today} từ mới
              </Link>
            )}
            {s.hard_count > 0 && (
              <Link className={styles.tlink} to="/review?mode=hard">
                Ôn {s.hard_count} từ khó
              </Link>
            )}
          </div>
        </div>
        <ClipPile empty={s.saved_count === 0} />
      </section>

      <Ledger label="Hôm nay">
        <LedgerCell kicker="Mục tiêu hôm nay" aside={`${done} / ${total} thẻ`}>
          <BigNumber unit="%">{percent}</BigNumber>
          <LedgerSub>
            {t.goal_met ? (
              'Đã xong mục tiêu hôm nay.'
            ) : left > 0 ? (
              <>
                Lật thêm <b>{left} trang</b> nữa là xong mục tiêu.
              </>
            ) : (
              'Hôm nay chưa có thẻ nào cần ôn.'
            )}
          </LedgerSub>
          <PageProgress done={done} total={total} label="Tiến độ mục tiêu hôm nay" />
        </LedgerCell>
        <LedgerCell kicker="Chuỗi ngày học" aside={`Kỷ lục ${s.streak.longest}`}>
          <BigNumber unit=" ngày liên tiếp">{s.streak.current}</BigNumber>
          <LedgerSub>
            {s.streak.today_done
              ? 'Hôm nay đã học, chuỗi được giữ.'
              : s.streak.current > 0
                ? 'Ôn một thẻ là giữ được chuỗi hôm nay.'
                : 'Ôn một thẻ để bắt đầu chuỗi mới.'}{' '}
            Thẻ đóng băng: {s.streak.freezes_available}.
          </LedgerSub>
          <WeekStamps today={t.date} todayDone={s.streak.today_done} />
        </LedgerCell>
        <LedgerCell kicker="Cấp độ" aside={`${formatNumber(inLevel)} / ${formatNumber(span)} XP`}>
          <div className={styles.chap}>
            <ChapterTitle level={s.xp.level} />
          </div>
          <LedgerSub>
            Còn {formatNumber(s.xp.xp_to_next_level)} XP để sang chương {s.xp.level + 1}.
          </LedgerSub>
          <ChapterBar progress={s.xp.level_progress} label="Tiến độ sang chương mới" />
        </LedgerCell>
      </Ledger>

      <SectionTitle no="01" title="Sổ từ của bạn" link={{ to: '/words', label: 'Mở sổ' }} />
      <SavedIndex
        saved={s.saved_count}
        learning={s.learning_count}
        mastered={s.mastered_count}
        known={s.known_count}
        hard={s.hard_count}
      />

      <div className={styles.row}>
        <div>
          <SectionTitle
            no="02"
            title="Nhặt được khi đọc"
            link={{ to: '/words', label: 'Tất cả' }}
          />
          <PickedFeed />
        </div>
        <div>
          <SectionTitle no="03" title="Từ của ngày" />
          <WordOfDay today={t.date} />
        </div>
      </div>
    </div>
  );
}

/** Chồng 3 mẩu cắt: các từ đến hạn gần nhất (thiếu thì lấy từ mới lưu) có câu ngữ cảnh */
function ClipPile({ empty }: { empty: boolean }) {
  const due = useQuery({
    queryKey: [...qk.words, 'home', 'due'],
    queryFn: () => wordsApi.list({ status: 'learning', sort: 'due_at', per_page: 30 }),
    enabled: !empty,
  });
  const recent = useQuery({
    queryKey: [...qk.words, 'home', 'recent'],
    queryFn: () => wordsApi.list({ sort: '-created_at', per_page: 10 }),
    enabled: !empty,
  });
  if (empty) return <div className={styles.pile} aria-hidden="true" />;
  if (due.isPending || recent.isPending) return <div className={styles.pile} />;
  const now = Date.now();
  const withCtx = (w: Word) => !!w.latest_context?.sentence;
  const dueWords = (due.data?.data ?? []).filter(
    (w) => withCtx(w) && w.due_at && new Date(w.due_at).getTime() <= now,
  );
  const picked = [...dueWords];
  for (const w of recent.data?.data ?? []) {
    if (picked.length >= 3) break;
    if (withCtx(w) && !picked.some((p) => p.id === w.id)) picked.push(w);
  }
  const clips = picked.slice(0, 3);
  if (clips.length === 0) return <div className={styles.pile} aria-hidden="true" />;
  const label = dueWords.length > 0 ? 'Một vài từ đang chờ ôn' : 'Một vài từ vừa nhặt được';
  return (
    <div className={styles.pile} role="list" aria-label={label}>
      {clips.map((w, i) => (
        <Link
          key={w.id}
          to={`/words/${w.id}`}
          role="listitem"
          className={`${styles.clipLink} ${styles[`c${i + 1}`] ?? ''}`}
          aria-label={`${w.text}${w.meaning ? `: ${w.meaning}` : ''}`}
        >
          <Clipping context={w.latest_context!} word={w} ribbon={i === 0} compact as="div" />
        </Link>
      ))}
    </div>
  );
}

function WeekStamps({ today, todayDone }: { today: string; todayDone: boolean }) {
  const from = addDays(today, -6);
  const heat = useQuery({
    queryKey: [...qk.stats, 'heatmap', from, today],
    queryFn: () => statsApi.heatmap(from, today),
  });
  return <StreakStamps days={lastSevenDays(today, heat.data?.days ?? [], todayDone)} />;
}

function SavedIndex(p: {
  saved: number;
  learning: number;
  mastered: number;
  known: number;
  hard: number;
}) {
  const weekly = useQuery({
    queryKey: [...qk.stats, 'weekly', 'current'],
    queryFn: () => statsApi.weekly(),
  });
  const added = weekly.data?.words_saved;
  return (
    <StatIndex
      label="Sổ từ của bạn"
      items={[
        {
          value: formatNumber(p.saved),
          label: 'Đã lưu',
          desc: added ? `+${added} từ tuần này` : `${formatNumber(p.learning)} đang học`,
          icon: <Icon name="saved" size={22} />,
          tone: 'brand',
          to: '/words',
        },
        {
          value: formatNumber(p.mastered),
          label: 'Đã thuộc vững',
          desc: 'Nhớ chắc từ 21 ngày',
          icon: <Icon name="xp" size={22} />,
          tone: 'accent',
          to: '/stats',
        },
        {
          value: formatNumber(p.known),
          label: 'Đã biết',
          desc: 'Không cần ôn',
          icon: <UiIcon name="check" size={22} />,
          tone: 'muted',
          to: '/words?status=known',
        },
        {
          value: formatNumber(p.hard),
          label: 'Từ khó',
          desc: p.hard ? 'Hay quên, nên ôn thêm' : 'Không có',
          icon: <UiIcon name="alert-circle" size={22} />,
          tone: 'danger',
          to: p.hard ? '/words?hard=1' : undefined,
        },
      ]}
    />
  );
}

/** "02 Nhặt được khi đọc": 3 từ mới lưu nhất kèm câu + domain + phát âm */
function PickedFeed() {
  const q = useQuery({
    queryKey: [...qk.words, 'home', 'recent'],
    queryFn: () => wordsApi.list({ sort: '-created_at', per_page: 10 }),
  });
  if (q.isPending) return <Skeleton lines={4} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const words = q.data.data.slice(0, 3);
  if (words.length === 0)
    return (
      <div className={styles.emptyFeed}>
        <p>Chưa nhặt được từ nào.</p>
        <ol>
          <li>Cài extension Transaver Word cho Chrome và đăng nhập trong popup.</li>
          <li>Bôi đen một từ khi đọc web, bấm dấu Transaver rồi bấm Lưu.</li>
        </ol>
      </div>
    );
  return (
    <ul className={styles.feed}>
      {words.map((w) => {
        const c = w.latest_context;
        const domain = domainOf(c?.page_url);
        const state = wordStateOf(w);
        return (
          <li key={w.id}>
            <LangTag lang={w.source_lang} />
            <div className={styles.feedBody}>
              <Link to={`/words/${w.id}`} className={styles.ctx}>
                {c ? (
                  <HighlightedSentence
                    sentence={c.sentence}
                    offset={c.word_offset}
                    length={c.word_length}
                    text={w.text}
                  />
                ) : (
                  <>
                    <Highlight thin>{w.text}</Highlight>
                    {w.meaning ? `: ${w.meaning}` : ''}
                  </>
                )}
              </Link>
              <div className={styles.foot}>
                {domain && <b>{domain}</b>}
                <span>{formatAgo(c?.created_at ?? w.created_at)}</span>
                <span className={`${styles.state} ${styles[`s-${state.tone}`] ?? ''}`}>
                  {state.label}
                </span>
              </div>
            </div>
            <SayButton word={w} />
          </li>
        );
      })}
    </ul>
  );
}

/** "03 Từ của ngày": thẻ kẻ dòng lật được (trước: từ + gợi ý ___; sau: nghĩa + câu có highlight) */
function WordOfDay({ today }: { today: string }) {
  const [flipped, setFlipped] = useState(false);
  const q = useQuery({
    queryKey: [...qk.words, 'home', 'learning-pool'],
    queryFn: () => wordsApi.list({ status: 'learning', sort: 'created_at', per_page: 50 }),
  });
  if (q.isPending) return <Skeleton lines={5} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const w = pickWordOfDay(q.data.data, today);
  if (!w)
    return (
      <LinedCard bodyClassName={styles.wodEmpty}>
        Lưu thêm vài từ có câu ngữ cảnh, mỗi ngày sẽ có một từ để bạn gặp lại ở đây.
      </LinedCard>
    );
  const c = w.latest_context!;
  const hint = clozeSentence(w);
  const pos = posLabel(w.part_of_speech);
  const toggle = () => setFlipped((v) => !v);
  return (
    <>
      <div
        className={`${styles.flip} ${flipped ? styles.flipOn : ''}`}
        role="button"
        tabIndex={0}
        aria-pressed={flipped}
        aria-label={flipped ? `Lật lại mặt trước: ${w.text}` : `Lật thẻ từ của ngày: ${w.text}`}
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <div className={styles.flipIn}>
          <LinedCard className={styles.face} bodyClassName={styles.faceBody}>
            <div className={styles.hw} lang={w.source_lang}>
              {w.text}
            </div>
            <div className={styles.ipa}>
              {w.phonetic}
              {w.phonetic && pos && ' · '}
              {pos && <i>{pos}</i>}
              {!w.phonetic && !pos && languageShortName(w.source_lang)}
            </div>
            {hint && (
              <div className={styles.sense}>
                <b>Gợi ý</b>
                <span lang={w.source_lang}>{hint}</span>
              </div>
            )}
          </LinedCard>
          <LinedCard className={`${styles.face} ${styles.back}`} bodyClassName={styles.faceBody}>
            <div className={styles.hw}>{w.meaning ?? 'Chưa chọn nghĩa'}</div>
            <div className={styles.ipa}>
              <span lang={w.source_lang}>{w.text}</span>
              {pos && (
                <>
                  {' · '}
                  <i>{pos}</i>
                </>
              )}
            </div>
            <div className={styles.sense}>
              <b>VD</b>
              <span lang={w.source_lang}>
                <HighlightedSentence
                  sentence={c.sentence}
                  offset={c.word_offset}
                  length={c.word_length}
                  text={w.text}
                />
              </span>
            </div>
          </LinedCard>
        </div>
        <span className={styles.tap} aria-hidden="true">
          Bấm hoặc Space để lật
        </span>
      </div>
      <div className={styles.wodActions}>
        <SayButton word={w} />
        <Link className={styles.tlink} to={`/words/${w.id}`}>
          Xem chi tiết từ
        </Link>
      </div>
    </>
  );
}
