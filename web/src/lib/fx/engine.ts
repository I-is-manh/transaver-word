/**
 * Hiệu ứng theme (port TypeScript của brand/themes/effects.js; theme-system.md mục 4–5, 10.3).
 * Khác bản mẫu:
 * - Nền động (khoảnh khắc 1) TẮT mặc định, chỉ trang chủ bật bằng setAmbient(true) (mục 4.2).
 * - Lật thẻ do React đổi class; engine chỉ vẽ hạt đi kèm (flipBurst), không tự toggle class.
 * - Tắt chuyển động: data-tv-motion="off" trên <html>, prefers-reduced-motion, hoặc setMotion(false):
 *   không hạt, không nền động; lớp phủ vẫn hiện (không animation, do effects.css).
 * - Dừng vẽ khi tab ẩn; canvas giới hạn devicePixelRatio ≤ 2.
 */
import {
  AMBIENT,
  BURST,
  COMPLETE_ICON,
  PALETTE,
  SETS,
  SHAPE,
  isSetName,
  type EffectSet,
  type SetName,
  type Shape,
} from './data';
import { ICONS } from './icons';

const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(arr: T[]): T => arr[(Math.random() * arr.length) | 0]!;

interface Path {
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
}

interface Particle {
  shape: Shape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  life: number;
  max: number;
  size: number;
  rot: number;
  vr: number;
  alpha: number;
  color: string;
  glow: string;
  sway: number;
  phase: number;
  fade: boolean;
  delay?: number;
  grow?: number;
  len?: number;
  path?: Path;
  trail?: Shape;
  // đom đóm nền
  sp?: number;
  ax?: number;
  ay?: number;
}

type ParticleOpts = Partial<Omit<Particle, 'shape' | 'x' | 'y'>>;

interface Star {
  x: number;
  y: number;
  s: number;
  sp: number;
  ph: number;
}

