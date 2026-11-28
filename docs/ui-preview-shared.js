/* Dùng chung cho docs/ui-preview-home-v3..v5.html: icon, bộ chọn theme, dòng báo dịp, hiệu ứng nền.
   Mở thẳng một theme: ?theme=tet&mode=dark */
(function () {
  const ICONS = {
    streak: '<path d="M12 3c1 4 5 5.5 5 10.5a5 5 0 0 1-10 0c0-3 2-4 2.5-6.5 1.5 1.5 1.5 3 1.5 4 1.5-1.5 1.5-5 1-8Z"/>',
    gift: '<rect x="3.5" y="9" width="17" height="11.5" rx="1.5"/><path d="M3 9h18M12 9v11.5"/><path d="M12 9c-2-4-6-4-6-1.5S10 9 12 9c2 0 6-.5 6-1.5S14 5 12 9Z" stroke="#D7263D"/>',
    xp: '<path d="m12 3 1.8 7.2L21 12l-7.2 1.8L12 21l-1.8-7.2L3 12l7.2-1.8Z"/>',
    review: '<rect x="8.5" y="3.5" width="12" height="15" rx="2"/><path d="M5 6.5V19a2 2 0 0 0 2 2h8.5"/>',
    audio: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4Z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>',
    saved: '<path d="M7 3.5h10A1.5 1.5 0 0 1 18.5 5v15.5L12 16l-6.5 4.5V5A1.5 1.5 0 0 1 7 3.5Z"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    hard: '<path d="M12 8v5M12 16.5v.01"/><circle cx="12" cy="12" r="9"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    season: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18"/>',
  };
  const THEMES = [['teal','Teal Mực'],['sea','Biển Đêm'],['mist','Sương Sớm'],['grid','Giấy Kẻ Ô'],['ocean','Đại Dương'],['autumn','Mùa Thu'],['sakura','Anh Đào'],['firefly','Đom Đóm'],['starry','Đêm Sao'],['map','Bản Đồ Cổ'],['tet','Tết (dịp)'],['mid-autumn','Trung Thu (dịp)'],['halloween','Halloween (dịp)'],['teachers-day','Nhà giáo 20/11 (dịp)'],['christmas','Giáng sinh (dịp)']];
  const SEASON = {
    tet: ['Tết Nguyên Đán', 'tới hết mùng 6', 'Năm mới, sổ từ mới.'],
    'mid-autumn': ['Tết Trung Thu', 'tới hết 16/8 âm lịch', 'Rước đèn, rước thêm vài từ mới.'],
    halloween: ['Halloween', 'tới hết 01/11', 'Từ khó cũng chỉ là con ma giấy.'],
    'teachers-day': ['Ngày Nhà giáo Việt Nam', 'tới hết 21/11', 'Tri ân những người đã dạy ta chữ đầu tiên.'],
    christmas: ['Giáng sinh', 'tới hết 26/12', 'Mỗi buổi ôn là một món quà cho chính mình.'],
  };
  /* hiệu ứng nền nhẹ theo theme-system mục 5 (≤ 12 hạt, chỉ ở trang chủ) */
  const FX = {
    christmas: { n: 12, shape: 'dot', colors: { light: ['#9DBFD6'], dark: ['#FFFFFF'] }, r: [2, 4.5], v: [10, 22], a: .55 },
    tet: { n: 6, shape: 'flower', colors: ['#F2B705', '#F48FB1', '#D7263D'], r: [3.5, 6], v: [12, 22], a: .45 },
    'teachers-day': { n: 7, shape: 'petal', colors: ['#F48FB1', '#F9C74F', '#FFFFFF'], r: [3, 5], v: [10, 18], a: .5 },
    'mid-autumn': { n: 7, shape: 'glow', colors: ['#F28C28', '#F7C948'], r: [2.5, 4], v: [-8, -4], a: .6 },
    halloween: { n: 8, shape: 'dot', colors: ['#F28C28', '#8B5CF6'], r: [2, 3.5], v: [8, 14], a: .45 },
    sakura: { n: 8, shape: 'petal', colors: ['#F4A7B9', '#F9C6D3'], r: [3, 5], v: [10, 18], a: .55 },
    autumn: { n: 7, shape: 'petal', colors: ['#D9822B', '#B5462F', '#E3B23C'], r: [3.5, 6], v: [12, 20], a: .5 },
    firefly: { n: 9, shape: 'glow', colors: ['#E6F25A'], r: [1.8, 3], v: [-5, 5], a: .7 },
    starry: { n: 12, shape: 'twinkle', colors: { light: ['#B9A44C'], dark: ['#F5E6A8', '#FFFFFF'] }, r: [1, 2.2], v: [0, 0], a: .6 },
    ocean: { n: 8, shape: 'bubble', colors: { light: ['#4F9DC2'], dark: ['#8FD3F4'] }, r: [2.5, 5], v: [-16, -8], a: .45 },
  };

  const H = document.documentElement, q = new URLSearchParams(location.search);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function boot() {
    const sprite = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    sprite.setAttribute('aria-hidden', 'true'); sprite.style.cssText = 'position:absolute;width:0;height:0';
    sprite.innerHTML = Object.entries(ICONS).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join('');
    document.body.prepend(sprite);

    const cv = document.createElement('canvas'); cv.id = 'tv-fx'; cv.setAttribute('aria-hidden', 'true'); document.body.prepend(cv);
    const cx = cv.getContext('2d'); let parts = [], raf = 0, last = 0, cfg = null;

    const slot = document.querySelector('[data-season-slot]');
    const dock = document.createElement('div'); dock.className = 'tv-dock';
    dock.innerHTML = '<label for="tv-th">Theme</label><select id="tv-th">' + THEMES.map(([id, n]) => `<option value="${id}">${n}</option>`).join('') +
      '</select><button type="button" id="tv-md"></button><a href="ui-preview-home-v2.html">v2</a><a href="ui-preview-home-v3.html">v3</a><a href="ui-preview-home-v4.html">v4</a><a href="ui-preview-home-v5.html">v5</a>';
    document.body.appendChild(dock);
    const sel = dock.querySelector('#tv-th'), md = dock.querySelector('#tv-md');
    dock.querySelectorAll('a').forEach(a => a.addEventListener('click', e => { e.preventDefault(); location.href = a.getAttribute('href') + '?theme=' + H.dataset.tvTheme + '&mode=' + H.dataset.tvMode; }));

    function size() { cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; cx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0); }
    const rnd = (a, b) => a + Math.random() * (b - a);
    function startFx() {
      cancelAnimationFrame(raf); cx.clearRect(0, 0, cv.width, cv.height); parts = [];
      cfg = FX[H.dataset.tvTheme]; if (!cfg || reduce) return; size();
      const pal = Array.isArray(cfg.colors) ? cfg.colors : cfg.colors[H.dataset.tvMode] || cfg.colors.light;
      for (let k = 0; k < cfg.n; k++) parts.push({ x: rnd(0, innerWidth), y: rnd(0, innerHeight), r: rnd(...cfg.r), v: rnd(...cfg.v), p: rnd(0, 6), rot: rnd(0, 6), c: pal[k % pal.length] });
      last = performance.now(); raf = requestAnimationFrame(tick);
    }
    function draw(o) {
      cx.save(); cx.translate(o.x, o.y); cx.fillStyle = o.c; cx.strokeStyle = o.c;
      if (cfg.shape === 'flower') { for (let i = 0; i < 5; i++) { cx.rotate(Math.PI * 2 / 5); cx.beginPath(); cx.ellipse(0, -o.r * .55, o.r * .38, o.r * .55, 0, 0, 7); cx.fill(); } }
      else if (cfg.shape === 'petal') { cx.rotate(o.rot); cx.beginPath(); cx.ellipse(0, 0, o.r, o.r * .5, 0, 0, 7); cx.fill(); }
      else if (cfg.shape === 'glow') { cx.shadowColor = o.c; cx.shadowBlur = 12; cx.globalAlpha *= .6 + .4 * Math.sin(o.p * 2); cx.beginPath(); cx.arc(0, 0, o.r, 0, 7); cx.fill(); }
      else if (cfg.shape === 'twinkle') { cx.globalAlpha *= .3 + .7 * Math.abs(Math.sin(o.p)); cx.beginPath(); cx.arc(0, 0, o.r, 0, 7); cx.fill(); }
      else if (cfg.shape === 'bubble') { cx.lineWidth = 1.2; cx.beginPath(); cx.arc(0, 0, o.r, 0, 7); cx.stroke(); }
      else { cx.beginPath(); cx.arc(0, 0, o.r, 0, 7); cx.fill(); }
      cx.restore();
    }
    function tick(t) {
      const dt = Math.min(.05, (t - last) / 1000); last = t; cx.clearRect(0, 0, innerWidth, innerHeight); cx.globalAlpha = cfg.a;
      for (const o of parts) {
        o.p += dt; o.rot += dt * .6; o.y += o.v * dt; o.x += Math.sin(o.p) * (cfg.shape === 'glow' ? .5 : .25);
        if (cfg.shape === 'glow' && cfg.v[0] < 0 && cfg.v[1] > 0) o.y += Math.cos(o.p * .7) * .3;
        if (o.y > innerHeight + 8) { o.y = -8; o.x = rnd(0, innerWidth); }
        if (o.y < -8) { o.y = innerHeight + 8; o.x = rnd(0, innerWidth); }
        draw(o);
      }
      raf = requestAnimationFrame(tick);
    }
    addEventListener('resize', () => { if (parts.length) size(); });

    function apply(id, mode) {
      H.dataset.tvTheme = id; H.dataset.tvMode = mode; sel.value = id; md.textContent = mode === 'dark' ? '☾ Tối' : '☀ Sáng';
      history.replaceState(null, '', '?theme=' + id + '&mode=' + mode);
      document.querySelectorAll('use[data-streak]').forEach(u => u.setAttribute('href', id === 'christmas' ? '#i-gift' : '#i-streak'));
      if (slot) {
        const s = SEASON[id];
        slot.innerHTML = s ? `<div class="tv-season" role="status"><div class="in"><svg class="i"><use href="#i-season"/></svg><span>Đang có dịp <b>${s[0]}</b>: theme được bật ${s[1]}. ${s[2]}</span><button type="button">Đã hiểu</button></div></div>` : '';
        const b = slot.querySelector('button'); if (b) b.onclick = () => { slot.innerHTML = ''; };
      }
      startFx();
    }
    sel.onchange = () => apply(sel.value, H.dataset.tvMode);
    md.onclick = () => apply(H.dataset.tvTheme, H.dataset.tvMode === 'dark' ? 'light' : 'dark');
    const sys = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    apply(q.get('theme') || H.dataset.tvTheme || 'teal', q.get('mode') || sys);

    document.querySelectorAll('[data-flip]').forEach(f => {
      const t = () => f.classList.toggle('on');
      f.addEventListener('click', t);
      f.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); t(); } });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
