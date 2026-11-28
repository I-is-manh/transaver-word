/**
 * Content script: bôi đen → hiện icon và bắt đầu dịch → bấm icon để mở khung.
 * Toàn bộ giao diện nằm trong Shadow DOM để CSS của trang web không làm vỡ giao diện.
 */
(() => {
  if (window.__transaverLoaded) return;
  window.__transaverLoaded = true;
  // Không bắt sự kiện dịch trên chính web app Transaver (FE-25).
  if (globalThis.TV_IS_WEB_APP && globalThis.TV_IS_WEB_APP()) return;

  const TV = globalThis.TV;
  const ICON_WIDTH = 32;
  const ICON_HEIGHT = 40;
  const PANEL_WIDTH = 340;
  const GAP = 6;

  let settings;
  let ui = null;
  let selectedText = '';
  let anchor = null; // vị trí vùng chọn, toạ độ theo trang
  let lastDetected = null;
  let requestSeq = 0;
  let selectionTimer;
  let translationRequest = null;
  let selectionContext = null; // { sentence, word_offset, word_length } của lần bôi đen hiện tại
  let canSave = false; // false sau khi đổi chiều dịch (câu ngữ cảnh không còn khớp)
  const MAX_SAVE_LENGTH = 100;

  TV.getSettings().then((s) => {
    settings ??= s;
  });

  // Mọi listener trên trang gắn với life.signal: mất ngữ cảnh extension (vừa tải lại / cập nhật) thì
  // abort một lần là gỡ hết (FE-27)
  const life = new AbortController();
  const RELOAD_HINT = 'Extension vừa được cập nhật, hãy tải lại trang (F5).';

  TV.onDead((reason) => {
    life.abort();
    clearTimeout(selectionTimer);
    translationRequest = null;
    if (!ui) return;
    // Khung dịch đang mở: giữ khung, báo tải lại trang ngay và khóa nút Lưu; bấm × hoặc bấm ra ngoài
    // thì gỡ hẳn. Khung đang đóng: gỡ ngay.
    if (!ui.panel.hidden) {
      ui.save.disabled = true;
      ui.save.title = RELOAD_HINT;
      if (reason !== 'panel') showSaveMessage('error', RELOAD_HINT);
      const host = ui.host;
      const removeHost = (e) => {
        if (e && e.composedPath && e.composedPath().includes(host) && e.type !== 'click') return;
        host.remove();
        document.removeEventListener('mousedown', removeHost, true);
      };
      ui.close.addEventListener('click', removeHost);
      document.addEventListener('mousedown', removeHost, true);
      return;
    }
    ui.host.remove();
    ui = null;
  });

  TV.onStorageChanged((changes, area) => {
    if (area !== 'sync' || !changes[TV.SETTINGS_KEY]) return;
    settings = TV.normalizeSettings(changes[TV.SETTINGS_KEY].newValue);
    if (ui) syncSelects();
  });

  // ---------- Giao diện (tạo lười, chỉ khi cần) ----------

  function ensureUI() {
    if (ui) return ui;

    const host = document.createElement('transaver-word');
    host.style.cssText =
      'all: initial; position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 2147483647;';
    const shadow = host.attachShadow({ mode: 'closed' });

    // Dựng DOM bằng code thay vì innerHTML: các trang bật Trusted Types (Gmail, YouTube…) chặn innerHTML.
    const style = document.createElement('style');
    style.textContent = STYLES;

    ensureFonts();

    const icon = h('button', { class: 'tv-icon', type: 'button', title: 'Dịch với Transaver', 'aria-label': 'Dịch với Transaver', hidden: '' }, [
      h('span', { class: 'tv-mark', 'aria-hidden': 'true' }, [
        h('span', { class: 'tv-mark-line' }),
        h('span', { class: 'tv-mark-hl' }),
        h('span', { class: 'tv-mark-line' }),
      ]),
    ]);

    const src = h('select', { class: 'tv-lang tv-src', 'aria-label': 'Ngôn ngữ nguồn' });
    const swap = h('button', { class: 'tv-btn', type: 'button', title: 'Đổi chiều dịch', 'aria-label': 'Đổi chiều dịch' }, [TV.icon('swap')]);
    const tgt = h('select', { class: 'tv-lang tv-tgt', 'aria-label': 'Ngôn ngữ đích' });
    const close = h('button', { class: 'tv-btn tv-close', type: 'button', title: 'Đóng (Esc)', 'aria-label': 'Đóng' }, [TV.icon('close')]);
    const sourceMark = h('span', { class: 'tv-fav', 'aria-hidden': 'true' });
    const sourceHost = h('span', { class: 'tv-host' });
    const source = h('div', { class: 'tv-hw' });
    const pronounce = h('button', { class: 'tv-btn tv-say', type: 'button', title: 'Phát âm', 'aria-label': 'Phát âm' }, [TV.icon('audio')]);
    const quote = h('q', { class: 'tv-quote', hidden: '' });
    const result = h('div', { class: 'tv-result', 'aria-live': 'polite' });
    const detected = h('span', { class: 'tv-detected' });
    const speak = h('button', { class: 'tv-btn', type: 'button', title: 'Đọc bản dịch', 'aria-label': 'Đọc bản dịch' }, [TV.icon('audio')]);
    const copy = h('button', { class: 'tv-btn', type: 'button', title: 'Sao chép bản dịch', 'aria-label': 'Sao chép bản dịch' }, [TV.icon('copy')]);
    const save = h('button', { class: 'tv-save', type: 'button', title: 'Lưu từ này để ôn (Transaver Word)' }, [TV.icon('save', 16), h('span', {}, 'Lưu')]);
    const saveArea = h('div', { class: 'tv-save-area', 'aria-live': 'polite', hidden: '' });

    // Khung dịch = một mẩu cắt từ web (Clipping): dòng nguồn (nút × ở góc phải), từ gốc Fraunces,
    // câu gốc, bản dịch dưới đường gạch đứt (FE-24.1: bỏ ruy băng góc phải)
    const panel = h('div', { class: 'tv-panel', role: 'dialog', 'aria-label': 'Kết quả dịch', hidden: '' }, [
      h('div', { class: 'tv-srcline' }, [sourceMark, sourceHost, close]),
      h('div', { class: 'tv-head' }, [source, pronounce]),
      quote,
      h('div', { class: 'tv-gloss' }, [result]),
      h('div', { class: 'tv-langs' }, [src, swap, tgt]),
      h('div', { class: 'tv-footer' }, [detected, h('span', { class: 'tv-actions' }, [speak, copy, save])]),
      saveArea,
    ]);

    // Theme (contract mục 6.5): themes.css chèn vào shadow root; ẩn tới khi nạp xong để không nháy màu
    const themeStyle = document.createElement('style');
    const root = h('div', { class: 'tv-root' }, [icon, panel]);
    host.style.visibility = 'hidden';
    TV.theme.css().then((text) => {
      themeStyle.textContent = text;
      host.style.visibility = '';
    });
    shadow.append(themeStyle, style, root);

    ui = { host, root, icon, panel, src, tgt, swap, close, source, sourceMark, sourceHost, pronounce, quote, result, detected, speak, copy, save, saveArea, lastTranslation: '' };

    TV.fillSelect(ui.src, { includeAuto: true, compact: true });
    TV.fillSelect(ui.tgt, { includeAuto: false, compact: true });
    syncSelects();

    // Giữ vùng bôi đen khi bấm icon.
    icon.addEventListener('mousedown', (e) => e.preventDefault());
    icon.addEventListener('click', (e) => {
      e.stopPropagation();
      openPanel();
    });

    ui.src.addEventListener('change', async () => {
      settings = await TV.saveSettings({ sourceLang: ui.src.value });
      runTranslate();
    });
    ui.tgt.addEventListener('change', async () => {
      settings = await TV.saveSettings({ targetLang: ui.tgt.value });
      runTranslate();
    });
    ui.swap.addEventListener('click', swapLanguages);
    ui.close.addEventListener('click', hideOverlay);
    ui.speak.addEventListener('click', speakTranslation);
    ui.pronounce.addEventListener('click', pronounceSource);
    ui.copy.addEventListener('click', copyTranslation);
    ui.save.addEventListener('click', saveWord);

    // Sáng/tối và theme theo lựa chọn của người dùng; đổi ngay khi lựa chọn đổi
    root.setAttribute('data-tv-theme', TV.theme.DEFAULT);
    TV.appearance.get().then((v) => TV.appearance.apply(root, v));
    TV.appearance.watch((v) => TV.appearance.apply(root, v));
    TV.theme.get().then((t) => TV.theme.apply(root, t));
    TV.theme.watch((t) => TV.theme.apply(root, t));

    (document.body || document.documentElement).appendChild(host);
    return ui;
  }

  function syncSelects() {
    ui.src.value = settings.sourceLang;
    ui.tgt.value = settings.targetLang;
    // Nếu mã đã lưu không có trong danh sách thì quay về mặc định.
    if (ui.src.value !== settings.sourceLang) ui.src.value = TV.AUTO;
    if (ui.tgt.value !== settings.targetLang) ui.tgt.value = TV.DEFAULT_SETTINGS.targetLang;
  }

  function isOurs(event) {
    return !!ui && event.composedPath().includes(ui.host);
  }

  function isEditing(node) {
    const element = node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
    return element?.isContentEditable || element?.matches?.('input, textarea, select');
  }

  // ---------- Bắt sự kiện bôi đen ----------

  const listen = { capture: true, signal: life.signal };
  document.addEventListener(
    'mouseup',
    (e) => {
      if (e.button !== 0 || !e.isTrusted || isOurs(e) || e.composedPath().some(isEditing)) return;
      if (!TV.check()) return;
      // Đợi trình duyệt cập nhật vùng chọn xong.
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(() => handleSelection(e), 0);
    },
    listen,
  );

  document.addEventListener(
    'mousedown',
    (e) => {
      if (isOurs(e)) return;
      hideOverlay();
    },
    listen,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') hideOverlay();
    },
    listen,
  );

  window.addEventListener('resize', hideOverlay, { signal: life.signal });

  function handleSelection(mouseEvent) {
    if (!settings || life.signal.aborted) return;
    const sel = window.getSelection();
    if (!sel?.rangeCount || isEditing(sel.anchorNode) || isEditing(sel.focusNode)) return;
    const text = sel.toString().trim();
    if (!text) return;

    const range = sel.getRangeAt(0);
    const rects = range.getClientRects();
    let rect = rects[rects.length - 1] || range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      rect = {
        left: mouseEvent.clientX,
        right: mouseEvent.clientX,
        top: mouseEvent.clientY,
        bottom: mouseEvent.clientY,
      };
    }

    hideOverlay();
    selectedText = text;
    lastDetected = null;
    selectionContext = TV.captureContext ? TV.captureContext(sel, text) : null;
    canSave = true;
    anchor = {
      left: rect.left + window.scrollX,
      right: rect.right + window.scrollX,
      top: rect.top + window.scrollY,
      bottom: rect.bottom + window.scrollY,
    };
    showIcon();
    if (text.length <= TV.MAX_TEXT_LENGTH) getTranslationRequest();
  }

  // ---------- Khung dịch ----------

  function showIcon() {
    ensureUI();
    const maxLeft = window.scrollX + document.documentElement.clientWidth - ICON_WIDTH - GAP;
    const left = Math.min(anchor.right + GAP, maxLeft);
    const spaceBelow = window.scrollY + window.innerHeight - anchor.bottom;
    const top = spaceBelow >= ICON_HEIGHT + GAP ? anchor.bottom + GAP : anchor.top - ICON_HEIGHT - GAP;
    ui.icon.style.left = `${Math.max(window.scrollX + GAP, left)}px`;
    ui.icon.style.top = `${Math.max(window.scrollY + GAP, top)}px`;
    ui.icon.hidden = false;
  }

  function hideOverlay() {
    clearTimeout(selectionTimer);
    translationRequest = null;
    if (!ui) return;
    ui.icon.hidden = true;
    ui.panel.hidden = true;
    requestSeq++; // huỷ kết quả của yêu cầu đang chạy
  }

  function openPanel() {
    if (!ui || ui.icon.hidden) return;
    ui.icon.hidden = true;
    syncSelects();
    renderSource();
    ui.panel.hidden = false;
    resetSave();
    runTranslate();
  }

  function positionPanel() {
    const viewportW = document.documentElement.clientWidth;
    const viewportH = window.innerHeight;
    const width = Math.min(PANEL_WIDTH, viewportW - GAP * 2);
    ui.panel.style.width = `${width}px`;

    let left = anchor.left;
    const maxLeft = window.scrollX + viewportW - width - GAP;
    left = Math.max(window.scrollX + GAP, Math.min(left, maxLeft));

    const height = ui.panel.offsetHeight;
    let top = anchor.bottom + GAP;
    const spaceBelow = window.scrollY + viewportH - top;
    const spaceAbove = anchor.top - window.scrollY;
    if (spaceBelow < height + GAP && spaceAbove > spaceBelow) {
      top = anchor.top - height - GAP;
    }

    ui.panel.style.left = `${left}px`;
    ui.panel.style.top = `${top}px`;
  }

  /** Cùng đoạn chọn và cặp ngôn ngữ dùng chung kết quả hoặc request đang chạy. */
  function getTranslationRequest() {
    const text = selectedText;
    const { sourceLang, targetLang } = settings;
    if (translationRequest?.text === text && translationRequest.sourceLang === sourceLang &&
        translationRequest.targetLang === targetLang) {
      return translationRequest;
    }

    const request = { text, sourceLang, targetLang, response: undefined };
    request.promise = TV.send({ type: 'TV_TRANSLATE', text, sourceLang, targetLang }, 'panel')
      .then((response) => {
        request.response = response;
        return response;
      });
    translationRequest = request;
    return request;
  }

  async function runTranslate() {
    if (!ui || ui.panel.hidden) return;
    const seq = ++requestSeq;
    const { sourceLang } = settings;
    ui.lastTranslation = '';
    ui.detected.textContent = '';
    if (sourceLang === TV.AUTO) lastDetected = null;

    if (selectedText.length > TV.MAX_TEXT_LENGTH) {
      setResult('error', `Đoạn đã chọn quá dài (tối đa ${TV.MAX_TEXT_LENGTH} ký tự).`);
      return;
    }

    const request = getTranslationRequest();
    let response = request.response;
    if (response === undefined) {
      setResult('loading', 'Đang dịch…');
      response = await request.promise;
    }
    if (seq !== requestSeq || !ui) return;
    if (!response && !TV.alive()) {
      setResult('error', RELOAD_HINT);
      return;
    }

    if (!response || !response.ok) {
      setResult('error', response?.error || 'Dịch thất bại.');
      return;
    }

    const { translation, detectedLang } = response.data;
    ui.lastTranslation = decodeEntities(translation);
    if (sourceLang === TV.AUTO && detectedLang) {
      lastDetected = detectedLang;
      ui.detected.textContent = `Phát hiện: ${TV.langName(detectedLang)}`;
    }
    ui.source.setAttribute('lang', sourceLangForSave() || '');
    setResult('ok', ui.lastTranslation);
  }

  function setResult(state, text) {
    ui.result.dataset.state = state;
    ui.result.textContent = text;
    const ok = state === 'ok';
    ui.copy.disabled = !ok;
    ui.speak.disabled = !ok;
    if (!ui.save.classList.contains('is-saved')) updateSaveButton();
    positionPanel();
  }

  // ---------- Lưu từ (docs/api-contract.md mục 3.4) ----------

  function sourceLangForSave() {
    if (settings.sourceLang !== TV.AUTO) return settings.sourceLang;
    if (!lastDetected) return null;
    const found = TV.findLang(lastDetected);
    return found ? found.code : String(lastDetected).split('-')[0];
  }

  function saveBlockReason() {
    if (!canSave) return 'Đổi chiều dịch rồi thì không lưu được. Bôi đen lại từ trên trang để lưu.';
    if (selectedText.length > MAX_SAVE_LENGTH)
      return `Chỉ lưu được từ hoặc cụm từ ngắn (tối đa ${MAX_SAVE_LENGTH} ký tự).`;
    if (ui.result.dataset.state === 'loading') return 'Đang dịch…';
    if (!sourceLangForSave()) return 'Chưa nhận diện được ngôn ngữ. Hãy chọn ngôn ngữ nguồn.';
    return null;
  }

  function updateSaveButton() {
    const reason = saveBlockReason();
    ui.save.disabled = !!reason;
    ui.save.title = reason || 'Lưu từ này để ôn (Transaver Word)';
  }

  function resetSave() {
    ui.save.classList.remove('is-saved', 'tv-fx-pulse');
    ui.save.replaceChildren(TV.icon('save', 16), h('span', {}, 'Lưu'));
    ui.saveArea.hidden = true;
    ui.saveArea.replaceChildren();
    updateSaveButton();
  }

  function showSaveMessage(kind, text, extra) {
    ui.saveArea.hidden = false;
    ui.saveArea.replaceChildren(h('p', { class: `tv-save-msg is-${kind}` }, text), ...(extra || []));
    positionPanel();
  }

  async function saveWord() {
    if (saveBlockReason() || ui.save.classList.contains('is-saved')) return;
    const ctx = selectionContext || { sentence: selectedText, word_offset: 0, word_length: selectedText.length };
    const payload = {
      text: selectedText,
      source_lang: sourceLangForSave(),
      target_lang: settings.targetLang,
      sentence: ctx.sentence || selectedText,
      word_offset: ctx.word_offset,
      word_length: ctx.word_length,
      page_title: document.title || null,
      page_url: location.href,
      translation: ui.result.dataset.state === 'ok' ? ui.lastTranslation : null,
    };
    ui.save.disabled = true;
    ui.save.replaceChildren(h('span', {}, 'Đang lưu…'));
    let res = await TV.send({ type: 'TV_SAVE_WORD', payload }, 'panel');
    if (!res && !TV.alive()) {
      // Tab cũ sau khi extension tải lại: không ném lỗi, báo người dùng tải lại trang
      ui.save.replaceChildren(TV.icon('save', 16), h('span', {}, 'Lưu'));
      ui.save.disabled = true;
      showSaveMessage('error', RELOAD_HINT);
      return;
    }
    if (!res?.ok) {
      ui.save.replaceChildren(TV.icon('save', 16), h('span', {}, 'Lưu lại'));
      updateSaveButton();
      const hint =
        res?.status === 401
          ? 'Bạn chưa đăng nhập. Mở trang Transaver Word và đăng nhập ở đó, rồi bấm Lưu lại.'
          : res?.error || 'Không lưu được. Bấm Lưu lại để thử lần nữa.';
      showSaveMessage('error', hint);
      return;
    }
    const data = res.data;
    ui.save.classList.add('is-saved');
    ui.save.replaceChildren(TV.icon('check', 16), h('span', {}, 'Đã lưu'));
    ui.save.disabled = true;
    ui.save.title = 'Đã lưu vào Từ của tôi';
    pulse(ui.save);
    saveFly(ui.save);
    renderSaved(data);
  }

  /**
   * Hiệu ứng Lưu theo theme: một hạt bay theo đường cong bậc 2 vào góc icon extension, 750ms,
   * ease-out bậc 3 (theme-system mục 5.2 "star-trail" và các bộ khác). Tắt khi motion = false
   * hoặc giảm chuyển động; theme bộ basic chỉ có vòng sáng (pulse).
   */
  async function saveFly(btn) {
    const t = await TV.theme.get();
    if (!t.motion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const shape = TV.theme.SAVE_SHAPE[TV.theme.effectSet(t.theme)];
    if (!shape || !ui) return;
    const r = btn.getBoundingClientRect();
    const x0 = r.left + r.width / 2;
    const y0 = r.top + r.height / 2;
    const x1 = window.innerWidth - 28;
    const y1 = 10;
    const cx = (x0 + x1) / 2 + 30;
    const cy = Math.min(y0, y1) - 70;
    const frames = [];
    for (let i = 0; i <= 12; i++) {
      const k = i / 12;
      const e = 1 - Math.pow(1 - k, 3);
      const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1;
      const y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1;
      frames.push({ transform: `translate(${x}px, ${y}px) scale(${1 - 0.35 * k})`, opacity: k > 0.85 ? (1 - k) / 0.15 : 1 });
    }
    const el = h('span', { class: `tv-fly tv-fly--${shape}`, 'aria-hidden': 'true' });
    ui.root.append(el);
    const anim = el.animate(frames, { duration: 750, easing: 'linear', fill: 'forwards' });
    anim.onfinish = () => el.remove();
    anim.oncancel = () => el.remove();
  }

  function pulse(el) {
    el.classList.remove('tv-fx-pulse');
    void el.offsetWidth;
    el.classList.add('tv-fx-pulse');
  }

  /** Sau khi lưu: chỉ báo đã lưu và nghĩa đã lưu (không bắt chọn nghĩa). */
  function renderSaved(data) {
    const { word, context, word_created, context_created } = data;
    const status = word_created
      ? 'Đã lưu vào Từ của tôi.'
      : context_created
        ? 'Từ này đã có, đã thêm câu mới.'
        : 'Từ và câu này đã có trong sổ từ.';
    const extra = [];
    const meaning = (context && context.meaning) || (word && word.meaning);
    if (meaning) extra.push(h('p', { class: 'tv-save-label' }, `Nghĩa: ${meaning}`));
    (data.new_achievements || []).forEach((a) =>
      extra.push(h('p', { class: 'tv-save-msg is-reward' }, `Huy hiệu mới: ${a.name}`)),
    );
    showSaveMessage('ok', status, extra);
  }

  async function swapLanguages() {
    let newTarget = settings.sourceLang;
    if (newTarget === TV.AUTO) {
      const found = lastDetected && TV.findLang(lastDetected);
      if (!found) return; // chưa biết ngôn ngữ nguồn thì không đổi được
      newTarget = found.code;
    }
    settings = await TV.saveSettings({ sourceLang: settings.targetLang, targetLang: newTarget });
    syncSelects();

    // Đổi chiều thì dịch bản dịch hiện tại ngược lại.
    if (ui.lastTranslation) {
      selectedText = ui.lastTranslation;
      canSave = false; // câu gốc không còn chứa đoạn văn này
      renderSource();
    }
    resetSave();
    runTranslate();
  }

  /** Hiển thị nguồn trang, đoạn được chọn và câu ngữ cảnh. */
  function renderSource() {
    const host = location.hostname.replace(/^www\./, '');
    ui.sourceMark.textContent = host.charAt(0);
    ui.sourceMark.hidden = !host;
    ui.sourceHost.textContent = host || document.title || '';
    ui.source.textContent = selectedText;
    ui.source.classList.toggle('is-long', selectedText.length > 40);
    ui.source.setAttribute('lang', sourceLangForSave() || '');
    const sentence = canSave ? selectionContext?.sentence ?? '' : '';
    ui.quote.hidden = !sentence || sentence.trim() === selectedText.trim();
    ui.quote.textContent = ui.quote.hidden ? '' : sentence;
  }

  /** Phát âm từ gốc bằng giọng đọc của máy theo ngôn ngữ nguồn */
  function pronounceSource() {
    if (!selectedText || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(selectedText);
    const lang = sourceLangForSave();
    if (lang) u.lang = lang;
    u.rate = 0.9;
    try {
      speechSynthesis.speak(u);
    } catch (_) {
      // trang chặn giọng đọc: bỏ qua
    }
  }

  function speakTranslation() {
    if (!ui.lastTranslation || !('speechSynthesis' in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(ui.lastTranslation);
    u.lang = settings.targetLang;
    speechSynthesis.speak(u);
  }

  async function copyTranslation() {
    if (!ui.lastTranslation) return;
    let ok = true;
    try {
      await navigator.clipboard.writeText(ui.lastTranslation);
    } catch (_) {
      ok = false;
    }
    ui.copy.replaceChildren(TV.icon(ok ? 'check' : 'copy'));
    ui.copy.classList.toggle('is-done', ok);
    ui.copy.title = ok ? 'Đã sao chép' : 'Trang này không cho sao chép';
    setTimeout(() => {
      if (!ui) return;
      ui.copy.replaceChildren(TV.icon('copy'));
      ui.copy.classList.remove('is-done');
      ui.copy.title = 'Sao chép bản dịch';
    }, 1500);
  }

  /** MyMemory đôi khi trả về HTML entity như &#39; hay &quot;. Giải mã thủ công, không dùng innerHTML. */
  const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  function decodeEntities(str) {
    return String(str).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, code) => {
      if (code[0] === '#') {
        const n = code[1].toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
      }
      return NAMED_ENTITIES[code.toLowerCase()] ?? m;
    });
  }

  /** Tạo phần tử: h('div', { class: 'x' }, [con] | 'chữ'). */
  function h(tag, attrs = {}, children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (typeof children === 'string') el.textContent = children;
    else if (Array.isArray(children)) el.append(...children);
    return el;
  }

  // ---------- Font thương hiệu ----------

  /** Font nạp bằng FontFace qua background (TV.theme.loadFonts, FE-26); lỗi thì dùng font hệ thống */
  function ensureFonts() {
    TV.theme.loadFonts();
  }

  // ---------- Giao diện: màu theo theme (themes.css), không viết mã màu ở đây ----------

  const STYLES = `
    :host { all: initial; }
    /* Màu lấy từ themes.css + notebook.css (chèn vào shadow root) theo data-tv-theme / data-tv-mode trên
       .tv-root. display: contents để không đổi bố cục; biến CSS vẫn kế thừa xuống icon và khung dịch. */
    .tv-root { display: contents; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }

    .tv-icon {
      position: absolute;
      width: ${ICON_WIDTH}px; height: ${ICON_HEIGHT}px;
      display: flex; align-items: flex-start; justify-content: center;
      margin: 0; padding: 2px 0 0;
      border: none; border-radius: 6px;
      background: transparent;
      cursor: pointer;
      filter: drop-shadow(0 6px 8px var(--shadow));
    }
    .tv-mark {
      width: 30px; height: 36px;
      display: flex; flex-direction: column; gap: 3px;
      padding: 8px 7px 0;
      background: var(--brand); border-radius: 4px 4px 0 0;
      clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%);
    }
    .tv-mark-line { height: 2px; border-radius: 1px; background: var(--on-brand); }
    .tv-mark-line:last-child { width: 80%; }
    .tv-mark-hl { height: 5px; width: 72%; border-radius: 3px; background: var(--accent); }
    .tv-icon:hover .tv-mark { background: var(--brand-strong); }

    /* ---- Khung dịch = mẩu cắt từ web (Clipping) ---- */
    .tv-panel {
      position: absolute;
      display: flex; flex-direction: column; gap: 10px;
      font: 400 14px/20px var(--font-body);
      color: var(--ink);
      background: var(--sheet);
      border: 1px solid var(--rule);
      border-radius: 6px;
      box-shadow: 0 1px 0 var(--rule-2), 0 22px 36px -18px var(--shadow);
      padding: 14px 16px 14px;
      animation: tv-pop .14s ease-out;
      -webkit-font-smoothing: antialiased;
    }

    .tv-srcline {
      display: flex; align-items: center; gap: 8px; min-width: 0;
      font: 400 12.5px/18px var(--font-body); color: var(--ink-3);
    }
    .tv-host { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tv-fav {
      flex: none; width: 18px; height: 18px; border-radius: 4px;
      display: grid; place-items: center;
      font: 700 10px/1 var(--font-body); text-transform: uppercase;
      background: var(--ink-2); color: var(--surface-1);
    }
    .tv-close { margin: -6px -8px -6px 0; }

    .tv-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .tv-hw {
      flex: 1; min-width: 0;
      font: 600 22px/1.2 var(--font-display); letter-spacing: -0.01em;
      overflow-wrap: anywhere;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
    }
    .tv-hw.is-long { font-size: 16px; line-height: 22px; font-weight: 500; -webkit-line-clamp: 3; }

    .tv-quote {
      display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
      font: 400 15px/1.5 var(--font-display); color: var(--ink);
      quotes: none; overflow-wrap: anywhere;
    }
    .tv-gloss { padding-top: 10px; border-top: 1px dashed var(--rule-2); }
    .tv-result {
      font: 500 16px/23px var(--font-body);
      white-space: pre-wrap; word-break: break-word;
      max-height: 220px; overflow-y: auto;
    }
    .tv-result[data-state="loading"] { font-weight: 400; font-size: 14px; color: var(--ink-2); }
    .tv-result[data-state="error"] { font-weight: 400; font-size: 13px; line-height: 18px; color: var(--danger); }

    .tv-langs { display: flex; align-items: center; gap: 4px; }
    .tv-lang {
      flex: 1; min-width: 0; height: 32px;
      font: 500 13px/18px var(--font-body); color: var(--ink);
      background-color: var(--paper); border: 1px solid var(--line-strong); border-radius: 8px;
      padding: 0 26px 0 8px; cursor: pointer;
      appearance: none; -webkit-appearance: none;
      background-image:
        linear-gradient(45deg, transparent 50%, var(--ink-muted) 50%),
        linear-gradient(135deg, var(--ink-muted) 50%, transparent 50%);
      background-position: right 14px center, right 10px center;
      background-size: 4px 4px, 4px 4px;
      background-repeat: no-repeat;
      text-overflow: ellipsis; white-space: nowrap;
    }

    .tv-btn {
      flex: none;
      width: 32px; height: 32px;
      display: inline-flex; align-items: center; justify-content: center;
      padding: 0; margin: 0;
      background: transparent; color: var(--ink-2);
      border: none; border-radius: 8px; cursor: pointer;
    }
    .tv-btn:hover:not(:disabled) { background: var(--paper-2); color: var(--ink); }
    .tv-btn:disabled { opacity: .35; cursor: default; }
    .tv-btn.is-done { color: var(--brand); }
    .tv-say { color: var(--brand); border: 1px solid var(--rule); background: var(--sheet); }
    .tv-say:hover:not(:disabled) { background: var(--brand-tint); color: var(--brand); }

    .tv-icon:focus-visible, .tv-btn:focus-visible, .tv-lang:focus-visible {
      outline: 2px solid var(--brand); outline-offset: 2px;
    }

    .tv-footer {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      font: 400 12px/16px var(--font-body); color: var(--ink-3);
    }
    .tv-actions { display: flex; align-items: center; gap: 2px; }

    /* Nút Lưu = nút chính bóng đặc */
    .tv-save {
      display: inline-flex; align-items: center; gap: 6px;
      height: 34px; padding: 0 14px; margin: 0 0 4px 6px;
      font: 600 13px/1 var(--font-body);
      background: var(--brand); color: var(--on-brand);
      border: none; border-radius: 10px; cursor: pointer;
      box-shadow: 0 4px 0 var(--brand-strong);
      transition: transform .18s var(--spring), box-shadow .18s;
    }
    .tv-save:hover:not(:disabled) { transform: translateY(-2px); box-shadow: 0 6px 0 var(--brand-strong); }
    .tv-save:active:not(:disabled) { transform: translateY(3px); box-shadow: 0 1px 0 var(--brand-strong); }
    .tv-save:disabled { opacity: .5; cursor: default; }
    .tv-save.is-saved { opacity: 1; background: var(--brand-tint); color: var(--brand-strong); box-shadow: 0 4px 0 var(--rule-2); }
    .tv-save:focus-visible { outline: 2px solid var(--brand); outline-offset: 2px; }
    .tv-fx-pulse { animation: tv-pulse 700ms cubic-bezier(0.2, 0.7, 0.2, 1); }
    @keyframes tv-pulse {
      0% { box-shadow: 0 4px 0 var(--rule-2), 0 0 0 0 color-mix(in srgb, var(--brand) 55%, transparent); }
      100% { box-shadow: 0 4px 0 var(--rule-2), 0 0 0 14px color-mix(in srgb, var(--brand) 0%, transparent); }
    }

    .tv-save-area { display: flex; flex-direction: column; gap: 6px; padding-top: 10px; border-top: 1px dashed var(--rule-2); }
    .tv-save-msg, .tv-save-label, .tv-save-note { margin: 0; font: 400 13px/18px var(--font-body); }
    .tv-save-msg.is-ok { color: var(--brand-strong); font-weight: 600; }
    .tv-save-msg.is-error, .tv-save-note.is-error { color: var(--danger); }
    .tv-save-msg.is-reward { color: var(--ink); font-weight: 600; }
    .tv-save-label { color: var(--ink-2); }
    .tv-save-note.is-ok { color: var(--brand-strong); }

    @keyframes tv-pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: scale(1); } }

    /* Hạt bay khi Lưu (theo theme): màu lấy từ token của theme */
    .tv-fly {
      position: fixed; top: -6px; left: -6px; width: 12px; height: 12px;
      pointer-events: none; z-index: 2; background: var(--brand);
    }
    .tv-fly--star { background: var(--accent); clip-path: polygon(50% 0, 62% 38%, 100% 50%, 62% 62%, 50% 100%, 38% 62%, 0 50%, 38% 38%); }
    .tv-fly--leaf { border-radius: 0 100% 0 100%; background: var(--accent); }
    .tv-fly--bubble { border-radius: 50%; background: transparent; border: 2px solid var(--brand); }
    .tv-fly--petal { border-radius: 100% 0 100% 50%; background: var(--brand); }
    .tv-fly--firefly { border-radius: 50%; background: var(--accent); box-shadow: 0 0 10px 4px color-mix(in srgb, var(--accent) 55%, transparent); }
    .tv-fly--ink { border-radius: 50% 50% 50% 0; background: var(--brand); }
    .tv-fly--coin { border-radius: 50%; background: var(--accent); box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--accent-strong) 60%, transparent); }
    .tv-fly--candy { width: 14px; height: 10px; border-radius: 50%; background: var(--accent); }
    .tv-fly--flower { border-radius: 50%; background: var(--brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 70%, transparent); }
    .tv-fly--snow { width: 10px; height: 10px; border-radius: 50%; background: var(--surface-1); box-shadow: 0 0 0 1.5px var(--line-strong); }
    .tv-fly--lantern { width: 10px; height: 13px; border-radius: 45%; background: var(--accent); box-shadow: 0 0 10px 3px color-mix(in srgb, var(--accent) 50%, transparent); }
    @media (prefers-reduced-motion: reduce) {
      .tv-panel, .tv-fx-pulse { animation: none; }
      .tv-save { transition: none; }
      .tv-save:hover:not(:disabled), .tv-save:active:not(:disabled) { transform: none; }
    }
    /* Công tắc "Hiệu ứng" tắt (contract mục 6.5): không chuyển động, không nhấc nút */
    .tv-root[data-tv-motion="off"] .tv-panel,
    .tv-root[data-tv-motion="off"] .tv-fx-pulse { animation: none; }
    .tv-root[data-tv-motion="off"] .tv-save { transition: none; }
    .tv-root[data-tv-motion="off"] .tv-save:hover:not(:disabled),
    .tv-root[data-tv-motion="off"] .tv-save:active:not(:disabled) { transform: none; }
  `;
})();
