/**
 * Icon thao tác dạng SVG nét (1.75, currentColor), cùng kiểu ArrowIcon. brand/icons không có bút chì,
 * thùng rác… nên vẽ ở đây. Đặt trong phần tử inline-flex (align-items: center) để thẳng hàng với chữ.
 */
export type UiIconName =
  | 'pencil'
  | 'trash'
  | 'check'
  | 'rotate-ccw'
  | 'x'
  | 'chevron-down'
  | 'chevron-right'
  | 'lock'
  | 'eye'
  | 'alert-circle'
  | 'log-out';

const PATHS: Record<UiIconName, string[]> = {
  pencil: ['M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z', 'M14.5 5.5l3 3'],
  trash: [
    'M4 6.5h16',
    'M9 6.5V4.5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2',
    'M6 6.5l.9 12.6a1.5 1.5 0 0 0 1.5 1.4h7.2a1.5 1.5 0 0 0 1.5-1.4L18 6.5',
    'M10 10.5v6',
    'M14 10.5v6',
  ],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  'rotate-ccw': ['M4 12a8 8 0 1 0 2.35-5.65L4 8.5', 'M4 4v4.5h4.5'],
  x: ['M6.5 6.5l11 11', 'M17.5 6.5l-11 11'],
  'chevron-down': ['M6 9.5l6 6 6-6'],
  'chevron-right': ['M9.5 6l6 6-6 6'],
  lock: [
    'M6.5 10.5h11a1 1 0 0 1 1 1v7.5a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7.5a1 1 0 0 1 1-1Z',
    'M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5',
  ],
  eye: [
    'M2.5 12s3.5-6.5 9.5-6.5 9.5 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.5 12 2.5 12Z',
    'M12 14.75a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5Z',
  ],
  'alert-circle': ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', 'M12 8v5', 'M12 16.5v.01'],
  'log-out': [
    'M9.5 20.5h-4a1.5 1.5 0 0 1-1.5-1.5V5a1.5 1.5 0 0 1 1.5-1.5h4',
    'M16 16.5l4.5-4.5L16 7.5',
    'M20.5 12H9.5',
  ],
};

export function UiIcon({ name, size = 18 }: { name: UiIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none' }}
    >
      {PATHS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
