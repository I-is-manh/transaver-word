import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import markLight from '@brand/logos/transaver-mark.svg';
import markDark from '@brand/logos/transaver-mark-dark.svg';
import { statsApi } from '@/api/endpoints';
import { isAdminRole } from '@/api/types';
import { useAuth } from '@/auth/authContext';
import { formatNumber } from '@/lib/format';
import { qk } from '@/lib/queryKeys';
import { useAppearance } from './appearanceContext';
import { AppearanceSwitcher } from './AppearanceSwitcher';
import { EmailVerifyBanner } from './EmailVerifyBanner';
import { Icon } from './Icon';
import { UiIcon } from './UiIcon';
import styles from './AppLayout.module.css';

const NAV = [
  { to: '/', label: 'Trang chủ', end: true },
  { to: '/review', label: 'Ôn tập' },
  { to: '/words', label: 'Từ của tôi' },
  { to: '/decks', label: 'Deck' },
  { to: '/stats', label: 'Thống kê' },
  { to: '/settings', label: 'Cài đặt' },
];

/** Logo hình cuốn sổ + chữ "Transaver Word" (Word nghiêng màu brand), brand-v2 mục 4 */
function Brand() {
  const { mode } = useAppearance();
  return (
    <NavLink to="/" end className={styles.brand} aria-label="Transaver Word, trang chủ">
      <img src={mode === 'dark' ? markDark : markLight} alt="" width={30} height={30} />
      <b className={styles.brandText}>
        Transaver <em>Word</em>
      </b>
    </NavLink>
  );
}

/** Avatar chữ cái mở menu tài khoản (email, đăng xuất) */
function AccountMenu() {
  const { user, logout, impersonating } = useAuth();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const initial = (user.name?.trim() || user.email).charAt(0).toUpperCase();
  return (
    <div className={styles.account} ref={box}>
      <button
        type="button"
        className={styles.me}
        aria-label={`Tài khoản ${user.name ?? user.email}`}
        aria-expanded={open}
        aria-controls={menuId}
        title={user.email}
        onClick={() => setOpen((v) => !v)}
      >
        {initial}
      </button>
      {open && (
        <div className={styles.menu} id={menuId}>
          <div className={styles.menuWho}>
            {user.name && <b>{user.name}</b>}
            <span>{user.email}</span>
          </div>
          <div className={styles.menuRow}>
            <span>Giao diện</span>
            <AppearanceSwitcher />
          </div>
          {!impersonating && (
            <button
              type="button"
              className={styles.menuItem}
              disabled={leaving}
              aria-busy={leaving || undefined}
              onClick={async () => {
                setLeaving(true);
                await logout();
              }}
            >
              <UiIcon name="log-out" size={18} />
              Đăng xuất
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function AppLayout() {
  const { user, impersonating } = useAuth();
  const summary = useQuery({ queryKey: qk.summary, queryFn: statsApi.summary, enabled: !!user });
  const nav =
    isAdminRole(user?.role) && !impersonating
      ? [...NAV, { to: '/admin', label: 'Quản trị', end: false }]
      : NAV;
  const streak = summary.data?.streak;
  return (
    <div className={`${styles.shell} tv-page`}>
      <header className={styles.header}>
        <div
          className={
            nav.length > NAV.length ? `${styles.inner} ${styles.innerAdmin}` : styles.inner
          }
        >
          <Brand />
          <nav className={styles.nav} aria-label="Điều hướng chính">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  isActive ? `${styles.link} ${styles.active}` : styles.link
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className={styles.right}>
            {streak && (
              <span className={`${styles.meta} ${styles.metaStreak}`} title="Chuỗi ngày học">
                <Icon name="streak" size={18} />
                {streak.current} ngày
              </span>
            )}
            {streak && (
              <span className={`${styles.meta} ${styles.metaPoints}`} title="Điểm học">
                <Icon name="xp" size={18} />
                {formatNumber(streak.points_balance)} điểm
              </span>
            )}
            <AccountMenu />
          </div>
        </div>
      </header>
      <main className={styles.main}>
        <EmailVerifyBanner />
        <Outlet />
      </main>
    </div>
  );
}
