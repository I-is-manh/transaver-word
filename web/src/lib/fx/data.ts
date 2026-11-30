/**
 * Bảng thông số hiệu ứng theme (port từ brand/themes/effects.js, theme-system.md mục 4–5).
 * SETS phải khớp effect_sets trong themes.json. Màu hạt dạng 'token:x' lấy biến CSS --x của theme;
 * mã màu cố định chỉ dùng cho họa tiết (lá phong, bí ngô, phong bao lì xì…) đúng như đặc tả.
 */

export interface EffectSet {
  background: string;
  save: string;
  flip: string;
  correct: string;
  wrong: string;
  progress: string;
  complete: string;
  streak: string;
}

export type SetName =
  | 'basic'
  | 'starry'
  | 'autumn'
  | 'ocean'
  | 'sakura'
  | 'firefly'
  | 'grid'
  | 'map'
  | 'halloween'
  | 'teachers'
  | 'christmas'
  | 'tet'
  | 'midautumn';

const s = (
  background: string,
  save: string,
  flip: string,
  correct: string,
  wrong: string,
  progress: string,
  complete: string,
  streak: string,
): EffectSet => ({ background, save, flip, correct, wrong, progress, complete, streak });

export const SETS: Record<SetName, EffectSet> = {
  basic: s('none', 'pulse', 'flip3d', 'glow', 'shake', 'fill', 'check-pop', 'flame'),
  starry: s(
    'stars',
    'star-trail',
    'stardust',
    'shooting-star',
    'dim-flicker',
    'constellation',
    'starburst',
    'nova',
  ),
  autumn: s(
    'falling-leaves',
    'leaf-fly',
    'page-turn',
    'leaf-burst',
    'branch-sway',
    'branch-grow',
    'leaf-shower',
    'maple-glow',
  ),
  ocean: s(
    'bubbles',
    'bubble-rise',
    'ripple',
    'bubble-burst',
    'wave-wobble',
    'wave-fill',
    'wave-sweep',
    'pearl',
  ),
  sakura: s(
    'petals',
    'petal-fly',
    'bloom',
    'petal-burst',
    'petal-droop',
    'blossom',
    'petal-shower',
    'sakura-bloom',
  ),
  firefly: s(
    'fireflies',
    'firefly-fly',
    'light-up',
    'firefly-glow',
    'flicker-out',
    'glow-fill',
    'firefly-swarm',
    'lantern',
  ),
  grid: s(
    'grid-paper',
    'ink-drop',
    'notebook-flip',
    'check-draw',
    'erase',
    'pencil-line',
    'stamp-10',
    'star-sticker',
  ),
  map: s(
    'map-lines',
    'pin-drop',
    'unfold',
    'coin-burst',
    'compass-wobble',
    'route',
    'treasure',
    'compass',
  ),
  halloween: s(
    'bats',
    'candy-fly',
    'light-up',
    'candy-burst',
    'shake',
    'glow-fill',
    'candy-shower',
    'jack-o-lantern',
  ),
  teachers: s(
    'petals',
    'petal-fly',
    'page-turn',
    'flower-burst',
    'shake',
    'blossom',
    'flower-shower',
    'bouquet',
  ),
  christmas: s('snow', 'snow-fly', 'flip3d', 'snow-burst', 'shake', 'fill', 'snow-shower', 'gift'),
  tet: s(
    'mai-blossoms',
    'lixi-fly',
    'bloom',
    'mai-burst',
    'shake',
    'blossom',
    'firework-soft',
    'lixi',
  ),
  midautumn: s(
    'lanterns',
    'lantern-fly',
    'light-up',
    'lantern-glow',
    'flicker-out',
    'glow-fill',
    'lantern-rise',
    'full-moon',
  ),
};

export const isSetName = (v: string): v is SetName => v in SETS;

export type Shape =
  | 'dot'
  | 'star'
  | 'leaf'
  | 'bubble'
  | 'petal'
  | 'firefly'
  | 'ink'
  | 'coin'
  | 'candy'
  | 'flower'
  | 'snow'
  | 'lantern'
  | 'bat'
  | 'ring'
  | 'confetti'
  | 'streak';

/** Hình dạng hạt đặc trưng của từng bộ */
export const SHAPE: Record<SetName, Shape> = {
  basic: 'dot',
  starry: 'star',
  autumn: 'leaf',
  ocean: 'bubble',
  sakura: 'petal',
  firefly: 'firefly',
  grid: 'ink',
  map: 'coin',
  halloween: 'candy',
  teachers: 'flower',
  christmas: 'snow',
  tet: 'flower',
  midautumn: 'lantern',
};

