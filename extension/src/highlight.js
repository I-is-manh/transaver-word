/**
 * Gạch chân từ đã lưu khi lướt web (docs/api-contract.md mục 8.4).
 *
 * - Danh sách từ do background tải về chrome.storage.local['tvHighlight'] (content script không gọi API).
 * - Dùng CSS Custom Highlight API nên KHÔNG sửa DOM của trang (không chèn thẻ span).
 * - Chỉ khi DỪNG chuột trên từ (~0,4 giây) mới hiện thẻ nhỏ: từ + nút "Hiện nghĩa" (tự kiểm tra, không hiện nghĩa ngay).
 *   Thẻ đứng yên tới khi bấm × (hoặc Esc / bấm ra ngoài thẻ); lướt chuột qua khi đọc thì không hiện.
 * - Bỏ qua ô nhập, contenteditable, <code>, <pre>, script/style, chính khung dịch của extension
 *   và toàn bộ web app Transaver (trang có <meta name="transaver-web-app">).
 * - Quét tối đa 5.000 nút văn bản mỗi trang.
 */
(() => {
  if (window.__transaverHighlightLoaded) return;
  window.__transaverHighlightLoaded = true;
  if (!globalThis.CSS || !CSS.highlights || typeof Highlight === 'undefined') return;
  // Không gạch chân trên chính web app Transaver (FE-25): so origin với WEB_APP_URL hoặc thẻ meta
  if (globalThis.TV_IS_WEB_APP ? globalThis.TV_IS_WEB_APP() : document.querySelector('meta[name="transaver-web-app"]'))
    return;

  const TV = globalThis.TV;
  const HL_KEY = 'tvHighlight';
  const HL_NAME = 'transaver-saved';
  const MAX_NODES = 5000;
  const SKIP_TAGS = new Set([
    'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CODE', 'PRE', 'KBD',
    'SAMP', 'SVG', 'MATH', 'CANVAS', 'IFRAME', 'TRANSAVER-WORD', 'TRANSAVER-WORD-HL',
  ]);

  let enabled = true;
  let words = [];
  let regex = null;
  let byText = new Map(); // normalized → word
  /** @type {{ range: Range, word: object }[]} */
  let matches = [];
  const nodeMatches = new WeakMap(); // Text → [{ start, end, word, range }]

  // Gạch chân nhẹ bằng màu accent của theme (không đổi màu chữ của trang). ::highlight nằm ở
  // document của trang nên không đọc được biến CSS của extension: lấy giá trị --accent từ một phần tử
  // dò ẩn trong shadow root có themes.css (sáng và tối), rồi ghi thành CSS.
  const style = document.createElement('style');
  style.id = 'transaver-word-highlight';
  let probe = null;
  let lastAppearance = 'system';

  function accentColors() {
    if (!probe) {
      const host = document.createElement('transaver-word-probe');
      host.style.cssText = 'all: initial; display: none;';
      const shadow = host.attachShadow({ mode: 'closed' });
      const css = document.createElement('style');
      const light = document.createElement('i');
      const dark = document.createElement('i');
      light.setAttribute('data-tv-mode', 'light');
      dark.setAttribute('data-tv-mode', 'dark');
      shadow.append(css, light, dark);
      document.documentElement.appendChild(host);
      probe = { css, light, dark, ready: TV.theme.css().then((t) => (css.textContent = t)) };
    }
    return probe.ready.then(() => TV.theme.get()).then((t) => {
      probe.light.setAttribute('data-tv-theme', t.theme);
      probe.dark.setAttribute('data-tv-theme', t.theme);
      const v = (el) => getComputedStyle(el).getPropertyValue('--accent').trim();
      return { light: v(probe.light), dark: v(probe.dark) };
    });
  }

  function highlightCss(appearance, c) {
    if (!c.light) return '';
    // Vệt highlight mảnh dưới từ (brand-v2 mục 6): gạch dưới dày màu --mark (accent 50%, tối 38%),
    // nằm sát dưới chân chữ nên không che chữ của trang
    const mark = (color, pct) => `color-mix(in oklab, ${color} ${pct}%, transparent)`;
    const base = `::highlight(${HL_NAME}) { text-decoration: underline 0.3em ${mark(c.light, 50)}; text-underline-offset: -0.12em; text-decoration-skip-ink: none; }`;
    const dark = `::highlight(${HL_NAME}) { text-decoration-color: ${mark(c.dark || c.light, 38)}; }`;
    if (appearance === 'light') return base;
    if (appearance === 'dark') return base + dark;
    return `${base} @media (prefers-color-scheme: dark) { ${dark} }`;
  }

  function renderHighlightCss() {
    if (!style.isConnected) return; // chỉ dò màu khi trang thật sự có từ được tô
    accentColors()
      .then((c) => (style.textContent = highlightCss(lastAppearance, c)))
      .catch(() => {});
  }

  TV.appearance.get().then((v) => {
    lastAppearance = v;
    renderHighlightCss();
  });
  TV.appearance.watch((v) => {
    lastAppearance = v;
    renderHighlightCss();
    if (card) TV.appearance.apply(card.root, v);
  });
  TV.theme.watch((t) => {
    renderHighlightCss();
    if (card) TV.theme.apply(card.root, t);
  });

  // ---------- dữ liệu ----------

  async function load() {
    const [settings, stored] = await Promise.all([TV.getSettings(), TV.storageGet('local', HL_KEY)]);
    if (!stored) return; // extension vừa tải lại: không gạch chân
    enabled = settings.highlight !== false;
    words = (stored[HL_KEY] && stored[HL_KEY].words) || [];
    buildRegex();
    scan();
  }

  function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildRegex() {
    byText = new Map();
    for (const w of words) {
      const key = String(w.normalized_text || w.text || '').toLowerCase().trim();
      if (key.length >= 2) byText.set(key, w);
    }
    if (!byText.size) {
      regex = null;
      return;
    }
    // Từ dài trước để cụm từ thắng từ đơn; khoảng trắng trong cụm khớp mọi khoảng trắng
    const parts = [...byText.keys()]
      .sort((a, b) => b.length - a.length)
      .map((k) => escapeRe(k).replace(/\s+/g, '\\s+'));
    regex = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${parts.join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
  }

  // ---------- quét trang ----------

  function shouldSkip(el) {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (SKIP_TAGS.has(e.tagName)) return true;
      if (e.isContentEditable) return true;
      if (e.getAttribute && e.getAttribute('aria-hidden') === 'true') return true;
    }
    return false;
  }

  function scan() {
    CSS.highlights.delete(HL_NAME);
    matches = [];
    if (!enabled || !regex || !document.body) return;
    if (!style.isConnected) {
      (document.head || document.documentElement).appendChild(style);
      renderHighlightCss();
    }

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.data || node.data.trim().length < 2) return NodeFilter.FILTER_REJECT;
        return shouldSkip(node.parentElement) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    const ranges = [];
    let count = 0;
    for (let node = walker.nextNode(); node && count < MAX_NODES; node = walker.nextNode()) {
      count++;
      regex.lastIndex = 0;
      const list = [];
      let m;
      while ((m = regex.exec(node.data))) {
        const key = m[0].toLowerCase().replace(/\s+/g, ' ');
        const word = byText.get(key);
        if (!word) continue;
        const range = document.createRange();
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        ranges.push(range);
        const item = { start: m.index, end: m.index + m[0].length, word, range };
        list.push(item);
        matches.push(item);
      }
      if (list.length) nodeMatches.set(node, list);
    }
    if (ranges.length) CSS.highlights.set(HL_NAME, new Highlight(...ranges));
  }

  let scanTimer = 0;
  function scheduleScan(delay = 1200) {
    clearTimeout(scanTimer);
    scanTimer = setTimeout(scan, delay);
  }

  const observer = new MutationObserver((records) => {
    if (!enabled || !regex) return;
    if (!TV.check()) return; // extension vừa tải lại: TV.onDead dọn dẹp
    // Bỏ qua thay đổi do chính extension (khung dịch, thẻ gợi ý)
    if (records.every((r) => r.target.closest && r.target.closest('transaver-word, transaver-word-hl'))) return;
    scheduleScan();
  });

  // ---------- thẻ "Bạn còn nhớ nghĩa?" ----------

  let card = null;
  let current = null; // match đang hiện thẻ
  let showTimer = 0;
  let pending = null; // match đang chờ đủ thời gian dừng chuột
  const SHOW_DELAY = 400; // dừng chuột trên từ bao lâu thì mới hiện thẻ

  function ensureCard() {
    if (card) return card;
    TV.theme.loadFonts(); // FontFace qua background (FE-26)
    const host = document.createElement('transaver-word-hl');
    host.style.cssText = 'all: initial; position: absolute; top: 0; left: 0; z-index: 2147483646;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const css = document.createElement('style');
    css.textContent = `
      :host { all: initial; }
      /* Màu từ themes.css theo data-tv-theme / data-tv-mode trên .root (contract mục 6.5) */
      .root { display: contents; }
      [hidden] { display: none !important; }
      /* Thẻ tự kiểm tra = mẩu cắt nhỏ (brand-v2): giấy --sheet, viền --rule, từ Fraunces */
      .card { position: absolute; width: 240px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px;
        font: 400 13px/18px var(--font-body); color: var(--ink); background: var(--sheet);
        border: 1px solid var(--rule); border-radius: 6px;
        box-shadow: 0 1px 0 var(--rule-2), 0 18px 30px -16px var(--shadow); }
      .head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .word { font: 600 18px/1.2 var(--font-display); }
      .close { align-self: auto; width: 24px; height: 24px; padding: 0; margin: -4px -6px 0 0; box-shadow: none;
        display: inline-flex; align-items: center; justify-content: center; font: 400 18px/1 var(--font-body);
        background: transparent; color: var(--ink-muted); border-radius: 6px; }
      .close:hover { background: var(--paper-2); color: var(--ink); }
      .ask { color: var(--ink-2); }
      .meaning { font-weight: 500; font-size: 14px; padding-top: 6px; border-top: 1px dashed var(--rule-2); }
      button { align-self: flex-start; height: 32px; padding: 0 12px; margin-bottom: 4px; font: 600 13px/1 var(--font-body);
        border: none; border-radius: 10px; background: var(--brand); color: var(--on-brand); cursor: pointer;
        box-shadow: 0 4px 0 var(--brand-strong); }
      button:hover { background: var(--brand); }
      button:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }`;
    const box = document.createElement('div');
    box.className = 'card';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Tự kiểm tra từ đã lưu');
    const word = document.createElement('div');
    word.className = 'word';
    const ask = document.createElement('div');
    ask.className = 'ask';
    ask.textContent = 'Bạn còn nhớ nghĩa?';
    const meaning = document.createElement('div');
    meaning.className = 'meaning';
    const reveal = document.createElement('button');
    reveal.type = 'button';
    reveal.textContent = 'Hiện nghĩa';
    reveal.addEventListener('click', () => {
      meaning.textContent = current?.word.meaning || 'Chưa có nghĩa. Mở Từ của tôi để chọn nghĩa.';
      meaning.hidden = false;
      reveal.hidden = true;
      ask.hidden = true;
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.textContent = '×';
    close.title = 'Đóng (Esc)';
    close.setAttribute('aria-label', 'Đóng');
    close.addEventListener('click', hideCard);
    const head = document.createElement('div');
    head.className = 'head';
    head.append(word, close);
    box.append(head, ask, meaning, reveal);
    const themeCss = document.createElement('style');
    const root = document.createElement('div');
    root.className = 'root';
    root.setAttribute('data-tv-theme', TV.theme.DEFAULT);
    root.append(box);
    host.style.visibility = 'hidden';
    TV.theme.css().then((text) => {
      themeCss.textContent = text;
      host.style.visibility = '';
    });
    shadow.append(themeCss, css, root);
    TV.appearance.get().then((v) => TV.appearance.apply(root, v));
    TV.theme.get().then((t) => TV.theme.apply(root, t));
    (document.body || document.documentElement).appendChild(host);
    card = { host, root, box, word, ask, meaning, reveal };
    return card;
  }

  function showCard(match) {
    const c = ensureCard();
    current = match;
    c.word.textContent = match.word.text;
    c.meaning.hidden = true;
    c.ask.hidden = false;
    c.reveal.hidden = false;
    const r = match.range.getBoundingClientRect();
    const left = Math.min(r.left + window.scrollX, window.scrollX + document.documentElement.clientWidth - 252);
    c.box.style.left = `${Math.max(window.scrollX + 6, left)}px`;
    c.box.style.top = `${r.bottom + window.scrollY + 6}px`;
    // Ẩn/hiện chính khung thẻ trong Shadow DOM: host có style `all: initial` nên thuộc tính hidden trên host không có tác dụng
    c.box.hidden = false;
  }

  function hideCard() {
    clearTimeout(showTimer);
    pending = null;
    if (card) card.box.hidden = true;
    current = null;
  }

  /** Chỉ hiện khi chuột dừng trên cùng một từ đủ SHOW_DELAY. */
  function scheduleShow(m) {
    if (pending === m) return;
    pending = m;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      if (pending === m) showCard(m);
      pending = null;
    }, SHOW_DELAY);
  }

  function matchAt(x, y) {
    let node = null;
    let offset = 0;
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      if (p) {
        node = p.offsetNode;
        offset = p.offset;
      }
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      if (r) {
        node = r.startContainer;
        offset = r.startOffset;
      }
    }
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    const list = nodeMatches.get(node);
    if (!list) return null;
    const m = list.find((it) => offset >= it.start && offset <= it.end);
    if (!m) return null;
    // caret có thể "dính" vào từ gần nhất: kiểm tra chuột thật sự nằm trên chữ
    const rect = m.range.getBoundingClientRect();
    if (x < rect.left - 2 || x > rect.right + 2 || y < rect.top - 2 || y > rect.bottom + 2) return null;
    return m;
  }

  // Listener trên trang gắn với life.signal để gỡ hết khi mất ngữ cảnh extension (FE-27)
  const life = new AbortController();
  let rafPending = false;
  window.addEventListener(
    'mousemove',
    (e) => {
      if (!enabled || !matches.length || rafPending) return;
      if (!TV.check()) return;
      if (card && e.composedPath().includes(card.host)) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        const m = matchAt(e.clientX, e.clientY);
        if (m) {
          if (m !== current) scheduleShow(m);
        } else {
          // Rời khỏi từ: chỉ hủy thẻ đang chờ; thẻ đang mở đứng yên tới khi bấm ×
          pending = null;
          clearTimeout(showTimer);
        }
      });
    },
    { passive: true, capture: true, signal: life.signal },
  );
  // Đóng thẻ: nút ×, nhấn Esc, hoặc bấm ra ngoài thẻ (thẻ bám theo từ khi cuộn trang)
  document.addEventListener(
    'mousedown',
    (e) => {
      if (card && !e.composedPath().includes(card.host)) hideCard();
    },
    { capture: true, signal: life.signal },
  );
  document.addEventListener('keydown', (e) => e.key === 'Escape' && hideCard(), {
    capture: true,
    signal: life.signal,
  });

  // ---------- khởi động ----------

  // Mất ngữ cảnh extension (tải lại / cập nhật khi tab còn mở): dừng quét, gỡ gạch chân, thẻ, listener
  TV.onDead(() => {
    life.abort();
    observer.disconnect();
    clearTimeout(scanTimer);
    clearTimeout(showTimer);
    enabled = false;
    matches = [];
    try {
      CSS.highlights.delete(HL_NAME);
    } catch (_) {
      // trình duyệt cũ: bỏ qua
    }
    style.remove();
    if (probe) probe.css.getRootNode().host?.remove();
    if (card) card.host.remove();
    card = null;
  });

  TV.onStorageChanged((changes, area) => {
    if (area === 'local' && changes[HL_KEY]) {
      words = (changes[HL_KEY].newValue && changes[HL_KEY].newValue.words) || [];
      buildRegex();
      scheduleScan(200);
    }
    if (area === 'sync' && changes[TV.SETTINGS_KEY]) {
      const next = (changes[TV.SETTINGS_KEY].newValue || {}).highlight !== false;
      if (next !== enabled) {
        enabled = next;
        if (!enabled) hideCard();
        scan();
      }
    }
  });

  load().then(() => {
    if (TV.alive() && document.body)
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
})();
