/* 립랩 소개 LP-A 「소리가 터진다」 · 페이지 동작
   - 방문할 때마다 달라지는 것: 스티커 배치·색·모양, 제목이 쪼개지는 방향, 섹션 등장 방식,
     물결 방향, 도카가 굴러가는 자리, 흐르는 띠의 순서와 방향, 모이는 음절 조각의 출발점, 도카 빼꼼
   - 스크롤 연동 --p: animation-timeline 을 모르는 브라우저에서만 여기서 적는다
   - 기능 무대: 휴대폰은 그대로, 물결이 색을 바꾸며 기능이 차례로 바뀐다
   - 움직임 줄이기·움직임 멈추기: 모든 것이 제자리에 서고 글은 그대로 읽힌다 */
(function () {
  'use strict';
  var html = document.documentElement;
  var RM = window.matchMedia('(prefers-reduced-motion: reduce)');
  var calm = false;
  try { calm = sessionStorage.getItem('lp-calm') === '1'; } catch (e) { /* 저장소 없음 */ }
  function still() { return RM.matches || calm; }
  window.LP = { still: still };

  var R = Math.random;
  function rand(a, b) { return a + R() * (b - a); }
  function pick(a) { return a[Math.floor(R() * a.length)]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(R() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  var INK = '#1A1530';
  var PAL = ['#4A8DFF', '#FF7657', '#A3E04B', '#FFD12E', '#FF7DB8', '#46DDB8', '#9AD8FF', '#FFA53A', '#FFFFFF'];
  var TONE = { mint: '#46DDB8', blue: '#4A8DFF', pink: '#FF7DB8', sky: '#9AD8FF', tang: '#FFA53A', paper: '#FFF9EC', water: '#FFD12E' };
  var SYL = ['소', '조', '바', '파', '사', '자', '초', '고', '우', '유', '오', '이', '아', '말', '귀', '눈'];

  /* ---------- 1. 쪼개지는 제목 ---------- */
  document.querySelectorAll('[data-split]').forEach(function (h) {
    var text = h.textContent.trim();
    h.setAttribute('aria-label', text);
    h.textContent = '';
    var i = 0;
    text.split(/(\s+)/).forEach(function (part) {
      if (!part) return;
      if (/^\s+$/.test(part)) { h.appendChild(document.createTextNode(' ')); return; }
      var w = document.createElement('span');
      w.className = 'wd';
      w.setAttribute('aria-hidden', 'true');
      Array.from(part).forEach(function (c) {
        var s = document.createElement('span');
        s.className = 'ch';
        s.textContent = c;
        s.style.cssText = '--i:' + (i++) + ';--dx:' + rand(-1.5, 1.5).toFixed(2) + ';--dy:' + rand(-1.1, 0.45).toFixed(2) + ';--r:' + Math.round(rand(-75, 75));
        w.appendChild(s);
      });
      h.appendChild(w);
    });
  });

  /* ---------- 2. 섹션마다 무작위 등장 방식·물결 방향 ---------- */
  var sections = Array.prototype.slice.call(document.querySelectorAll('main > section'));
  sections.forEach(function (s) {
    if (s.id !== 'top') s.dataset.in = pick(['split', 'rise', 'tilt', 'zoom']);
    s.style.setProperty('--tilt', pick([-10, -7, 7, 10]));
    s.style.setProperty('--dir', pick([1, -1]));
  });

  /* ---------- 3. 무작위 스티커 ---------- */
  function shape(type, c) {
    var o = 'stroke="' + INK + '" stroke-width="5" stroke-linejoin="round"';
    switch (type) {
      case 'circle': return '<circle cx="50" cy="50" r="44" fill="' + c + '" ' + o + '/><circle cx="34" cy="32" r="9" fill="#fff" opacity=".7"/>';
      case 'ring': return '<circle cx="50" cy="50" r="38" fill="none" stroke="' + INK + '" stroke-width="22"/><circle cx="50" cy="50" r="38" fill="none" stroke="' + c + '" stroke-width="13"/>';
      case 'star': var p = []; for (var k = 0; k < 16; k++) { var rr = k % 2 ? 24 : 46, a = k * Math.PI / 8; p.push((50 + rr * Math.cos(a)).toFixed(1) + ',' + (50 + rr * Math.sin(a)).toFixed(1)); } return '<polygon points="' + p.join(' ') + '" fill="' + c + '" ' + o + '/>';
      case 'squig': return '<path d="M6 50 C18 20 30 20 38 50 S58 80 66 50 S86 20 94 50" fill="none" stroke="' + INK + '" stroke-width="20" stroke-linecap="round"/><path d="M6 50 C18 20 30 20 38 50 S58 80 66 50 S86 20 94 50" fill="none" stroke="' + c + '" stroke-width="11" stroke-linecap="round"/>';
      case 'pill': return '<rect x="6" y="30" width="88" height="40" rx="20" fill="' + c + '" ' + o + '/>';
      case 'tri': return '<path d="M50 8 L92 84 Q94 90 86 90 L14 90 Q6 90 8 84 Z" fill="' + c + '" ' + o + '/>';
      case 'half': return '<path d="M6 66 A44 44 0 0 1 94 66 Z" fill="' + c + '" ' + o + '/>';
      case 'bars': return [14, 32, 50, 68, 86].map(function (x, j) { var h = [30, 70, 90, 56, 36][j]; return '<rect x="' + (x - 7) + '" y="' + (50 - h / 2) + '" width="14" height="' + h + '" rx="7" fill="' + c + '" ' + o + '/>'; }).join('');
      default: return '';
    }
  }
  function zonePoint() {
    var z = pick(['l', 'r', 'b', 'l', 'r']);
    if (z === 'l') return [rand(-3, 3.5), rand(18, 90)];
    if (z === 'r') return [rand(91, 101), rand(18, 90)];
    if (z === 't') return [rand(8, 92), rand(2, 11)];
    return [rand(8, 92), rand(89, 98)];
  }
  var narrow = window.innerWidth < 760;
  document.querySelectorAll('.deco').forEach(function (deco) {
    var sec = deco.closest('section');
    var ground = TONE[sec.dataset.tone] || '#FFF3D1';
    var cols = PAL.filter(function (c) { return c.toLowerCase() !== ground.toLowerCase(); });
    var n = narrow ? Math.round(rand(3, 5)) : Math.round(rand(5, 8));
    var types = ['circle', 'ring', 'star', 'squig', 'pill', 'tri', 'half', 'bars', 'chip', 'chip'];
    for (var i = 0; i < n; i++) {
      var t = pick(types), c = pick(cols), pt = zonePoint();
      var s = Math.round(narrow ? rand(34, 70) : rand(48, 132));
      var el = document.createElement('div');
      el.className = 'stk';
      el.style.cssText = '--x:' + pt[0].toFixed(1) + '%;--y:' + pt[1].toFixed(1) + '%;--s:' + s + 'px;--r:' + Math.round(rand(-40, 40)) + ';--fl:' + Math.round(rand(-36, 36)) + ';--spin:' + Math.round(rand(-90, 90)) + ';--c:' + c;
      if (t === 'chip') { el.classList.add('stk-chip'); el.textContent = pick(SYL); }
      else el.innerHTML = '<svg viewBox="0 0 100 100">' + shape(t, c) + '</svg>';
      deco.appendChild(el);
    }
    if (R() < 0.45) {
      var d = document.createElement('div');
      var pt2 = zonePoint();
      d.className = 'stk';
      d.style.cssText = '--x:' + pt2[0].toFixed(1) + '%;--y:' + pt2[1].toFixed(1) + '%;--s:' + Math.round(narrow ? 54 : rand(80, 120)) + 'px;--r:' + Math.round(rand(-25, 25)) + ';--fl:' + Math.round(rand(-30, 30)) + ';--spin:' + Math.round(rand(-140, 140)) + ';--dl:' + pick(['#4A8DFF', '#FF7657', '#A3E04B', '#FFD12E']);
      d.innerHTML = '<svg viewBox="0 0 240 240"><use href="#' + pick(['dk-cheer', 'dk-happy', 'dk-think']) + '"/></svg>';
      deco.appendChild(d);
    }
  });

  /* ---------- 4. 도카가 물결을 타고 굴러간다 (경계 몇 곳만 무작위) ---------- */
  var edged = sections.filter(function (s) { return s.id !== 'scenes' && s.querySelector(':scope > .edge') && s.hasAttribute('data-p'); });
  shuffle(edged).slice(0, 3).forEach(function (s) {
    var r = document.createElement('div');
    r.className = 'rider';
    r.setAttribute('aria-hidden', 'true');
    r.style.setProperty('--dir', pick([1, -1]));
    r.style.setProperty('--dl', pick(['#4A8DFF', '#FF7657', '#FFD12E', '#A3E04B', '#FF7DB8']));
    r.innerHTML = '<svg viewBox="0 0 240 240"><use href="#' + pick(['dk-cheer', 'dk-happy']) + '"/></svg>';
    s.appendChild(r);
  });

  /* ---------- 5. 흐르는 띠 ---------- */
  var BAND = ['듣기', '독화', '말하기', '대화 카드', '내 귀에 맞춤', '소 · 조', '바 · 파', '사 · 자', '초 · 고', '우유', '하루 5~10분', '베타 무료'];
  document.querySelectorAll('[data-band]').forEach(function (row) {
    var items = shuffle(BAND.slice());
    var frag = '';
    for (var rep = 0; rep < 2; rep++) items.forEach(function (w) { frag += '<span><i style="--c:' + pick(PAL.slice(0, 8)) + '"></i>' + w + '</span>'; });
    row.innerHTML = frag;
    row.style.setProperty('--band-dir', pick(['normal', 'reverse']));
    row.style.setProperty('--band-t', Math.round(rand(34, 52)) + 's');
  });

  /* ---------- 6. 소·조 파형 ---------- */
  function noise(i, s) { var x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); }
  function waveA(kind, n) {
    var a = [];
    for (var i = 0; i < n; i++) {
      var t = i / (n - 1), v, f = false;
      if (kind === 'so') {
        if (t < 0.36) { v = 0.2 + 0.28 * noise(i, 1); f = true; }
        else { var u = (t - 0.36) / 0.64; v = Math.pow(Math.sin(Math.PI * u), 0.7) * (0.82 + 0.16 * Math.sin(i * 1.7)); }
      } else {
        if (t < 0.1) v = 0.05;
        else if (t < 0.17) { v = [0.95, 0.66, 0.32][Math.min(2, Math.floor((t - 0.1) / 0.0234))] || 0.3; f = true; }
        else if (t < 0.27) { v = 0.1 + 0.1 * noise(i, 2); f = true; }
        else { var w = (t - 0.27) / 0.73; v = Math.pow(Math.sin(Math.PI * w), 0.7) * (0.84 + 0.14 * Math.sin(i * 1.9)); }
      }
      a.push({ v: Math.max(0.05, Math.min(1, v)), f: f });
    }
    return a;
  }
  function fillBars(box, kind, n, on) {
    var a = waveA(kind, n), out = '';
    a.forEach(function (b, i) { out += '<i class="' + (b.f ? 'f' : '') + '" style="--i:' + i + ';--a:' + (on ? b.v.toFixed(3) : '0.06') + '"></i>'; });
    box.innerHTML = out;
    box.__a = a;
  }
  var NB = narrow ? 26 : 38;
  var READ = { so: '‘소’는 ㅅ이 길게 바람처럼 번진 뒤 모음이 와요.', jo: '‘조’는 ㅈ이 짧게 톡 터진 뒤 모음이 와요.' };
  document.querySelectorAll('[data-bars]').forEach(function (b) { fillBars(b, b.dataset.bars, NB, false); });
  function draw(kind, burst) {
    var box = document.querySelector('[data-bars="' + kind + '"]');
    var btn = document.querySelector('[data-wave-btn="' + kind + '"]');
    if (!box) return;
    var bars = box.querySelectorAll('i');
    bars.forEach(function (el) { el.style.setProperty('--a', '0.06'); });
    void box.offsetWidth;
    requestAnimationFrame(function () { bars.forEach(function (el, i) { el.style.setProperty('--a', box.__a[i].v.toFixed(3)); }); });
    btn.setAttribute('aria-pressed', 'true');
    document.querySelectorAll('[data-wave-btn]').forEach(function (o) { if (o !== btn) o.setAttribute('aria-pressed', 'false'); });
    document.getElementById('wread').textContent = READ[kind];
    if (burst) {
      var r = btn.getBoundingClientRect();
      window.dispatchEvent(new CustomEvent('lp-burst', { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2, syl: kind === 'so' ? '소' : '조', n: 9 } }));
    }
  }
  document.querySelectorAll('[data-wave-btn]').forEach(function (btn) {
    btn.addEventListener('click', function () { draw(btn.dataset.waveBtn, true); });
  });
  if (still()) {
    document.querySelectorAll('[data-bars]').forEach(function (b) { fillBars(b, b.dataset.bars, NB, true); });
  } else {
    setTimeout(function () { draw('so', false); }, 900);
    setTimeout(function () {
      var jo = document.querySelector('[data-bars="jo"]');
      jo.querySelectorAll('i').forEach(function (el, i) { el.style.setProperty('--a', jo.__a[i].v.toFixed(3)); });
    }, 1500);
  }
  document.querySelectorAll('[data-mini-wave]').forEach(function (b) { fillBars(b, b.dataset.miniWave, 22, true); });

  /* ---------- 7. 끊긴 파형 (끊기는 자리가 매번 다르다) ---------- */
  document.querySelectorAll('[data-cutwave]').forEach(function (box) {
    var n = narrow ? 34 : 72, cut = {};
    for (var k = 0; k < 3; k++) { var st = Math.floor(rand(3, n - 9)), len = Math.floor(rand(3, 7)); for (var j = st; j < st + len; j++) cut[j] = 1; }
    var out = '';
    for (var i = 0; i < n; i++) {
      var env = 0.35 + 0.65 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11 + 1));
      out += '<i class="' + (cut[i] ? 'cut' : '') + '" style="--i:' + i + ';--a:' + Math.max(0.12, Math.min(1, env * rand(0.7, 1.05))).toFixed(3) + '"></i>';
    }
    box.innerHTML = out;
  });

  /* ---------- 8. 듣기: 파형 막대가 자라 글자 '소조'가 된다 ---------- */
  document.querySelectorAll('[data-glyph-bars]').forEach(function (g) {
    var out = '';
    for (var i = 0; i < 50; i++) out += '<rect class="gb" x="' + (i * 20 + 4) + '" y="0" width="13" height="520" rx="6.5" style="--i:' + i + ';--a:' + rand(0.42, 1).toFixed(2) + '"/>';
    g.innerHTML = out;
  });

  /* ---------- 9. 흩어진 음절 조각의 출발점 ---------- */
  document.querySelectorAll('[data-gather] .gch').forEach(function (c) {
    var keep = c.classList.contains('keep');
    c.style.setProperty('--sx', rand(-38, 38).toFixed(1));
    c.style.setProperty('--sy', rand(-34, 34).toFixed(1));
    c.style.setProperty('--r', Math.round(rand(-140, 140)));
    if (keep) { c.style.setProperty('--ex2', c.dataset.x); c.style.setProperty('--ey2', '-0.25'); }
  });
  document.querySelectorAll('[data-pairs] .pc').forEach(function (c) {
    c.style.setProperty('--sx', rand(-34, 34).toFixed(1));
    c.style.setProperty('--sy', rand(-40, 30).toFixed(1));
    c.style.setProperty('--r', Math.round(rand(-120, 120)));
  });

  /* ---------- 10. 스크롤 ---------- */
  var sda = !!(window.CSS && CSS.supports && CSS.supports('animation-timeline: view()'));
  if (sda) html.classList.add('sda');
  var pEls = Array.prototype.slice.call(document.querySelectorAll('[data-p]'));
  var feat = document.getElementById('features');
  var stage = feat && feat.querySelector('.feat-stage');
  var arts = feat ? Array.prototype.slice.call(feat.querySelectorAll('.art')) : [];
  var fbgs = feat ? Array.prototype.slice.call(feat.querySelectorAll('.fbg')) : [];
  var bands = Array.prototype.slice.call(document.querySelectorAll('.band'));
  var vh = window.innerHeight, lastY = window.scrollY, skew = 0, ticking = false;

  function setVar(el, k, v) { var s = v.toFixed(3); if (el['__' + k] !== s) { el['__' + k] = s; el.style.setProperty(k, s); } }
  function smooth(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }

  function setPin() { html.classList.toggle('pin', !RM.matches); }
  setPin();

  function featUpdate() {
    if (!feat || !html.classList.contains('pin')) return;
    var r = feat.getBoundingClientRect();
    if (r.bottom < -vh || r.top > vh * 2) return;
    var total = Math.max(1, r.height - vh);
    var f = clamp(-r.top / total, 0, 1) * 4;
    var f0 = -r.top / vh;
    var n = arts.length, ins = [];
    for (var k = 0; k < n; k++) ins.push(k === 0 ? 1 : smooth((f - k + 0.32) / 0.32));
    var active = 0;
    for (k = 0; k < n; k++) {
      var lt = k === 0 ? clamp((f0 + 0.65) / 1.0, 0, 1) : clamp((f - k + 0.32) / 0.9, 0, 1);
      setVar(arts[k], '--in', ins[k]);
      setVar(arts[k], '--out', k + 1 < n ? ins[k + 1] : 0);
      setVar(arts[k], '--lt', lt);
      if (fbgs[k]) setVar(fbgs[k], '--in', ins[k]);
      if (ins[k] > 0.5) active = k;
    }
    if (stage.dataset.step !== String(active)) stage.dataset.step = String(active);
  }

  function frame() {
    ticking = false;
    var y = window.scrollY, vel = y - lastY;
    lastY = y;
    if (!sda && !still()) {
      for (var i = 0; i < pEls.length; i++) {
        var el = pEls[i], r = el.getBoundingClientRect();
        if (r.bottom < -vh * 0.5 || r.top > vh * 1.5) continue;
        setVar(el, '--p', clamp((vh - r.top) / (vh + r.height), 0, 1));
      }
    }
    featUpdate();
    if (!still()) {
      skew = clamp(skew * 0.6 + vel * 0.35, -14, 14);
      bands.forEach(function (b) { b.style.setProperty('--skew', skew.toFixed(2)); });
      if (Math.abs(skew) > 0.15) { ticking = true; requestAnimationFrame(frame); }
    }
  }
  function kick() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', function () { vh = window.innerHeight; kick(); });
  kick();

  /* ---------- 11. 움직임 멈추기 ---------- */
  var calmBtn = document.getElementById('calm');
  function applyCalm() {
    html.classList.toggle('calm', calm);
    if (calmBtn) { calmBtn.setAttribute('aria-pressed', String(calm)); calmBtn.textContent = calm ? '움직임 켜기' : '움직임 멈추기'; }
    if (calm) pEls.forEach(function (el) { el.__p = ''; el.style.removeProperty('--p'); });
    window.dispatchEvent(new CustomEvent('lp-calm', { detail: { calm: still() } }));
    kick();
  }
  if (calmBtn) calmBtn.addEventListener('click', function () {
    calm = !calm;
    try { sessionStorage.setItem('lp-calm', calm ? '1' : '0'); } catch (e) { /* 없음 */ }
    applyCalm();
  });
  applyCalm();
  RM.addEventListener && RM.addEventListener('change', function () { setPin(); applyCalm(); });

  /* ---------- 12. 숨은 재미: 도카가 가끔 빼꼼 ---------- */
  var peek = document.getElementById('peek');
  var shown = 0;
  function peekOnce() {
    if (!peek || still() || document.hidden || shown >= 3) return;
    shown++;
    peek.dataset.side = pick(['left', 'right', 'bottom']);
    peek.querySelector('use').setAttribute('href', '#' + pick(['dk-cheer', 'dk-happy', 'dk-think']));
    peek.style.setProperty('--dl', pick(['#4A8DFF', '#FF7657', '#A3E04B', '#FFD12E', '#FF7DB8']));
    requestAnimationFrame(function () {
      peek.classList.add('is-out');
      setTimeout(function () { peek.classList.remove('is-out'); }, rand(1300, 2200));
    });
    setTimeout(peekOnce, rand(24000, 48000));
  }
  if (R() < 0.8) setTimeout(peekOnce, rand(7000, 18000));
})();
