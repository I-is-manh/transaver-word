/**
 * Theme dùng chung cho popup, khung dịch, highlight và background (contract mục 6.5).
 * chrome.storage.local:
 *   tvTheme        theme đang hiển thị thực tế (theme dịp hoặc theme đã chọn)
 *   tvMotion       false = tắt hiệu ứng
 *   tvThemeChosen  settings.theme (chưa kết nối: "teal")
 *   tvSeasonal     settings.seasonal_theme (chưa kết nối: true)
 *   tvSeasons      lịch dịp từ GET /api/seasons, để tự tính lại lúc nửa đêm kể cả khi offline
 * Màu lấy từ themes/themes.css (bản copy của brand/themes/themes.css, không sửa tay) theo
 * data-tv-theme / data-tv-mode trên phần tử gốc.
 */
(function (root) {
  const KEYS = {
    theme: 'tvTheme',
    motion: 'tvMotion',
    chosen: 'tvThemeChosen',
    seasonal: 'tvSeasonal',
    seasons: 'tvSeasons',
  };
  const DEFAULT = 'teal';
  const valid = (v) => (typeof v === 'string' && /^[a-z][a-z-]{1,30}$/.test(v) ? v : DEFAULT);

  /** @returns {Promise<{ theme: string, motion: boolean }>} */
  async function get() {
    const v = await root.TV.storageGet('local', [KEYS.theme, KEYS.motion]);
    if (!v) return { theme: DEFAULT, motion: true };
    return { theme: valid(v[KEYS.theme]), motion: v[KEYS.motion] !== false };
  }

  function apply(el, s) {
    if (!el || !s) return;
    el.setAttribute('data-tv-theme', valid(s.theme));
    if (s.motion === false) el.setAttribute('data-tv-motion', 'off');
    else el.removeAttribute('data-tv-motion');
  }

  /** Gọi cb({ theme, motion }) khi theme hoặc motion đã lưu thay đổi. */
  function watch(cb) {
    root.TV.onStorageChanged((changes, area) => {
      if (area === 'local' && (changes[KEYS.theme] || changes[KEYS.motion])) get().then(cb);
    });
  }

  // Trang của extension (background, popup) đọc file trực tiếp. Content script KHÔNG fetch
  // chrome-extension:// (YouTube và nhiều trang chặn: "Unsafe attempt to load URL…", FE-26) mà xin
  // background qua tin nhắn; background giữ cache trong bộ nhớ.
  const isExtensionPage = typeof location !== 'undefined' && location.protocol === 'chrome-extension:';

  let cssPromise = null;
  const fetchText = (path) =>
    fetch(chrome.runtime.getURL(path))
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '');
  /** Nội dung themes.css + token "giấy" v2 (themes/notebook.css), để chèn vào shadow root. */
  function css() {
    if (!cssPromise)
      cssPromise = isExtensionPage
        ? Promise.all([fetchText('themes/themes.css'), fetchText('themes/notebook.css')]).then(
            ([themes, paper]) => `${themes}\n${paper}`,
          )
        : root.TV.send({ type: 'TV_THEME_CSS' }).then((res) => (res && res.ok ? res.data : ''));
    return cssPromise;
  }

  /**
   * Font thương hiệu cho content script (Shadow DOM dùng font của document). Không chèn
   * @font-face url(chrome-extension://…) vào trang (bị chặn, dính CSP font-src): xin background
   * bytes woff2 (base64) rồi tạo FontFace từ ArrayBuffer và document.fonts.add(). Chỉ subset latin +
   * vietnamese, một lần mỗi trang. Lỗi thì im lặng dùng font hệ thống.
   */
  const FONT_RANGES = {
    vietnamese:
      'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB',
    latin:
      'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
  };
  const FONT_FILES = [
    ['TW Body', 'BeVietnamPro-Regular.woff2', { weight: '400' }],
    ['TW Body', 'BeVietnamPro-Medium.woff2', { weight: '500' }],
    ['TW Body', 'BeVietnamPro-SemiBold.woff2', { weight: '600' }],
    ...Object.entries(FONT_RANGES).flatMap(([sub, unicodeRange]) => [
      ['TW Body', `BeVietnamPro-Bold-${sub}.woff2`, { weight: '700', unicodeRange }],
      ['TW Display', `Fraunces-${sub}.woff2`, { weight: '100 900', unicodeRange }],
    ]),
  ];
  const FONT_FLAG = '__transaverFontsLoading';
  function base64ToBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  function loadFonts() {
    if (isExtensionPage || typeof FontFace === 'undefined' || !document.fonts) return Promise.resolve();
    // một lần mỗi trang (content.js và highlight.js dùng chung)
    if (globalThis[FONT_FLAG]) return globalThis[FONT_FLAG];
    globalThis[FONT_FLAG] = Promise.all(
      FONT_FILES.map(([family, file, desc]) =>
        root.TV.send({ type: 'TV_FONT', file })
          .then((res) => {
            if (!res || !res.ok || !res.data) return;
            const face = new FontFace(family, base64ToBuffer(res.data), { style: 'normal', display: 'swap', ...desc });
            return face.load().then((f) => document.fonts.add(f));
          })
          .catch(() => {}),
      ),
    ).then(() => {});
    return globalThis[FONT_FLAG];
  }

  /** Background: đọc file trong gói extension (themes/*.css, fonts/*.woff2), cache trong bộ nhớ */
  const fileCache = new Map();
  function readPackageFile(path, kind) {
    const key = `${kind}:${path}`;
    if (!fileCache.has(key))
      fileCache.set(
        key,
        fetch(chrome.runtime.getURL(path)).then((r) => {
          if (!r.ok) throw new Error(`Không đọc được ${path}`);
          return kind === 'text' ? r.text() : r.arrayBuffer();
        }).catch((e) => {
          fileCache.delete(key);
          throw e;
        }),
      );
    return fileCache.get(key);
  }
  /** Background: woff2 → base64 để gửi qua tin nhắn (chỉ file trong fonts/, tên an toàn) */
  async function fontBase64(file) {
    if (!/^[A-Za-z0-9-]+\.woff2$/.test(String(file))) throw new Error('Tên font không hợp lệ.');
    const buf = await readPackageFile(`fonts/${file}`, 'binary');
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  /** Background: themes.css + notebook.css */
  function themeCssText() {
    return Promise.all([readPackageFile('themes/themes.css', 'text'), readPackageFile('themes/notebook.css', 'text')]).then(
      ([themes, paper]) => `${themes}\n${paper}`,
    );
  }

  // ---------- theme dịp: cùng logic brand/themes/seasonal.js, lịch dạng GET /api/seasons ----------

  const pad = (n) => String(n).padStart(2, '0');
  /** Ngày hôm nay YYYY-MM-DD theo giờ máy */
  function localToday(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /** Dịp chứa ngày `date` (gồm cả hai đầu); chồng ngày thì dịp bắt đầu muộn hơn thắng. */
  function activeSeason(date, events) {
    let hit = null;
    for (const e of events || [])
      if (e && e.starts_on <= date && date <= e.ends_on && (!hit || e.starts_on > hit.starts_on)) hit = e;
    return hit;
  }

  /** Theme đang áp dụng: theme dịp nếu bật và đang trong dịp, ngược lại theme đã chọn. */
  function resolve({ chosen, seasonal, events, date }) {
    if (seasonal !== false) {
      const e = activeSeason(date || localToday(), events);
      if (e) return valid(e.theme);
    }
    return valid(chosen);
  }

  /** Mili-giây tới ngay sau nửa đêm kế tiếp theo giờ máy */
  function nextMidnight(now = new Date()) {
    return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5).getTime();
  }

  // Bộ hiệu ứng của từng theme (themes.json → themes[].effects). Extension chỉ dùng hiệu ứng Lưu.
  const EFFECT_SET = { 'teal': 'basic', 'sea': 'basic', 'mist': 'basic', 'starry': 'starry', 'autumn': 'autumn', 'ocean': 'ocean', 'sakura': 'sakura', 'firefly': 'firefly', 'grid': 'grid', 'map': 'map', 'halloween': 'halloween', 'teachers-day': 'teachers', 'christmas': 'christmas', 'tet': 'tet', 'mid-autumn': 'midautumn' };
  const effectSet = (theme) => EFFECT_SET[theme] || 'basic';
  // Hạt bay vào icon extension khi Lưu (theme-system mục 5.x, cột "Lưu"); basic chỉ có vòng sáng
  const SAVE_SHAPE = {
    starry: 'star', autumn: 'leaf', ocean: 'bubble', sakura: 'petal', firefly: 'firefly', grid: 'ink',
    map: 'coin', halloween: 'candy', teachers: 'flower', christmas: 'snow', tet: 'flower', midautumn: 'lantern',
  };

  root.TV = root.TV || {};
  root.TV.theme = { KEYS, DEFAULT, valid, get, apply, watch, css, loadFonts, fontBase64, themeCssText, localToday, activeSeason, resolve, nextMidnight, effectSet, SAVE_SHAPE };
})(globalThis);
