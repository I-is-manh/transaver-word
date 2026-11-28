import { useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { FinishSessionResponse, ReviewMode } from '@/api/types';
import { useAuth } from '@/auth/authContext';
import { Button } from '@/components/Button';
import {
  BigNumber,
  ChapterBar,
  ChapterTitle,
  Highlight,
  Ledger,
  LedgerCell,
  LedgerSub,
} from '@/components/notebook';
import { UiIcon } from '@/components/UiIcon';
import { effects } from '@/lib/effects';
import { formatDuration, formatNumber } from '@/lib/format';
import { readLocal, writeLocal } from '@/lib/storage';
import styles from './Review.module.css';

const STREAK_MILESTONES = [7, 30, 100, 365];

export function ReviewSummary({
  result,
  mode,
  onAgain,
}: {
  result: FinishSessionResponse;
  mode: ReviewMode;
  onAgain: () => void;
}) {
  const navigate = useNavigate();
  const { summary, today, streak, xp } = result;
  const celebrated = useRef(false);
  const { impersonating } = useAuth();

  // Khoảnh khắc 7 (xong mục tiêu ngày) và 8 (mốc streak): mỗi sự kiện chỉ một lần
  useEffect(() => {
    // Đang "xem với tư cách" người khác: không ăn mừng, không đánh dấu localStorage
    if (celebrated.current || impersonating) return;
    celebrated.current = true;
    const fx = effects();
    const doneKey = 'tv.celebrated.goal';
    if (today.goal_met && readLocal<string | null>(doneKey, null) !== today.date) {
      writeLocal(doneKey, today.date);
      fx?.complete({
        title: 'Xong mục tiêu hôm nay!',
        sub: `Bạn đã ôn ${today.reviews_count} lượt`,
      });
      return;
    }
    const milestone = STREAK_MILESTONES.filter((m) => streak.current >= m).at(-1);
    const seen = readLocal<number>('tv.celebrated.streak', 0);
    if (milestone && milestone > seen) {
      writeLocal('tv.celebrated.streak', milestone);
      fx?.streak(milestone);
    }
  }, [today, streak, impersonating]);

  if (summary.cards_reviewed === 0) {
    return (
      <div className={styles.summary}>
        <h1 className={styles.summaryTitle}>Buổi ôn đã kết thúc</h1>
        <p className={styles.summaryLead}>Bạn chưa trả lời thẻ nào. Quay lại bất cứ lúc nào nhé.</p>
        <div className={styles.summaryActions}>
          <Button onClick={() => navigate('/')}>Về trang chủ</Button>
          <Button variant="secondary" onClick={onAgain}>
            Bắt đầu lại
          </Button>
        </div>
      </div>
    );
  }

  const accuracy = summary.cards_reviewed ? summary.correct_count / summary.cards_reviewed : 0;
  const lead =
    summary.newly_mastered > 0
      ? `Bạn vừa thuộc vững thêm ${summary.newly_mastered} từ.`
      : accuracy >= 0.8
        ? 'Trí nhớ của bạn đang rất tốt.'
        : 'Những từ hay quên sẽ quay lại sớm hơn để bạn nhớ chắc.';

  return (
    <div className={styles.summary}>
      <div className={styles.summaryIcon} aria-hidden="true">
        <UiIcon name="check" size={34} />
      </div>
      <div className="tv-kicker">Buổi ôn kết thúc</div>
      <h1 className={styles.summaryTitle}>
        {today.goal_met ? 'Xong mục tiêu hôm nay!' : 'Hoàn thành buổi ôn'}
      </h1>
      <p className={styles.summaryLead}>
        {summary.xp_earned > 0 && (
          <>
            Bạn nhận <Highlight as="strong">+{summary.xp_earned} XP</Highlight>.{' '}
          </>
        )}
        {lead}
      </p>

      <Ledger label="Kết quả buổi ôn" className={styles.summaryLedger}>
        <LedgerCell kicker="Thẻ đã ôn">
          <BigNumber>{summary.cards_reviewed}</BigNumber>
          <LedgerSub>{summary.new_cards} từ mới</LedgerSub>
        </LedgerCell>
        <LedgerCell kicker="Nhớ đúng">
          <BigNumber unit="%">{Math.round(accuracy * 100)}</BigNumber>
          <LedgerSub>{summary.correct_count} thẻ</LedgerSub>
        </LedgerCell>
        <LedgerCell kicker="Thời gian">
          <BigNumber className={styles.summaryTime}>
            {formatDuration(summary.duration_seconds)}
          </BigNumber>
        </LedgerCell>
      </Ledger>

      <Ledger label="Chuỗi ngày và chương" className={styles.summaryLedger2}>
        <LedgerCell kicker="Chuỗi ngày học" aside={`Kỷ lục ${streak.longest}`}>
          <BigNumber unit=" ngày liên tiếp">{streak.current}</BigNumber>
          <LedgerSub>
            {streak.freezes_available > 0
              ? `Có ${streak.freezes_available} thẻ đóng băng giữ chuỗi khi bạn bận.`
              : 'Học đều 7 ngày để nhận thẻ đóng băng.'}
          </LedgerSub>
        </LedgerCell>
        <LedgerCell kicker="Cấp độ" aside={`${formatNumber(xp.total)} XP`}>
          <ChapterTitle level={xp.level} />
          <LedgerSub>
            Còn {formatNumber(xp.xp_to_next_level)} XP để sang chương {xp.level + 1}.
          </LedgerSub>
          <ChapterBar progress={xp.level_progress} label="Tiến độ sang chương mới" />
        </LedgerCell>
      </Ledger>

      {!today.goal_met && today.due_remaining > 0 && (
        <p className={styles.summaryNote}>Còn {today.due_remaining} từ đến hạn hôm nay.</p>
      )}

      <div className={styles.summaryActions}>
        <Button onClick={() => navigate('/')}>Về trang chủ</Button>
        {(today.due_remaining > 0 || mode !== 'daily') && (
          <Button variant="secondary" onClick={onAgain}>
            Ôn tiếp
          </Button>
        )}
        <Link to="/stats" className={styles.summaryLink}>
          Xem thống kê
        </Link>
      </div>
    </div>
  );
}
