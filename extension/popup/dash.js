/**
 * Tổng quan hôm nay trong popup (brand-v2 mục 6): số từ đến hạn có vệt highlight, mục tiêu ngày dạng
 * mép trang (PageProgress thu nhỏ), chuỗi ngày + điểm, vài từ vừa lưu dạng dòng sổ, nút "Mở web để ôn".
 * Dữ liệu do background lấy (TV_DASHBOARD, chỉ đọc). Chưa kết nối tài khoản thì ẩn.
 */
(async () => {
  const TV = globalThis.TV;
  const $ = (id) => document.getElementById(id);
  const dash = $('dash');

  function h(tag, attrs = {}, children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    if (typeof children === 'string') el.textContent = children;
    else if (Array.isArray(children)) el.append(...children);
    return el;
  }

  const fmt = (n) => new Intl.NumberFormat('vi-VN').format(n);

  function longDate() {
    const s = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function domainOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  async function openWeb(path) {
    const stored = (await chrome.storage.local.get('tvWebOrigin')).tvWebOrigin;
    chrome.tabs.create({ url: `${stored || globalThis.TV_CONFIG.WEB_APP_URL}${path}` });
    window.close();
  }

  function render(data) {
    if (!data || !data.summary) {
      dash.hidden = true;
      return;
    }
    const s = data.summary;
    const t = s.today;
    $('dashDate').textContent = longDate();

    // Tiêu đề: số từ đến hạn có vệt highlight
    const title = $('dashTitle');
    if (t.goal_met) title.replaceChildren('Đã ', h('span', { class: 'hl' }, 'xong mục tiêu'), ' hôm nay.');
    else if (s.due_today > 0) title.replaceChildren(h('span', { class: 'hl' }, `${fmt(s.due_today)} từ`), ' đang đợi bạn gặp lại.');
    else if (s.new_available_today > 0)
      title.replaceChildren(h('span', { class: 'hl' }, `${fmt(s.new_available_today)} từ mới`), ' đang chờ bạn.');
    else title.replaceChildren('Hôm nay ', h('span', { class: 'hl' }, 'không còn từ'), ' nào cần ôn.');

    $('dashStreak').replaceChildren(TV.icon('streak', 16), `${fmt(s.streak.current)} ngày`);
    $('dashPoints').replaceChildren(TV.icon('xp', 16), `${fmt(s.streak.points_balance ?? 0)} điểm`);

    // Mục tiêu ngày: cùng cách tính với trang chủ web
    const newLeft = Math.max(0, Math.min(s.new_available_today, t.goal_new_words - t.new_words_learned));
    const done = t.reviews_count;
    const total = done + t.due_remaining + newLeft;
    $('goalText').textContent = `${done} / ${total} thẻ`;
    const bars = Math.max(1, Math.min(total, 25));
    const on = total <= 0 ? bars : Math.round((Math.min(done, total) / total) * bars);
    const pages = $('goalPages');
    pages.setAttribute('aria-valuemin', '0');
    pages.setAttribute('aria-valuemax', String(Math.max(total, 1)));
    pages.setAttribute('aria-valuenow', String(Math.min(done, Math.max(total, 1))));
    pages.replaceChildren(...Array.from({ length: bars }, (_, i) => h('i', i < on ? { class: 'on' } : {})));

    // Từ vừa lưu
    const list = $('recentList');
    list.replaceChildren(
      ...data.words.slice(0, 3).map((w) => {
        const host = domainOf(w.latest_context && w.latest_context.page_url);
        return h('li', {}, [
          h('span', { class: 'lang' }, String(w.source_lang || '').split('-')[0]),
          h('div', { class: 'recent-body' }, [
            h('span', { class: 'recent-word', lang: w.source_lang || '' }, w.text),
            h('span', { class: 'recent-meaning' }, [w.meaning || 'Chưa chọn nghĩa', host ? ` · ${host}` : ''].join('')),
          ]),
        ]);
      }),
    );
    $('recentBox').hidden = data.words.length === 0;

    const btn = $('openReview');
    const canStart = s.due_today + s.new_available_today > 0 || t.due_remaining > 0;
    btn.replaceChildren(TV.icon('review', 18), canStart ? 'Mở web để ôn' : 'Mở Transaver Word');
    btn.onclick = () => openWeb(canStart ? '/review' : '/');
    dash.hidden = false;
  }

  async function load() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'TV_DASHBOARD' });
      render(res && res.ok ? res.data : null);
    } catch {
      render(null);
    }
  }

  // Đăng nhập / đăng xuất trên web trong lúc popup mở
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'tvAuth' in changes) load();
  });
  load();
})();
