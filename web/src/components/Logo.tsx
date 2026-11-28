import markLight from '@brand/logos/transaver-mark.svg';
import markDark from '@brand/logos/transaver-mark-dark.svg';
import { useAppearance } from './appearanceContext';

/**
 * Logo v2: hình cuốn sổ (brand/logos) + chữ "Transaver Word" Fraunces, "Word" nghiêng màu brand
 * (brand-v2 mục 4). Đổi bản tối theo chế độ thực tế.
 */
export function Logo({ height = 28 }: { height?: number }) {
  const { mode } = useAppearance();
  return (
    <span
      role="img"
      aria-label="Transaver Word"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: Math.round(height * 0.34),
        color: 'var(--ink)',
        whiteSpace: 'nowrap',
      }}
    >
      <img
        src={mode === 'dark' ? markDark : markLight}
        alt=""
        width={height}
        height={height}
        style={{ display: 'block' }}
      />
      <b
        aria-hidden="true"
        style={{
          font: `800 ${Math.round(height * 0.72)}px/1 var(--font-display)`,
          letterSpacing: '-0.01em',
        }}
      >
        Transaver{' '}
        <em style={{ fontStyle: 'italic', fontWeight: 400, color: 'var(--brand)' }}>Word</em>
      </b>
    </span>
  );
}