/** Màu hạt theo bộ. 'token:x' = biến --x; 'mode:tối|sáng' = chọn theo chế độ; còn lại: màu họa tiết. */
export const PALETTE: Record<SetName, string[]> = {
  basic: ['token:brand', 'token:accent', 'token:brand-strong'],
  starry: ['token:accent', 'token:brand', 'mode:ink|brand-strong'],
  autumn: ['token:brand', 'token:accent', '#C2552B', '#D98A2B'],
  ocean: ['token:brand', 'token:brand-strong'],
  sakura: ['token:brand', 'token:brand-strong', '#F7B6D2', '#FFD9E8'],
  firefly: ['mode:brand|accent'],
  grid: ['token:brand', 'token:brand-strong'],
  map: ['token:accent', '#D9A520'],
  halloween: ['#F28C28', 'token:brand', 'token:accent', 'token:info'],
  teachers: ['#E8577A', '#F4A3B5', '#F7C948', 'token:brand'],
  christmas: ['mode:#FFFFFF|#9DBFD6', 'mode:#FFFFFF|#9DBFD6', 'token:brand', 'token:info'],
  tet: ['#F2B705', '#F48FB1', '#D7263D', '#F2B705'],
  midautumn: ['#F28C28', 'token:accent', '#E5484D'],
};

export interface AmbientCfg {
  shape: Shape;
  n: number;
  dir: 'down' | 'up' | 'side';
  size: [number, number];
  speed: [number, number];
  sway: [number, number];
  /** [sáng, tối] */
  alpha: [number, number];
  noSpin?: boolean;
  drift?: [number, number];
}

/** Nền động (chỉ trang chủ). 'stars', 'fireflies' vẽ riêng; 'none', 'grid-paper', 'map-lines' là nền tĩnh CSS. */
export const AMBIENT: Record<string, AmbientCfg> = {
  'falling-leaves': {
    shape: 'leaf',
    n: 4,
    dir: 'down',
    size: [5, 9],
    speed: [12, 24],
    sway: [14, 28],
    alpha: [0.28, 0.25],
  },
  bubbles: {
    shape: 'bubble',
    n: 8,
    dir: 'up',
    size: [2.5, 7],
    speed: [10, 22],
    sway: [6, 14],
    alpha: [0.22, 0.28],
    noSpin: true,
  },
  petals: {
    shape: 'petal',
    n: 6,
    dir: 'down',
    size: [4, 7],
    speed: [14, 26],
    sway: [10, 22],
    alpha: [0.32, 0.3],
    drift: [6, 16],
  },
  snow: {
    shape: 'snow',
    n: 12,
    dir: 'down',
    size: [2, 4.5],
    speed: [10, 22],
    sway: [8, 18],
    alpha: [0.55, 0.55],
  },
  'mai-blossoms': {
    shape: 'flower',
    n: 6,
    dir: 'down',
    size: [3.5, 6],
    speed: [12, 22],
    sway: [10, 20],
    alpha: [0.4, 0.38],
  },
  lanterns: {
    shape: 'lantern',
    n: 5,
    dir: 'up',
    size: [5, 8],
    speed: [6, 12],
    sway: [6, 12],
    alpha: [0.35, 0.5],
    noSpin: true,
  },
  bats: {
    shape: 'bat',
    n: 4,
    dir: 'side',
    size: [6, 9],
    speed: [14, 26],
    sway: [10, 20],
    alpha: [0.2, 0.3],
    noSpin: true,
  },
};

export interface BurstCfg {
  n: number;
  speed: number;
  gravity: number;
  size: [number, number];
  max: number;
  sway?: number;
}

/** Bùng hạt khi trả lời đúng / ăn mừng, theo hình dạng (giới hạn mục 4.3: ≤ 10 hạt khi đúng) */
export const BURST: Partial<Record<Shape, BurstCfg>> = {
  dot: { n: 8, speed: 170, gravity: 220, size: [2, 3.5], max: 0.9 },
  star: { n: 6, speed: 110, gravity: 0, size: [2, 4], max: 0.9 },
  leaf: { n: 8, speed: 190, gravity: 160, size: [5, 8], max: 1.4, sway: 30 },
  bubble: { n: 9, speed: 130, gravity: -120, size: [3, 7], max: 1.3, sway: 18 },
  petal: { n: 9, speed: 170, gravity: 90, size: [4, 7], max: 1.5, sway: 26 },
  firefly: { n: 6, speed: 60, gravity: -40, size: [1.6, 2.6], max: 1.6 },
  ink: { n: 6, speed: 140, gravity: 240, size: [2, 4], max: 0.8 },
  coin: { n: 8, speed: 200, gravity: 300, size: [3.5, 5.5], max: 1.1 },
  candy: { n: 8, speed: 190, gravity: 220, size: [4, 6], max: 1.2 },
  flower: { n: 9, speed: 170, gravity: 90, size: [4, 6.5], max: 1.5, sway: 20 },
  snow: { n: 9, speed: 150, gravity: 50, size: [2.5, 4.5], max: 1.6, sway: 20 },
  lantern: { n: 6, speed: 70, gravity: -60, size: [5, 7], max: 1.8 },
};

/** Biểu tượng complete riêng (còn lại dùng dấu tích) */
export const COMPLETE_ICON: Record<string, string> = { 'stamp-10': 'stamp', treasure: 'treasure' };
