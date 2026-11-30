/**
 * Cầu nối web app → extension: extension không có form đăng nhập riêng.
 * Chạy trên trang localhost (mọi cổng) nhưng chỉ hoạt động khi trang có
 * <meta name="transaver-web-app">. Đọc token đăng nhập của web app (localStorage 'tv.auth.token')
 * và báo cho background; web đăng xuất thì extension cũng ngắt kết nối.
 */
(() => {
  if (window.__transaverBridgeLoaded) return;
  window.__transaverBridgeLoaded = true;
  if (!document.querySelector('meta[name="transaver-web-app"]')) return;

  // Gọi background qua TV.send (src/config.js): extension vừa tải lại thì trả null, không ném lỗi.
  // Mất ngữ cảnh thì dừng hẳn: gỡ listener và bộ hẹn giờ (FE-27).
  const TV = globalThis.TV;
  const life = new AbortController();
  let timer = 0;
  TV.onDead(() => {
    life.abort();
    clearInterval(timer);
  });

  const TOKEN_KEY = 'tv.auth.token';
  let last;

  function read() {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch (_) {
      return null;
    }
  }

  function sync() {
    const token = read();
    if (token === last) return;
    last = token;
    TV.send({ type: 'TV_WEB_TOKEN', token, origin: location.origin });
  }

  // Giao diện sáng/tối của web (contract mục 6.4). Đang "xem với tư cách" người khác thì bỏ qua.
  const APPEARANCE_KEY = 'tv.appearance';
  let lastAppearance;
  function syncAppearance() {
    let appearance = null;
    let impersonating = false;
    try {
      appearance = localStorage.getItem(APPEARANCE_KEY);
      impersonating = localStorage.getItem('tv.auth.originalToken') !== null;
    } catch (_) {
      return;
    }
    if (impersonating || !appearance || appearance === lastAppearance) return;
    lastAppearance = appearance;
    TV.send({ type: 'TV_WEB_APPEARANCE', appearance, origin: location.origin });
  }

  // Theme + hiệu ứng của web (contract mục 6.5): web lưu theme thực tế vào 'tv.theme', 'tv.motion'
  const THEME_KEY = 'tv.theme';
  const MOTION_KEY = 'tv.motion';
  let lastTheme;
  function readTheme() {
    try {
      if (localStorage.getItem('tv.auth.originalToken') !== null) return null; // đang impersonate
      const theme = localStorage.getItem(THEME_KEY);
      if (!theme) return null;
      return { theme, motion: localStorage.getItem(MOTION_KEY) !== 'off' };
    } catch (_) {
      return null;
    }
  }
  function syncTheme() {
    const t = readTheme();
    if (!t) return;
    const sig = t.theme + '|' + t.motion;
    if (sig === lastTheme) return;
    lastTheme = sig;
    TV.send({ type: 'TV_WEB_THEME', theme: t.theme, motion: t.motion, origin: location.origin });
  }

  sync();
  // Lần đầu chỉ ghi nhớ giá trị hiện tại (giá trị server do background lấy), chỉ báo khi web đổi
  try {
    lastAppearance = localStorage.getItem(APPEARANCE_KEY);
  } catch (_) {
    lastAppearance = null;
  }
  // Web app phát sự kiện khi đăng nhập/đăng xuất / đổi giao diện; tab khác thì nghe 'storage'; thêm kiểm tra định kỳ.
  const on = { signal: life.signal };
  window.addEventListener('tv:auth-changed', sync, on);
  window.addEventListener('tv:appearance-changed', syncAppearance, on);
  {
    const t = readTheme();
    lastTheme = t ? t.theme + '|' + t.motion : undefined;
  }
  window.addEventListener('tv:theme-changed', syncTheme, on);
  window.addEventListener('storage', (e) => {
    if (e.key === TOKEN_KEY) sync();
    if (e.key === APPEARANCE_KEY) syncAppearance();
    if (e.key === THEME_KEY || e.key === MOTION_KEY) syncTheme();
  }, on);
  timer = setInterval(() => {
    if (!TV.check()) return;
    sync();
    syncAppearance();
    syncTheme();
  }, 3000);
})();