function hexToRgba(hex: string, a: number): string {
  const h = String(hex).replace('#', '').trim();
  if (!/^[0-9a-f]{3,6}$/i.test(h)) return `rgba(255,230,128,${a})`;
  const n = parseInt(
    h.length === 3
      ? h
          .split('')
          .map((c) => c + c)
          .join('')
      : h,
    16,
  );
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function luminance(hex: string): number {
  const n = parseInt(String(hex).replace('#', '').trim(), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

/* ---------- Vẽ từng loại hạt (giữ đúng hình của bản mẫu) ---------- */
function drawShape(ctx: CanvasRenderingContext2D, p: Particle) {
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  const s = p.size;
  ctx.fillStyle = p.color;
  ctx.strokeStyle = p.color;
  switch (p.shape) {
    case 'star': {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? s : s * 0.32;
        const a = (i / 8) * TAU;
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'leaf': {
      ctx.beginPath();
      ctx.moveTo(0, -s);
      ctx.bezierCurveTo(s * 0.9, -s * 0.5, s * 0.7, s * 0.6, 0, s);
      ctx.bezierCurveTo(-s * 0.7, s * 0.6, -s * 0.9, -s * 0.5, 0, -s);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.18)';
      ctx.lineWidth = Math.max(0.6, s * 0.08);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.8);
      ctx.lineTo(0, s * 1.25);
      ctx.stroke();
      break;
    }
    case 'bubble': {
      ctx.lineWidth = Math.max(1, s * 0.14);
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha *= 0.7;
      ctx.beginPath();
      ctx.arc(-s * 0.35, -s * 0.35, s * 0.28, 0, TAU);
      ctx.fill();
      break;
    }
    case 'petal': {
      ctx.beginPath();
      ctx.moveTo(0, s);
      ctx.bezierCurveTo(-s * 1.1, s * 0.2, -s * 0.6, -s, -s * 0.12, -s * 0.8);
      ctx.lineTo(0, -s * 0.55);
      ctx.lineTo(s * 0.12, -s * 0.8);
      ctx.bezierCurveTo(s * 0.6, -s, s * 1.1, s * 0.2, 0, s);
      ctx.fill();
      break;
    }
    case 'flower': {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * s * 0.55, Math.sin(a) * s * 0.55, s * 0.5, 0, TAU);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,240,200,.95)';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.28, 0, TAU);
      ctx.fill();
      break;
    }
    case 'firefly': {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 3);
      g.addColorStop(0, p.color);
      g.addColorStop(0.25, p.glow);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, s * 3, 0, TAU);
      ctx.fill();
      break;
    }
    case 'ink': {
      ctx.beginPath();
      ctx.moveTo(0, -s * 1.3);
      ctx.bezierCurveTo(s * 0.9, -s * 0.2, s, s * 0.9, 0, s);
      ctx.bezierCurveTo(-s, s * 0.9, -s * 0.9, -s * 0.2, 0, -s * 1.3);
      ctx.fill();
      break;
    }
    case 'coin': {
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,80,0,.45)';
      ctx.lineWidth = Math.max(0.8, s * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.62, 0, TAU);
      ctx.stroke();
      break;
    }
    case 'candy': {
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.7, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-s, 0);
      ctx.lineTo(-s * 1.8, -s * 0.6);
      ctx.lineTo(-s * 1.8, s * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(s, 0);
      ctx.lineTo(s * 1.8, -s * 0.6);
      ctx.lineTo(s * 1.8, s * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.45)';
      ctx.beginPath();
      ctx.ellipse(-s * 0.3, -s * 0.25, s * 0.35, s * 0.18, 0, 0, TAU);
      ctx.fill();
      break;
    }
    case 'snow': {
      ctx.lineWidth = Math.max(1, s * 0.28);
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(-Math.cos(a) * s, -Math.sin(a) * s);
        ctx.lineTo(Math.cos(a) * s, Math.sin(a) * s);
        ctx.stroke();
      }
      break;
    }
    case 'lantern': {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, s * 2.4);
      g.addColorStop(0, hexToRgba(p.color, 0.45));
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, s * 2.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.75, s, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(60,40,20,.7)';
      ctx.fillRect(-s * 0.4, -s * 1.15, s * 0.8, s * 0.3);
      ctx.fillRect(-s * 0.4, s * 0.88, s * 0.8, s * 0.3);
      break;
    }
    case 'bat': {
      const flap = Math.sin((p.life || 0) * 10 + p.phase) * 0.35;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-s * 0.8, -s * (0.9 + flap), -s * 1.6, -s * 0.2);
      ctx.quadraticCurveTo(-s, -s * 0.1, -s * 0.9, s * 0.35);
      ctx.quadraticCurveTo(-s * 0.4, s * 0.1, 0, s * 0.45);
      ctx.quadraticCurveTo(s * 0.4, s * 0.1, s * 0.9, s * 0.35);
      ctx.quadraticCurveTo(s, -s * 0.1, s * 1.6, -s * 0.2);
      ctx.quadraticCurveTo(s * 0.8, -s * (0.9 + flap), 0, 0);
      ctx.fill();
      break;
    }
    case 'ring': {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, s, s * 0.45, 0, 0, TAU);
      ctx.stroke();
      break;
    }
    case 'confetti': {
      ctx.fillRect(-s, -s * 0.45, s * 2, s * 0.9);
      break;
    }
    case 'streak': {
      const len = p.len ?? 60;
      const ang = Math.atan2(p.vy, p.vx);
      ctx.rotate(-p.rot + ang);
      const g = ctx.createLinearGradient(-len, 0, 0, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, p.color);
      ctx.strokeStyle = g;
      ctx.lineWidth = s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(0, 0);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, s * 1.2, 0, TAU);
      ctx.fill();
      break;
    }
    default: {
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

interface BurstOpts {
  shape?: Shape;
  n?: number;
  speed?: number;
  gravity?: number;
  size?: [number, number];
  max?: number;
  sway?: number;
  drag?: number;
  angle?: number;
  spread?: number;
  jitter?: number;
  jitterY?: number;
  stagger?: number;
  delay?: number;
  color?: string;
}

export interface EffectsApi {
  readonly set: SetName;
  readonly effects: EffectSet;
  setSet(name: string): void;
  setMotion(on: boolean): void;
  /** Nền động: chỉ trang chủ bật (mục 4.2) */
  setAmbient(on: boolean): void;
  refresh(): void;
  /** Hạt đi kèm khi thẻ vừa lật (class .is-flipped do React đặt) */
  flipBurst(card: Element): void;
  correct(el: Element): void;
  wrong(el: Element): void;
  save(btn: Element, target?: Element | null): void;
  complete(o?: { title?: string; sub?: string }): void;
  streak(days: number, o?: { title?: string; sub?: string }): void;
  announce(o?: { title?: string; sub?: string }): void;
  destroy(): void;
}

export function createEffects(opts: { set?: string; motion?: boolean } = {}): EffectsApi {
  const container = document.body;
  const root = document.documentElement;
  let setName: SetName = opts.set && isSetName(opts.set) ? opts.set : 'basic';
  let motionOn = opts.motion !== false;
  let ambientOn = false;
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  const mkCanvas = (z: string) => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.className = 'tv-fx-canvas';
    Object.assign(c.style, {
      position: 'fixed',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: z,
    });
    return c;
  };
  const bg = mkCanvas('-1');
  const fx = mkCanvas('40');
  container.prepend(bg);
  container.append(fx);
  const bctx = bg.getContext('2d')!;
  const fctx = fx.getContext('2d')!;

  let W = 0;
  let H = 0;
  let particles: Particle[] = [];
  let ambient: Particle[] = [];
  let stars: Star[] = [];
  let raf = 0;
  let last = 0;
  let t = 0;
  let nextShoot = 6;
  let colors = { brand: '', strong: '', accent: '', ink: '', surface: '', dark: false };
  /** Lớp phủ đang mở: hạt không được vẽ đè lên khung (chỉ được vào vùng biểu tượng) */
  let openOverlay: { root: HTMLElement; box: HTMLElement; icon: Element | null } | null = null;
  let cs: CSSStyleDeclaration = getComputedStyle(root);

  const allowed = () =>
    motionOn && !(mq && mq.matches) && root.getAttribute('data-tv-motion') !== 'off';

  function readColors() {
    cs = getComputedStyle(root);
    const v = (n: string) => cs.getPropertyValue(n).trim() || '#888888';
    colors = {
      brand: v('--brand'),
      strong: v('--brand-strong'),
      accent: v('--accent'),
      ink: v('--ink'),
      surface: v('--surface-0'),
      dark: false,
    };
    colors.dark = luminance(colors.surface) < 0.25;
  }

  function resolveColor(spec: string): string {
    if (spec.startsWith('token:'))
      return cs.getPropertyValue('--' + spec.slice(6)).trim() || '#888888';
    if (spec.startsWith('mode:')) {
      const [d = '', l = ''] = spec.slice(5).split('|');
      const one = colors.dark ? d : l;
      return one.startsWith('#') ? one : cs.getPropertyValue('--' + one).trim() || '#888888';
    }
    return spec;
  }
  const palette = () => PALETTE[setName].map(resolveColor);

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(1, window.innerWidth);
    H = Math.max(1, window.innerHeight);
    for (const c of [bg, fx]) {
      c.width = W * dpr;
      c.height = H * dpr;
    }
    bctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedAmbient();
  }

  function point(el: Element, fx_ = 0.5, fy = 0.5) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width * fx_, y: r.top + r.height * fy, w: r.width, h: r.height };
  }

  function makeParticle(shape: Shape, x: number, y: number, o: ParticleOpts = {}): Particle {
    for (const k of Object.keys(o) as (keyof ParticleOpts)[]) if (o[k] === undefined) delete o[k];
    const col = o.color || pick(palette());
    return {
      shape,
      x,
      y,
      vx: 0,
      vy: 0,
      gravity: 0,
      drag: 0.985,
      life: 0,
      max: 1.2,
      size: 6,
      rot: rand(0, TAU),
      vr: rand(-2, 2),
      alpha: 1,
      glow: hexToRgba(col, 0.45),
      sway: 0,
      phase: rand(0, TAU),
      fade: true,
      ...o,
      color: col,
    };
  }

  /* ---------- Nền động (chỉ khi ambientOn) ---------- */
  function seedAmbient() {
    ambient = [];
    stars = [];
    if (!ambientOn || !allowed()) return;
    const kind = SETS[setName].background;
    const scale = Math.min(2, Math.max(0.5, (W * H) / 120000));
    const n = (base: number) => Math.round(base * scale);
    if (kind === 'stars') {
      // ≤ 36 sao (mục 4.3)
      for (let i = 0; i < Math.min(36, n(36)); i++)
        stars.push({
          x: rand(0, W),
          y: rand(0, H),
          s: rand(0.5, 1.7),
          sp: rand(0.6, 1.8),
          ph: rand(0, TAU),
        });
      return;
    }
    if (kind === 'fireflies') {
      for (let i = 0; i < Math.min(8, n(8)); i++)
        ambient.push(
          makeParticle('firefly', rand(0, W), rand(0, H), {
            size: rand(1.4, 2.4),
            fade: false,
            sp: rand(0.3, 0.8),
            ax: rand(20, 60),
            ay: rand(15, 45),
          }),
        );
      return;
    }
    const cfg = AMBIENT[kind];
    if (!cfg) return; // none, grid-paper, map-lines: nền tĩnh bằng CSS (.tv-page)
    // số hạt trong AMBIENT là giới hạn trên của đặc tả (mục 4.3, 5.x): không nhân lên theo kích thước
    for (let i = 0; i < Math.min(cfg.n, n(cfg.n)); i++) {
      const sp = rand(...cfg.speed);
      ambient.push(
        makeParticle(cfg.shape, rand(0, W), rand(0, H), {
          size: rand(...cfg.size),
          sway: rand(...cfg.sway),
          fade: false,
          alpha: cfg.alpha[colors.dark ? 1 : 0],
          vy: cfg.dir === 'down' ? sp : cfg.dir === 'up' ? -sp : rand(-4, 4),
          vx: cfg.dir === 'side' ? sp : cfg.drift ? rand(...cfg.drift) : 0,
          vr: cfg.noSpin ? 0 : rand(-1.5, 1.5),
          rot: cfg.noSpin ? 0 : rand(0, TAU),
        }),
      );
    }
  }

  function drawAmbient(dt: number) {
    bctx.clearRect(0, 0, W, H);
    const kind = SETS[setName].background;
    if (kind === 'stars' && stars.length) {
      const col = colors.dark ? colors.ink : colors.brand;
      for (const s of stars) {
        bctx.globalAlpha =
          (colors.dark ? 0.25 : 0.12) +
          (colors.dark ? 0.55 : 0.25) * Math.abs(Math.sin(t * s.sp + s.ph));
        bctx.fillStyle = col;
        bctx.beginPath();
        bctx.arc(s.x, s.y, s.s, 0, TAU);
        bctx.fill();
      }
      bctx.globalAlpha = 1;
      if (t > nextShoot) {
        // sao băng cách nhau 14–24s
        nextShoot = t + rand(14, 24);
        particles.push(
          makeParticle('streak', rand(0, W * 0.6), rand(0, H * 0.3), {
            vx: rand(260, 360),
            vy: rand(90, 150),
            size: 1.6,
            len: 70,
            max: 1.1,
            color: col,
            alpha: 0.8,
            rot: 0,
            vr: 0,
            drag: 1,
          }),
        );
      }
      return;
    }
    for (const p of ambient) {
      p.life += dt;
      if (kind === 'fireflies') {
        const glow = 0.25 + 0.6 * Math.max(0, Math.sin(t * 1.6 + p.phase * 3));
        const col = colors.dark ? colors.brand : colors.accent;
        drawShape(bctx, {
          ...p,
          x: p.x + Math.sin(t * (p.sp ?? 0.5) + p.phase) * (p.ax ?? 30),
          y: p.y + Math.cos(t * (p.sp ?? 0.5) * 0.8 + p.phase * 1.3) * (p.ay ?? 20),
          alpha: colors.dark ? glow : glow * 0.6,
          color: col,
          glow: hexToRgba(col, 0.35),
        });
        continue;
      }
      p.y += p.vy * dt;
      p.x += p.vx * dt + Math.sin(t * 0.9 + p.phase) * p.sway * dt;
      p.rot += p.vr * dt * 0.3;
      if (p.y > H + 20) {
        p.y = -20;
        p.x = rand(0, W);
      }
      if (p.y < -20) {
        p.y = H + 20;
        p.x = rand(0, W);
      }
      if (p.x > W + 30) {
        p.x = -30;
        p.y = rand(0, H);
      }
      drawShape(bctx, p);
    }
  }

  /* ---------- Vòng lặp vẽ: dừng khi tab ẩn ---------- */
  function frame(now: number) {
    raf = 0;
    if (document.hidden) {
      last = 0;
      return;
    }
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    t += dt;
    const ambientLive = ambientOn && allowed() && (ambient.length > 0 || stars.length > 0);
    if (ambientLive) drawAmbient(dt);
    else bctx.clearRect(0, 0, W, H);
    fctx.clearRect(0, 0, W, H);
    const spawned: Particle[] = [];
    const clips = overlayClips();
    particles = particles.filter((p) => {
      p.life += dt;
      if (p.delay) {
        p.delay -= dt;
        if (p.delay > 0) {
          p.life = 0;
          return true;
        }
        p.delay = 0;
      }
      if (p.path) {
        // bay theo đường cong (hiệu ứng nút Lưu)
        const k = Math.min(1, p.life / p.max);
        const e = 1 - Math.pow(1 - k, 3);
        const { x0, y0, cx, cy, x1, y1 } = p.path;
        p.x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1;
        p.y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
        if (Math.random() < 0.6)
          spawned.push(
            makeParticle(p.trail || 'dot', p.x, p.y, {
              size: rand(1, 2.2),
              max: 0.5,
              vx: rand(-15, 15),
              vy: rand(-15, 15),
              color: p.color,
            }),
          );
        if (k >= 1) {
          burst(p.x, p.y, { n: 5, speed: 60, size: [2, 4], max: 0.6 });
          return false;
        }
      } else {
        p.vx *= p.drag;
        p.vy = p.vy * p.drag + p.gravity * dt;
        p.x += p.vx * dt + (p.sway ? Math.sin(p.life * 3 + p.phase) * p.sway * dt : 0);
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        if (p.grow) p.size += p.grow * dt;
      }
      const k = p.life / p.max;
      if (p.fade) p.alpha = k < 0.15 ? k / 0.15 : 1 - Math.max(0, (k - 0.55) / 0.45);
      if (p.shape === 'firefly') p.alpha *= 0.75 + 0.25 * Math.sin(p.life * 9 + p.phase);
      if (clips) {
        // vòng sóng: nằm hẳn ngoài khung; hạt khác: ngoài khung hoặc trong vùng biểu tượng
        fctx.save();
        fctx.clip(p.shape === 'ring' ? clips.outsideBox : clips.outsideText, 'evenodd');
        drawShape(fctx, p);
        fctx.restore();
      } else drawShape(fctx, p);
      return p.life < p.max;
    });
    if (spawned.length) particles.push(...spawned);
    if (particles.length || ambientLive) raf = requestAnimationFrame(frame);
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(frame);
  };

  /* ---------- Bùng hạt ---------- */
  function burst(x: number, y: number, o: BurstOpts = {}) {
    const shape = o.shape || SHAPE[setName];
    const base = { ...(BURST[shape] || BURST.dot!), ...o };
    for (let i = 0; i < base.n; i++) {
      const a =
        base.angle != null
          ? base.angle + rand(-(base.spread ?? 0), base.spread ?? 0)
          : rand(0, TAU);
      const sp = rand(0.4, 1) * base.speed;
      particles.push(
        makeParticle(
          shape,
          x + rand(-(base.jitter || 0), base.jitter || 0),
          y + rand(-(base.jitterY || 0), base.jitterY || 0),
          {
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            gravity: base.gravity || 0,
            size: rand(...base.size),
            max: rand(0.7, 1) * base.max,
            sway: base.sway || 0,
            drag: base.drag || 0.97,
            delay: base.stagger ? rand(0, base.stagger) : base.delay || 0,
            color: base.color,
          },
        ),
      );
    }
    kick();
  }

  /** Mưa hạt từ trên xuống (hoặc từ dưới lên với hạt nhẹ như bọt, đèn lồng) */
  function shower(shape: Shape, count: number, up = false) {
    const size = (BURST[shape] || BURST.dot!).size;
    // Thông số theo đặc tả: lá rơi 60–140px/s; cánh hoa trôi ngang 30–80px/s; bọt dâng 180–320px/s
    const vyRange: [number, number] = up
      ? shape === 'bubble'
        ? [180, 320]
        : [60, 140]
      : shape === 'leaf'
        ? [60, 140]
        : [60, 130];
    const vxRange: [number, number] = shape === 'petal' ? [30, 80] : [-20, 50];
    for (let i = 0; i < count; i++) {
      particles.push(
        makeParticle(shape, rand(-W * 0.1, W), up ? H + rand(10, 40) : rand(-60, -10), {
          vy: up ? -rand(...vyRange) : rand(...vyRange),
          vx: rand(...vxRange),
          sway: rand(25, 55),
          size: rand(...size) * 1.15,
          max: rand(2.6, 3.8),
          delay: rand(0, 0.8),
          vr: up ? 0 : rand(-2, 2),
        }),
      );
    }
    kick();
  }

  function addClass(el: Element, cls: string, ms: number) {
    el.classList.remove(cls);
    void (el as HTMLElement).offsetWidth;
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), ms);
  }

  /* ---------- Lớp phủ ăn mừng: một lớp duy nhất, không chồng nhau ---------- */
  function overlay(iconKey: string, title: string, sub: string, extraClass = '') {
    container.querySelector(':scope > .tv-overlay')?.remove();
    const o = document.createElement('div');
    o.className = 'tv-overlay' + (extraClass ? ' ' + extraClass : '');
    o.setAttribute('role', 'status');
    o.style.position = 'fixed';
    const box = document.createElement('div');
    box.className = 'tv-overlay__box';
    // ICONS là SVG tĩnh của app (không có dữ liệu người dùng)
    box.innerHTML = ICONS[iconKey] || ICONS.check || '';
    const tt = document.createElement('div');
    tt.className = 'tv-overlay__title';
    tt.textContent = title;
    const st = document.createElement('div');
    st.className = 'tv-overlay__sub';
    st.textContent = sub;
    box.append(tt, st);
    o.append(box);
    const close = () => {
      o.classList.add('is-leaving');
      window.setTimeout(() => o.remove(), 330);
    };
    o.addEventListener('click', close);
    window.setTimeout(close, 2200);
    container.append(o);
    openOverlay = { root: o, box, icon: box.querySelector('svg') };
    return o;
  }
  const center = () => ({ x: W / 2, y: H / 2 });

  /** Vùng cắt cho hạt khi có lớp phủ (theo vị trí thật của khung, kể cả lúc đang phóng to) */
  function overlayClips(): { outsideBox: Path2D; outsideText: Path2D } | null {
    if (!openOverlay || !openOverlay.root.isConnected) {
      openOverlay = null;
      return null;
    }
    const b = openOverlay.box.getBoundingClientRect();
    const pad = 2;
    const outsideBox = new Path2D();
    outsideBox.rect(0, 0, W, H);
    outsideBox.rect(b.left - pad, b.top - pad, b.width + pad * 2, b.height + pad * 2);
    const outsideText = new Path2D(outsideBox);
    const ic = openOverlay.icon?.getBoundingClientRect();
    if (ic) outsideText.rect(b.left, b.top, b.width, ic.bottom - b.top);
    return { outsideBox, outsideText };
  }

  /** Tâm biểu tượng lúc đứng yên (bỏ qua transform của animation hiện ra) */
  function iconCenter(): { x: number; y: number } {
    const box = openOverlay?.box;
    const icon = openOverlay?.icon as SVGGraphicsElement | null | undefined;
    if (!box || !icon) return { x: W / 2, y: H / 2 - 40 };
    const pt = parseFloat(getComputedStyle(box).paddingTop) || 0;
    const ih = parseFloat(getComputedStyle(icon).height) || 112;
    return { x: box.offsetLeft + box.offsetWidth / 2, y: box.offsetTop + pt + ih / 2 };
  }

  /** Dấu tích vẽ bằng nét bút trên phần tử (bộ Giấy Kẻ Ô) */
  function drawCheck(el: Element) {
    const host = el as HTMLElement;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const s = document.createElement('span');
    s.className = 'tv-check';
    s.setAttribute('aria-hidden', 'true');
    s.innerHTML = '<svg viewBox="0 0 60 50"><path d="M6 28l16 14L54 8"/></svg>';
    host.appendChild(s);
    window.setTimeout(() => s.remove(), 1400);
  }

  const syncStaticPage = () => {
    // Nền tĩnh của theme (giấy ô ly, giấy da) cũng là "nền trang": chỉ khi trang bật nền
    root.classList.toggle('tv-page', ambientOn);
  };

  const api: EffectsApi = {
    get set() {
      return setName;
    },
    get effects() {
      return SETS[setName];
    },
    setSet(name) {
      const next = isSetName(name) ? name : 'basic';
      if (next === setName && W) return;
      setName = next;
      api.refresh();
    },
    setMotion(on) {
      if (motionOn === !!on) return;
      motionOn = !!on;
      api.refresh();
    },
    setAmbient(on) {
      if (ambientOn === on) return;
      ambientOn = on;
      syncStaticPage();
      seedAmbient();
      kick();
    },
    refresh() {
      readColors();
      particles = [];
      resize();
      kick();
    },

    flipBurst(card) {
      if (!allowed()) return;
      const p = point(card);
      const f = SETS[setName].flip;
      const shape = SHAPE[setName];
      if (f === 'stardust')
        burst(p.x, p.y, {
          shape: 'star',
          n: 12,
          speed: 120,
          jitter: p.w * 0.35,
          jitterY: p.h * 0.3,
          size: [1.5, 3.5],
          max: 0.9,
          drag: 0.94,
        });
      if (f === 'ripple')
        for (let i = 0; i < 3; i++)
          particles.push(
            makeParticle('ring', p.x, p.y, {
              size: 10,
              grow: 160 + i * 40,
              max: 0.9,
              delay: i * 0.12,
              color: colors.brand,
              vr: 0,
              rot: 0,
            }),
          );
      if (f === 'bloom') burst(p.x, p.y, { n: 6, speed: 140, max: 1, gravity: 40, drag: 0.95 });
      if (f === 'light-up')
        burst(p.x, p.y, { n: 5, speed: 70, max: 1.2, gravity: shape === 'candy' ? 120 : -30 });
      kick();
    },

    correct(el) {
      addClass(el, 'tv-fx-correct', 950);
      if (setName === 'basic') addClass(el, 'tv-fx-correct-pop', 450);
      if (!allowed()) return;
      const p = point(el);
      const c = SETS[setName].correct;
      if (c === 'shooting-star') {
        particles.push(
          makeParticle('streak', p.x - p.w * 0.6, p.y - p.h * 0.7, {
            vx: 520,
            vy: 210,
            size: 2.2,
            len: 90,
            max: 0.75,
            color: colors.accent,
            rot: 0,
            vr: 0,
            drag: 1,
          }),
        );
        burst(p.x + p.w * 0.25, p.y - p.h * 0.1);
      } else if (c === 'check-draw') {
        drawCheck(el);
        burst(p.x + p.w * 0.3, p.y - p.h * 0.2, { n: 5 });
      } else {
        burst(p.x, p.y - (setName === 'basic' ? p.h * 0.2 : 0));
      }
    },

    // Sai: chỉ chuyển động trên thẻ, không có hạt, ≤ 700ms (mục 4.3)
    wrong(el) {
      addClass(el, 'tv-fx-wrong-' + SETS[setName].wrong, 700);
    },

    save(btn, target) {
      if (SETS[setName].save === 'pulse' || !allowed()) {
        addClass(btn, 'tv-fx-pulse', 720);
        return;
      }
      const a = point(btn);
      const b = target ? point(target) : { x: a.x + 40, y: a.y - 110 };
      const shape = SHAPE[setName];
      particles.push(
        makeParticle(shape, a.x, a.y, {
          path: {
            x0: a.x,
            y0: a.y,
            cx: (a.x + b.x) / 2 + 30,
            cy: Math.min(a.y, b.y) - 70,
            x1: b.x,
            y1: b.y,
          },
          max: 0.75,
          size: shape === 'firefly' ? 2.6 : shape === 'snow' ? 4 : 6,
          trail: setName === 'starry' ? 'star' : 'dot',
          fade: false,
          alpha: 1,
        }),
      );
      addClass(btn, 'tv-fx-pulse', 720);
      kick();
    },

    complete(o = {}) {
      const c = SETS[setName].complete;
      const shape = SHAPE[setName];
      overlay(
        COMPLETE_ICON[c] || 'check',
        o.title || 'Xong buổi ôn hôm nay!',
        o.sub || '',
        c === 'stamp-10' ? 'tv-overlay--stamp' : '',
      );
      if (!allowed()) return;
      const { x: cx, y: cy } = center();
      // ≤ 30 hạt (mục 4.3)
      switch (c) {
        case 'starburst':
          burst(cx, cy, { shape: 'star', n: 30, speed: 340, size: [2, 6], max: 1.6, drag: 0.95 });
          break;
        case 'leaf-shower':
        case 'petal-shower':
        case 'candy-shower':
        case 'snow-shower':
        case 'flower-shower':
          // 24 lá, 28 cánh hoa, 26 kẹo / tuyết / hoa (mục 5.3–5.12, ≤ 30 hạt)
          shower(shape, c === 'leaf-shower' ? 24 : c === 'petal-shower' ? 28 : 26);
          break;
        case 'lantern-rise':
          shower('lantern', 14, true);
          break;
        case 'wave-sweep':
          shower('bubble', 20, true);
          for (let i = 0; i < 3; i++)
            particles.push(
              makeParticle('ring', cx, cy, {
                size: 20,
                grow: 420,
                max: 1.3,
                delay: i * 0.18,
                color: colors.brand,
                rot: 0,
                vr: 0,
              }),
            );
          break;
        case 'firefly-swarm':
          for (let i = 0; i < 20; i++) {
            const a = rand(0, TAU);
            const r = Math.max(W, cy * 2) * 0.55;
            particles.push(
              makeParticle('firefly', cx + Math.cos(a) * r, cy + Math.sin(a) * r, {
                vx: -Math.cos(a) * rand(140, 220),
                vy: -Math.sin(a) * rand(140, 220),
                drag: 0.965,
                size: rand(1.6, 2.8),
                max: rand(2, 2.8),
              }),
            );
          }
          break;
        case 'firework-soft':
          (
            [
              [0.3, 0.35, 0],
              [0.7, 0.3, 0.35],
              [0.5, 0.2, 0.7],
            ] as const
          ).forEach(([fx_, fy, d]) =>
            burst(W * fx_, cy * 2 * fy, {
              shape: 'flower',
              n: 10,
              speed: 160,
              gravity: 60,
              size: [3, 5],
              max: 1.4,
              delay: d,
            }),
          );
          break;
        case 'treasure':
          burst(cx, cy + 30, {
            shape: 'coin',
            n: 20,
            speed: 320,
            gravity: 420,
            angle: -Math.PI / 2,
            spread: 0.8,
            max: 1.5,
          });
          break;
        case 'stamp-10':
          burst(cx, cy - 20, { shape: 'ink', n: 6, speed: 120, max: 0.7, delay: 0.35 });
          break;
        default:
          burst(cx, cy - 40, {
            shape: 'confetti',
            n: 20,
            speed: 380,
            gravity: 420,
            size: [3, 5],
            max: 1.5,
            angle: -Math.PI / 2,
            spread: 1.1,
          });
      }
    },

    streak(days, o = {}) {
      overlay(
        SETS[setName].streak,
        o.title || `${days} ngày liên tiếp!`,
        o.sub || 'Giữ vững nhịp học mỗi ngày nhé.',
      );
      if (!allowed()) return;
      // vòng 16 hạt toả ra quanh biểu tượng, dừng trong vùng biểu tượng (không chạm tiêu đề)
      const { x: cx, y: cy } = iconCenter();
      const shape: Shape = SHAPE[setName] === 'dot' ? 'star' : SHAPE[setName];
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        particles.push(
          makeParticle(shape, cx, cy, {
            vx: Math.cos(a) * 185,
            vy: Math.sin(a) * 185,
            drag: 0.93,
            size: rand(3, 6),
            max: 1.4,
            color: setName === 'basic' ? colors.accent : undefined,
          }),
        );
      }
      kick();
    },

    announce(o = {}) {
      overlay(SETS[setName].streak, o.title || '', o.sub || '');
      if (allowed()) {
        const { x, y } = iconCenter();
        burst(x, y, { n: 10, speed: 160 });
      }
    },

    destroy() {
      cancelAnimationFrame(raf);
      raf = 0;
      bg.remove();
      fx.remove();
      root.classList.remove('tv-page');
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      mq?.removeEventListener?.('change', api.refresh);
    },
  };

  const onResize = () => resize();
  const onVis = () => {
    if (!document.hidden) kick();
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVis);
  mq?.addEventListener?.('change', api.refresh);

  readColors();
  resize();
  return api;
}
