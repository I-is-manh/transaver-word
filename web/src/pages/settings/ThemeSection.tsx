import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@/api/client';
import { themesApi } from '@/api/endpoints';
import type { ThemeItem } from '@/api/types';
import { useAppearance } from '@/components/appearanceContext';
import { Switch } from '@/components/Switch';
import { useTheme } from '@/components/themeContext';
import { useToast } from '@/components/toastContext';
import { UiIcon } from '@/components/UiIcon';
import { effects } from '@/lib/effects';
import { qk } from '@/lib/queryKeys';
import { THEMES, activeSeason, dayMonth, nextSeason, themeMeta } from '@/lib/themes';
import styles from './Theme.module.css';

const PREVIEW_SECONDS = 10;
const CELEBRATE_MS = 2600;

/** Cài đặt → Giao diện: chọn theme, mở khóa bằng điểm học, hiệu ứng, theme dịp (contract mục 6.5). */
export function ThemeSection() {
  const theme = useTheme();
  const { appearance } = useAppearance();
  const qc = useQueryClient();
  const toast = useToast();
  const themes = useQuery({
    queryKey: qk.themes,
    queryFn: themesApi.list,
    enabled: theme.canSync,
  });
  const [confirming, setConfirming] = useState<string | null>(null);

  // ---------------------------------------------------------------- xem trước 10 giây
  const [preview, setPreview] = useState<{ id: string; left: number } | null>(null);
  // Theme vừa mở khóa, hiện trong lúc chạy lớp phủ ăn mừng
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const { preview: applyPreview } = theme;
  const shownPreview = celebrating ?? preview?.id ?? null;
  useEffect(() => {
    applyPreview(shownPreview);
  }, [shownPreview, applyPreview]);
  useEffect(() => {
    if (!preview) return;
    if (preview.left <= 0) {
      setPreview(null);
      return;
    }
    const t = window.setTimeout(
      () => setPreview((p) => (p ? { ...p, left: p.left - 1 } : p)),
      1000,
    );
    return () => window.clearTimeout(t);
  }, [preview]);
  // Rời trang Cài đặt: thôi xem trước
  useEffect(() => () => applyPreview(null), [applyPreview]);

  // ---------------------------------------------------------------- mở khóa
  const celebrateTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(celebrateTimer.current), []);
  const unlock = useMutation({
    mutationFn: (id: string) => themesApi.unlock(id),
    onSuccess: (res, id) => {
      qc.setQueryData(qk.themes, res);
      // số dư điểm nằm trong streak của /stats/summary
      void qc.invalidateQueries({ queryKey: qk.stats });
      setConfirming(null);
      const name = res.themes.find((t) => t.id === id)?.name ?? themeMeta(id)?.name ?? id;
      // Lớp phủ ăn mừng của chính theme vừa mở: hiện theme đó trong lúc ăn mừng rồi quay về
      setPreview(null);
      setCelebrating(id);
      // đợi màu và bộ hiệu ứng của theme đó được áp dụng rồi mới chạy lớp phủ
      window.setTimeout(() => {
        effects()?.complete({ title: `Đã mở khóa ${name}!`, sub: themeMeta(id)?.study ?? '' });
      }, 120);
      window.clearTimeout(celebrateTimer.current);
      celebrateTimer.current = window.setTimeout(() => setCelebrating(null), CELEBRATE_MS);
      toast.show({
        tone: 'success',
        message: `Đã mở khóa theme ${name}. Còn ${res.points_balance} điểm.`,
        action: { label: 'Dùng ngay', onClick: () => theme.setChosen(id) },
      });
    },
    onError: (e) => {
      setConfirming(null);
      void qc.invalidateQueries({ queryKey: qk.themes });
      const msg =
        e instanceof ApiError
          ? (e.field('points') ?? e.field('theme') ?? e.message)
          : 'Chưa mở khóa được. Thử lại sau nhé.';
      toast.show({ tone: 'error', message: msg });
    },
  });

  // Danh sách theo thứ tự server (free, premium theo giá, seasonal); chưa tải xong thì theo themes.json
  const items: ThemeItem[] =
    themes.data?.themes ??
    THEMES.map((t) => ({
      id: t.id,
      name: t.name,
      tier: t.tier,
      price_points: 0,
      unlocked: t.tier === 'free',
      season: null,
    }));
  const balance = themes.data?.points_balance;

  const modeAttr = appearance === 'system' ? undefined : appearance;
  const ongoing = activeSeason(theme.today, theme.events);
  const upcoming = nextSeason(theme.today, theme.events);

  return (
    <section className={styles.section} aria-labelledby="theme-heading">
      <h3 id="theme-heading" className={styles.groupTitle}>
        Theme
      </h3>
      <SeasonStatus
        ongoing={ongoing?.name ?? null}
        ongoingTheme={ongoing ? (themeMeta(ongoing.theme)?.name ?? ongoing.theme) : null}
        endsOn={ongoing?.ends_on ?? null}
        upcoming={upcoming ? { name: upcoming.name, startsOn: upcoming.starts_on } : null}
        seasonal={theme.seasonal}
        onTurnOff={() => theme.setSeasonal(false)}
        onTurnOn={() => theme.setSeasonal(true)}
      />

      {balance !== undefined && (
        <div className={styles.points}>
          <span className={styles.pointsValue}>
            <span className={styles.pointsNumber}>{balance}</span> điểm học
          </span>
          <span className={styles.pointsHint}>
            +1 điểm mỗi ngày học, thêm 5 / 15 / 50 điểm khi chuỗi đạt 7 / 30 / 100 ngày. Dùng điểm
            để mở khóa theme.
          </span>
        </div>
      )}

      <div className={styles.switches}>
        <Switch
          label="Hiệu ứng"
          description="Lật thẻ, ăn mừng khi trả lời đúng và xong buổi. Tự tắt khi máy bật giảm chuyển động."
          checked={theme.motion}
          onChange={theme.setMotion}
        />
        <Switch
          label="Tự đổi theme theo dịp"
          description="Tết, Trung thu, Halloween, 20/11, Giáng sinh. Hết dịp quay về theme bạn chọn."
          checked={theme.seasonal}
          disabled={!theme.canSync}
          onChange={theme.setSeasonal}
        />
      </div>

      <div className={styles.grid} role="group" aria-label="Chọn theme">
        {items.map((t) => {
          const meta = themeMeta(t.id);
          const isChosen = theme.chosen === t.id;
          const isShown = theme.active.theme === t.id;
          // Server quyết định qua unlocked: theme dịp chỉ unlocked với superadmin (chế độ thử, v0.21)
          const selectable = t.unlocked;
          const trial = t.tier === 'seasonal' && t.unlocked;
          const locked = t.tier === 'premium' && !t.unlocked;
          const missing = balance !== undefined ? Math.max(0, t.price_points - balance) : 0;
          const previewingThis = preview?.id === t.id;

          const visual = (
            <>
              <span
                className={styles.swatch}
                data-tv-theme={t.id}
                data-tv-mode={modeAttr}
                aria-hidden="true"
              >
                <span className={styles.swatchPaper}>
                  <span className={styles.swatchBar} />
                  <span className={styles.swatchLine} />
                  <span className={styles.swatchLineShort} />
                </span>
                <span className={styles.swatchDot} />
              </span>
              <span className={styles.cardBody}>
                <span className={styles.cardHead}>
                  <span className={styles.cardName}>{t.name}</span>
                  {isChosen ? (
                    <span className={styles.badgeChosen}>
                      <UiIcon name="check" size={14} />
                      Đã chọn
                    </span>
                  ) : locked ? (
                    <span className={styles.badge}>
                      <UiIcon name="lock" size={14} />
                      {t.price_points} điểm
                    </span>
                  ) : t.tier === 'seasonal' ? (
                    <span className={styles.badge}>Theo dịp</span>
                  ) : null}
                </span>
                {meta && <span className={styles.study}>{meta.study}</span>}
                {t.tier === 'seasonal' && (
                  <span className={styles.seasonNote}>
                    {isShown && theme.active.reason === 'season'
                      ? 'Đang bật trong dịp này'
                      : t.season
                        ? `Tự bật từ ${dayMonth(t.season.next_starts_on)}/${t.season.next_starts_on.slice(0, 4)}`
                        : 'Tự bật trong dịp lễ'}
                  </span>
                )}
                {trial && <span className={styles.trialNote}>Chế độ thử của superadmin</span>}
                {isShown && t.tier !== 'seasonal' && !isChosen && (
                  <span className={styles.seasonNote}>Đang hiển thị</span>
                )}
              </span>
            </>
          );

          return (
            <div
              key={t.id}
              className={[
                styles.card,
                isChosen ? styles.cardChosen : '',
                previewingThis ? styles.cardPreviewing : '',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              {selectable ? (
                <button
                  type="button"
                  className={styles.cardMain}
                  aria-pressed={isChosen}
                  aria-label={`Dùng theme ${t.name}`}
                  onClick={() => !isChosen && theme.setChosen(t.id)}
                >
                  {visual}
                </button>
              ) : (
                <div className={styles.cardMain}>{visual}</div>
              )}

              {locked && theme.canSync && (
                <div className={styles.cardActions}>
                  {confirming === t.id ? (
                    <>
                      <button
                        type="button"
                        className={styles.actionPrimary}
                        disabled={unlock.isPending}
                        onClick={() => unlock.mutate(t.id)}
                      >
                        Xác nhận đổi {t.price_points} điểm
                      </button>
                      <button
                        type="button"
                        className={styles.actionGhost}
                        onClick={() => setConfirming(null)}
                      >
                        Hủy
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={styles.actionGhost}
                        aria-pressed={previewingThis}
                        onClick={() =>
                          setPreview(previewingThis ? null : { id: t.id, left: PREVIEW_SECONDS })
                        }
                      >
                        <UiIcon name="eye" size={16} />
                        {previewingThis ? `Đang xem (${preview.left}s)` : 'Xem trước'}
                      </button>
                      <button
                        type="button"
                        className={styles.actionPrimary}
                        disabled={missing > 0 || balance === undefined}
                        aria-describedby={missing > 0 ? `${t.id}-missing` : undefined}
                        onClick={() => setConfirming(t.id)}
                      >
                        <UiIcon name="lock" size={16} />
                        Đổi {t.price_points} điểm
                      </button>
                    </>
                  )}
                  {missing > 0 && (
                    <span id={`${t.id}-missing`} className={styles.missing}>
                      Còn thiếu {missing} điểm
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {preview && (
        <div className={styles.previewBar} role="status">
          <span>
            Đang xem trước <strong>{themeMeta(preview.id)?.name ?? preview.id}</strong>, tự quay về
            sau {preview.left} giây.
          </span>
          <button type="button" className={styles.actionGhost} onClick={() => setPreview(null)}>
            Thôi xem trước
          </button>
        </div>
      )}
    </section>
  );
}

function SeasonStatus({
  ongoing,
  ongoingTheme,
  endsOn,
  upcoming,
  seasonal,
  onTurnOff,
  onTurnOn,
}: {
  ongoing: string | null;
  ongoingTheme: string | null;
  endsOn: string | null;
  upcoming: { name: string; startsOn: string } | null;
  seasonal: boolean;
  onTurnOff: () => void;
  onTurnOn: () => void;
}) {
  if (ongoing && endsOn)
    return (
      <p className={styles.status} role="status">
        <span>
          {seasonal ? (
            <>
              Đang có dịp <strong>{ongoing}</strong>: theme {ongoingTheme} được bật tới hết{' '}
              {dayMonth(endsOn)}.
            </>
          ) : (
            <>
              Đang có dịp <strong>{ongoing}</strong> (tới hết {dayMonth(endsOn)}). Bạn đang giữ
              theme của mình.
            </>
          )}
        </span>
        <button
          type="button"
          className={styles.statusAction}
          onClick={seasonal ? onTurnOff : onTurnOn}
        >
          {seasonal ? 'Giữ theme của tôi' : 'Bật theme dịp'}
        </button>
      </p>
    );
  if (upcoming)
    return (
      <p className={styles.status}>
        <span>
          Dịp tiếp theo: <strong>{upcoming.name}</strong> từ {dayMonth(upcoming.startsOn)}
          {seasonal ? ', theme sẽ tự bật.' : '.'}
        </span>
      </p>
    );
  return null;
}
