/* ==========================================================================
   립랩 공용 상호작용 층 — interact.js  (작업 CD · 브랜드 모티프 「물과 기포」)
   - CSS + 바닐라 JS + Web Animations API 만 쓴다. 외부 라이브러리 없음.
   - 움직이는 값은 transform / opacity (개별 속성 scale·translate 포함) 만. 레이아웃은 건드리지 않는다.
     (예외 1곳: 체크 그리기는 SVG stroke-dashoffset — 칠만 바뀌고 레이아웃과 무관.)
   - 시간: 반응 100~200ms · 전환 250~400ms · 스프링은 linear() easing(없으면 cubic-bezier).
   - prefers-reduced-motion: 파문·기포·흔들림·출렁임·변신을 모두 끄고 색 변화만 남긴다.
     (진동은 모션이 아니라 신호이므로 유지한다.)
   - 시안별 DOM 차이(BC1/BC2/BC3)는 한 곳(어댑터)에서만 다룬다.
   ========================================================================== */
(function () {
  'use strict';
  if (window.__ix) return;

  var SCRIPT_SRC = document.currentScript && document.currentScript.src || '';
  var html = document.documentElement;
  var mqReduce = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  var reduced = function () { return mqReduce.matches; };

  /* ------------------------------ 공통 도구 ------------------------------ */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var mk = function (tag, cls) { var n = document.createElement(tag); if (cls) n.className = cls; return n; };
  var HAS_LINEAR = !!(window.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'));
  var EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  var EASE_IO = 'cubic-bezier(0.4, 0, 0.2, 1)';
  var EASE_WATER = 'cubic-bezier(0.25, 0.7, 0.25, 1)';

  /* 감쇠 스프링 곡선 (0→1, 약 1에서 정착). zeta 작을수록 더 튄다. */
  function springAt(z, t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    var w = Math.log(200) / z, wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
  }
  var springCache = {};
  function spring(z) {                       // WAAPI easing 문자열
    if (!HAS_LINEAR) return 'cubic-bezier(0.34, 1.4, 0.64, 1)';
    if (springCache[z]) return springCache[z];
    var n = 40, pts = [];
    for (var i = 0; i <= n; i++) pts.push(i === n ? 1 : +springAt(z, i / n).toFixed(4));
    return (springCache[z] = 'linear(' + pts.join(', ') + ')');
  }

  function anim(el, frames, opts, pseudo) {
    if (!el || !el.animate) return null;
    try {
      var o = opts || {};
      if (pseudo) o.pseudoElement = pseudo;
      var a = el.animate(frames, o);
      a.__ix = true;
      return a;
    } catch (e) { return null; }
  }
  /* 한 시간축(0~total ms) 위에 여러 지점(stops)을 찍는 타임라인. stops: [[ms, value, easing?], ...] */
  function timeline(el, prop, stops, total, extra) {
    var frames = stops.map(function (s) {
      var f = { offset: clamp(s[0] / total, 0, 1) };
      f[prop] = s[1];
      if (s[2]) f.easing = s[2];
      return f;
    });
    if (frames[0].offset !== 0) { var f0 = { offset: 0 }; f0[prop] = frames[0][prop]; frames.unshift(f0); }
    if (frames[frames.length - 1].offset !== 1) { var fl = { offset: 1 }; fl[prop] = frames[frames.length - 1][prop]; frames.push(fl); }
    return anim(el, frames, Object.assign({ duration: total, fill: 'both', easing: 'linear' }, extra || {}));
  }
  function tween(dur, fn, ease, done) {      // rAF 기반 값 보간 (취소 가능)
    var raf = 0, t0 = null, dead = false;
    function step(now) {
      if (dead) return;
      if (t0 === null) t0 = now;
      var t = clamp((now - t0) / dur, 0, 1);
      fn(ease ? ease(t) : t, t);
      if (t < 1) raf = requestAnimationFrame(step); else if (done) done();
    }
    raf = requestAnimationFrame(step);
    return { cancel: function () { dead = true; cancelAnimationFrame(raf); } };
  }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* 진동 미지원 */ } }
  function curScale(el) { var s = getComputedStyle(el).scale; return (!s || s === 'none') ? 1 : (parseFloat(s) || 1); }
  function curTranslate(el) {
    var t = getComputedStyle(el).translate;
    if (!t || t === 'none') return [0, 0];
    var p = t.split(/\s+/).map(parseFloat);
    return [p[0] || 0, p[1] || 0];
  }
  function lum(rgb) {
    var m = String(rgb).match(/[\d.]+/g);
    if (!m) return 1;
    if (m.length > 3 && +m[3] === 0) return 1;
    return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
  }
  function withAlpha(rgb, a) {
    var m = String(rgb).match(/[\d.]+/g);
    return m && m.length >= 3 ? 'rgba(' + m[0] + ',' + m[1] + ',' + m[2] + ',' + a + ')' : rgb;
  }
  function cancelForeign(el) {               // 원본 JS가 건 WAAPI 움직임만 걷어낸다 (CSS 트랜지션은 그대로)
    if (!el.getAnimations) return;
    el.getAnimations().forEach(function (a) {
      if (!a.__ix && a.constructor && a.constructor.name === 'Animation') a.cancel();
    });
  }

  /* ============================ 1. 누르는 모든 것 ============================ */
  var PRESS = 'button, a[href], [role="button"], .pressable, .opt-tile, .type-tile, .review-card, .tab-item';
  var NOPRESS = '.ix-doka, .wave-pair, .ix-morph, [data-ix-nopress]';
  var pressed = {};                          // pointerId -> 상태 (여러 손가락 동시 지원)
  var DOWN = 0.965, LIFT_MS = 420;

  function isDisabled(el) { return el.disabled || el.getAttribute('aria-disabled') === 'true'; }
  function prepFx(el) {
    var fx = null;
    for (var i = 0; i < el.children.length; i++) if (el.children[i].classList.contains('ix-fx')) { fx = el.children[i]; break; }
    if (!fx) {
      fx = mk('span', 'ix-fx');
      fx.setAttribute('aria-hidden', 'true');
      el.appendChild(fx);
      if (getComputedStyle(el).position === 'static') el.classList.add('ix-rel');
    }
    return fx;
  }
  function spawnRipple(el, x, y) {
    var r = el.getBoundingClientRect();
    var fx = prepFx(el);
    fx.classList.toggle('ix-dark', lum(getComputedStyle(el).backgroundColor) < 0.45);
    var px = x - r.left, py = y - r.top;
    var R = Math.hypot(Math.max(px, r.width - px), Math.max(py, r.height - py));
    function circle(cls) {
      var n = mk('span', cls);
      n.style.cssText = 'left:' + (px - R) + 'px;top:' + (py - R) + 'px;width:' + (R * 2) + 'px;height:' + (R * 2) + 'px';
      fx.appendChild(n);
      return n;
    }
    var fill = circle('ix-ripple'), ring = circle('ix-ring');
    var a1 = anim(fill, [
      { transform: 'scale(0.08)', opacity: 1 },
      { transform: 'scale(0.7)', opacity: 0.85, offset: 0.45 },
      { transform: 'scale(1)', opacity: 0 }
    ], { duration: 520, easing: EASE_OUT });
    var a2 = anim(ring, [
      { transform: 'scale(0.08)', opacity: 0.9 },
      { transform: 'scale(0.95)', opacity: 0 }
    ], { duration: 560, delay: 30, easing: EASE_OUT, fill: 'backwards' });
    if (a1) a1.onfinish = function () { fill.remove(); };
    if (a2) a2.onfinish = function () { ring.remove(); };
    while (fx.children.length > 8) fx.removeChild(fx.firstChild);   // 연타해도 쌓이지 않게
  }
  function stopRelease(el) { if (el.__ixRel) { el.__ixRel.cancel(); el.__ixRel = null; } }

  function onPointerDown(e) {
    if (reduced()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var t = e.target;
    if (!t || !t.closest) return;
    var el = t.closest(PRESS);
    if (!el || el.closest(NOPRESS) || isDisabled(el)) return;
    if (pressed[e.pointerId]) release(pressed[e.pointerId]);
    var st = { el: el, id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, lifted: false, timer: 0, anim: null };
    pressed[e.pointerId] = st;
    var from = curScale(el);
    stopRelease(el);
    if (el.__ixDown) el.__ixDown.cancel();
    st.anim = anim(el, [{ scale: from }, { scale: DOWN }], { duration: 110, easing: EASE_OUT, fill: 'forwards' });
    el.__ixDown = st.anim;
    spawnRipple(el, e.clientX, e.clientY);
    st.timer = setTimeout(function () { lift(st); }, LIFT_MS);
  }
  function lift(st) {
    if (pressed[st.id] !== st) return;
    var el = st.el;
    st.lifted = true;
    var s = curScale(el), tr = curTranslate(el);
    if (st.anim) st.anim.cancel();
    st.anim = anim(el, [
      { scale: s, translate: tr[0] + 'px ' + tr[1] + 'px' },
      { scale: 1.02, translate: '0px -3px' }
    ], { duration: 260, easing: spring(0.8), fill: 'forwards' });
    el.__ixDown = st.anim;
    el.classList.add('ix-lifted');
  }
  function release(st) {
    if (!st || pressed[st.id] !== st) return;
    delete pressed[st.id];
    clearTimeout(st.timer);
    var el = st.el;
    if (!el.isConnected) return;
    var s = curScale(el), tr = curTranslate(el);
    if (st.anim) st.anim.cancel();
    el.__ixDown = null;
    el.classList.remove('ix-lifted');
    var rel = anim(el, [
      { scale: s, translate: tr[0] + 'px ' + tr[1] + 'px' },
      { scale: 1, translate: '0px 0px' }
    ], { duration: st.lifted ? 560 : 440, easing: spring(0.6) });
    el.__ixRel = rel;
    if (rel) rel.onfinish = rel.oncancel = function () { if (el.__ixRel === rel) el.__ixRel = null; };
  }
  function onPointerMove(e) {
    var st = pressed[e.pointerId];
    if (!st) return;
    var moved = Math.hypot(e.clientX - st.x, e.clientY - st.y);
    var r = st.el.getBoundingClientRect(), m = 10;
    var outside = e.clientX < r.left - m || e.clientX > r.right + m || e.clientY < r.top - m || e.clientY > r.bottom + m;
    if (outside || (st.type !== 'mouse' && moved > 16)) release(st);   // 손가락이 벗어나거나 스크롤 시작 → 돌아온다
  }
  function onPointerEnd(e) { release(pressed[e.pointerId]); }

  /* ============================ 6. 등장 (스크롤로 들어올 때 차례로) ============================ */
  var REVEAL = '.stagger-item, [data-stagger]';
  var io = null, onFirstReveal = [];
  function revealEl(el, delay) {
    el.classList.remove('ix-pre');
    anim(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 260, delay: delay, easing: EASE_OUT, fill: 'backwards' });
    anim(el, [{ translate: '0 18px' }, { translate: '0 0' }], { duration: 520, delay: delay, easing: spring(0.8), fill: 'backwards' });
  }
  function setupReveal() {
    var items = $$(REVEAL);
    items.forEach(cancelForeign);
    if (io) io.disconnect();
    if (reduced() || !('IntersectionObserver' in window)) {
      items.forEach(function (el) { el.classList.remove('ix-pre'); });
      html.classList.remove('ix-boot');
      return;
    }
    items.forEach(function (el) { el.classList.add('ix-pre'); });
    html.classList.remove('ix-boot');
    io = new IntersectionObserver(function (entries) {
      var vis = entries.filter(function (en) { return en.isIntersecting; })
        .sort(function (a, b) { return a.boundingClientRect.top - b.boundingClientRect.top; });
      vis.forEach(function (en, i) { revealEl(en.target, i * 70); io.unobserve(en.target); });
      if (vis.length) { var fns = onFirstReveal; onFirstReveal = []; fns.forEach(function (f) { f(); }); }
    }, { threshold: 0.06, rootMargin: '0px 0px -4% 0px' });
    items.forEach(function (el) { io.observe(el); });
  }

  /* ============================ 2. 진행 막대 · 이번 주 칸 ============================ */
  var progress = { fill: null, count: null, pct0: 0, text0: '', advanced: false };
  function fillWater(fill, fromFrac, toFrac, dur, delay) {
    if (reduced()) return;
    var shift = toFrac <= 0 ? 100 : (1 - clamp(fromFrac / toFrac, 0, 1)) * 100;
    anim(fill, [{ translate: '-' + shift + '% 0' }, { translate: '0% 0' }],
      { duration: dur, delay: delay || 0, easing: spring(0.72), fill: 'backwards' });
    anim(fill, [{ transform: 'skewX(-26deg)' }, { transform: 'skewX(0deg)' }],     // 표면이 앞으로 쏠렸다 출렁이며 선다
      { duration: dur, delay: delay || 0, easing: spring(0.5), fill: 'backwards' }, '::after');
  }
  function pctOf(fill) { return parseFloat(fill.style.width) || 0; }
  function setupProgress() {
    var fill = $('.session-top .progress-track .progress-fill');
    if (!fill) return;
    progress.fill = fill;
    progress.count = $('.session-top .q-count');
    progress.pct0 = pctOf(fill);
    progress.text0 = progress.count ? progress.count.textContent : '';
    fill.classList.add('ix-water');
    fillWater(fill, 0, progress.pct0, 820, 180);
  }
  function advanceProgress() {                // 정답을 맞히면 한 칸 차오른다 (한 문제에 한 번만)
    var f = progress.fill;
    if (!f || progress.advanced) return;
    var c = progress.count, m = c && c.textContent.match(/(\d+)\s*\/\s*(\d+)/);
    if (!m) return;
    var n = +m[1] + 1, total = +m[2];
    if (n > total) return;
    progress.advanced = true;
    var from = pctOf(f), to = n / total * 100;
    f.style.width = to + '%';
    c.textContent = n + '/' + total;
    var tr = f.closest('.progress-track');
    if (tr) tr.setAttribute('aria-label', '진행률 ' + n + '/' + total);
    fillWater(f, from, to, 680, 240);
  }
  function resetProgress() {
    var f = progress.fill;
    if (!f) return;
    f.style.width = progress.pct0 + '%';
    if (progress.count) progress.count.textContent = progress.text0;
    progress.advanced = false;
    fillWater(f, 0, progress.pct0, 820, 180);
  }

  var CHECK = '<svg class="ix-check" viewBox="0 0 24 24" fill="none" aria-hidden="true">' +
    '<path d="M5 12.8l4.6 4.6L19 7.6" pathLength="1" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var CREST = '<svg class="ix-crest" viewBox="0 0 200 9" preserveAspectRatio="none" aria-hidden="true">' +
    '<path d="M0 5Q12.5 -1 25 5T50 5T75 5T100 5T125 5T150 5T175 5T200 5V9H0Z" fill="currentColor"/></svg>';

  function fillMark(m, emptyBg, delay) {
    var doneBg = m.__ixBg || (m.__ixBg = getComputedStyle(m).backgroundColor);
    (m.__ixA || []).forEach(function (a) { a.cancel(); });
    m.__ixA = [];
    m.classList.add('ix-mark');
    var water = m.querySelector('.ix-mwater');
    if (!water) { water = mk('span', 'ix-mwater'); m.insertBefore(water, m.firstChild); }
    var chk = m.querySelector('.ix-check');
    if (!chk) { m.insertAdjacentHTML('beforeend', CHECK); chk = m.querySelector('.ix-check'); }
    water.style.background = doneBg;
    m.style.backgroundColor = emptyBg;
    var path = chk.querySelector('path');
    var as = m.__ixA;
    as.push(anim(water, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0%)' }],
      { duration: 400, delay: delay, easing: EASE_WATER, fill: 'both' }));
    as.push(anim(path, [{ strokeDashoffset: 1, opacity: 0 }, { strokeDashoffset: 1, opacity: 1, offset: 0.02 }, { strokeDashoffset: 0, opacity: 1 }],
      { duration: 280, delay: delay + 300, easing: EASE_OUT, fill: 'both' }));
    var pop = anim(m, [{ scale: 0.72 }, { scale: 1.14, offset: 0.5 }, { scale: 1 }],
      { duration: 460, delay: delay + 40, easing: spring(0.6), fill: 'backwards' });
    as.push(pop);
    if (pop) pop.onfinish = function () {
      m.style.backgroundColor = '';
      as.forEach(function (a) { if (a && a !== pop) a.cancel(); });
    };
  }
  function playWeek() {
    var marks = $$('.week-row .day-mark');
    if (!marks.length || reduced()) return;
    var empty = marks.filter(function (m) { return !m.classList.contains('done') && !m.classList.contains('today'); })[0];
    var emptyBg = empty ? getComputedStyle(empty).backgroundColor : 'rgba(0,0,0,0.08)';
    var done = marks.filter(function (m) { return m.classList.contains('done'); });
    done.forEach(function (m, i) { fillMark(m, emptyBg, 140 + i * 150); });
    var today = marks.filter(function (m) { return m.classList.contains('today'); })[0];
    if (today) anim(today, [{ scale: 0.6 }, { scale: 1 }],
      { duration: 420, delay: 140 + done.length * 150 + 60, easing: spring(0.6), fill: 'backwards' });
  }
  function setupWeek() {
    var row = $('.week-row');
    if (!row) return;
    var once = false;
    var o = new IntersectionObserver(function (en) {
      if (once || !en.some(function (x) { return x.isIntersecting; })) return;
      once = true; o.disconnect();
      setTimeout(playWeek, 200);                // 카드가 떠오른 직후부터
    }, { threshold: 0.6 });
    if (reduced()) return;
    o.observe(row);
  }

  /* ============================ 3·4. 정답 · 오답 ============================ */
  var tiles = [];
  function clearTileFx(t) {
    clearTimeout(t.__ixT);
    (t.__ixA || []).forEach(function (a) { if (a) a.cancel(); });
    t.__ixA = [];
    (t.__ixN || []).forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
    t.__ixN = [];
    t.classList.remove('ix-filling');
  }
  function baseLook() {                       // 아무 상태도 없는 '평소 칸'의 색 (물이 차오르기 전 모습)
    var b = tiles.filter(function (t) { return !t.matches('.is-correct, .is-wrong, .selected'); })[0];
    var cs = getComputedStyle(b || tiles[0]);
    return { bg: cs.backgroundColor, color: cs.color };
  }
  function fxFill(tile, o) {
    o = o || {};
    if (reduced()) return;
    var delay = o.delay || 0, D = 440;
    clearTileFx(tile);
    tile.classList.add('ix-probe');                            // CSS 전환 중 이전 색이 읽히지 않도록 최종 색을 바로 읽는다
    var cs = getComputedStyle(tile);
    var toBg = cs.backgroundColor, toColor = cs.color, bd = cs.borderTopColor;
    tile.classList.remove('ix-probe');
    var pre = baseLook();
    var isDark = lum(toBg) < 0.55;
    var waveCol = isDark ? toBg : withAlpha(bd, 0.22);
    var A = tile.__ixA = [], N = tile.__ixN = [];
    tile.classList.add('ix-filling');
    var clip = mk('span', 'ix-clip'), water = mk('span', 'ix-twater');
    water.style.background = waveCol; water.style.color = waveCol;
    water.innerHTML = CREST;
    if (!isDark) {
      var cp = water.querySelector('path');
      if (cp) { cp.setAttribute('stroke', withAlpha(bd, 0.45)); cp.setAttribute('stroke-width', '1.4'); }
    }
    clip.appendChild(water);
    tile.insertBefore(clip, tile.firstChild);
    N.push(clip);
    A.push(anim(water, [{ transform: 'translateY(100%)' }, { transform: 'translateY(0%)' }],
      { duration: D, delay: delay, easing: EASE_WATER, fill: 'both' }));
    if (!isDark) {
      A.push(anim(water, [{ backgroundColor: waveCol, color: waveCol }, { backgroundColor: toBg, color: toBg }],
        { duration: 280, delay: delay + D - 60, easing: EASE_OUT, fill: 'both' }));
    }
    A.push(anim(water.firstChild, [{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }],
      { duration: D, delay: delay, easing: 'linear', fill: 'both' }));
    A.push(anim(tile, [{ backgroundColor: pre.bg }, { backgroundColor: pre.bg, offset: 0.86 }, { backgroundColor: toBg }],
      { duration: D, delay: delay, fill: 'both' }));
    A.push(anim(tile, [{ color: pre.color }, { color: pre.color, offset: 0.42 }, { color: toColor }],
      { duration: D, delay: delay, fill: 'both' }));
    A.push(anim(tile, [{ scale: 1, easing: EASE_OUT }, { scale: 1.045, offset: 0.3, easing: spring(0.55) }, { scale: 1 }],
      { duration: 560, delay: delay + 220, fill: 'backwards' }));
    var badge = $('.opt-check', tile);
    if (badge) A.push(anim(badge, [{ scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1 }],
      { duration: 380, delay: delay + 300, easing: spring(0.55), fill: 'both' }));
    if (o.bubbles) {
      var box = mk('span', 'ix-bubbles'), h = tile.getBoundingClientRect().height || 100;
      var col = isDark ? '#fff' : bd;
      var bubBg = isDark ? 'rgba(255,255,255,0.22)' : withAlpha(bd, 0.14);
      var spec = [[16, 9, 0.62, -5], [34, 6, 0.74, 6], [50, 11, 0.58, -4], [66, 7, 0.7, 5], [82, 8, 0.64, -6]];
      spec.forEach(function (s, i) {
        var b = mk('span', 'ix-bubble');
        b.style.cssText = 'left:' + s[0] + '%;width:' + s[1] + 'px;height:' + s[1] + 'px;border-color:' + col +
          ';background:' + bubBg;
        box.appendChild(b);
        var rise = Math.round(h * s[2]), dx = s[3];
        A.push(anim(b, [
          { transform: 'translate(0,0) scale(0.55)', opacity: 0, easing: EASE_OUT },
          { transform: 'translate(' + (dx * 0.4) + 'px,' + (-rise * 0.35) + 'px) scale(1)', opacity: 0.95, offset: 0.2, easing: EASE_IO },
          { transform: 'translate(' + dx + 'px,' + (-rise) + 'px) scale(1)', opacity: 0.95, offset: 0.78, easing: EASE_OUT },
          { transform: 'translate(' + dx + 'px,' + (-rise - 5) + 'px) scale(1.9)', opacity: 0 }
        ], { duration: 660, delay: delay + 140 + i * 70, fill: 'both' }));
      });
      tile.appendChild(box);
      N.push(box);
    }
    tile.__ixT = setTimeout(function () { clearTileFx(tile); }, delay + 1500);
  }
  function fxShake(tile) {
    if (reduced()) return;
    clearTileFx(tile);
    var a = anim(tile, [
      { translate: '0px 0px', easing: EASE_IO }, { translate: '-8px 0px', easing: EASE_IO },
      { translate: '7px 0px', easing: EASE_IO }, { translate: '-5px 0px', easing: EASE_IO },
      { translate: '3px 0px', easing: EASE_IO }, { translate: '0px 0px' }
    ], { duration: 340, easing: 'linear' });
    tile.__ixA = [a];
    tile.__ixT = setTimeout(function () { clearTileFx(tile); }, 700);
  }
  function setupAnswers() {
    tiles = $$('.opt-tile');
    if (!tiles.length) return;
    var CORRECT = 'is-correct', WRONG = 'is-wrong';
    var obs = new MutationObserver(function (records) {
      var seq = new Map();
      records.forEach(function (r) {
        var t = r.target;
        if (!seq.has(t)) seq.set(t, []);
        seq.get(t).push(r.oldValue || '');
      });
      var gainedC = [], gainedW = [];
      seq.forEach(function (olds, t) {
        var states = olds.concat([t.getAttribute('class') || '']);
        var has = function (s, c) { return (' ' + s + ' ').indexOf(' ' + c + ' ') > -1; };
        for (var i = 0; i < states.length - 1; i++) {
          if (!has(states[i], CORRECT) && has(states[i + 1], CORRECT) && gainedC.indexOf(t) < 0) gainedC.push(t);
          if (!has(states[i], WRONG) && has(states[i + 1], WRONG) && gainedW.indexOf(t) < 0) gainedW.push(t);
        }
        var now = states[states.length - 1];
        if (!has(now, CORRECT) && !has(now, WRONG) && (t.__ixA && t.__ixA.length || t.__ixN && t.__ixN.length)) clearTileFx(t);
      });
      if (!gainedC.length && !gainedW.length) return;
      gainedC.concat(gainedW).forEach(function (t) { cancelForeign(t); });
      if (gainedW.length) {                                    // 오답: 흔들림 + 정답 칸에 물이 차오르며 드러남 + 진동 두 번
        fxShake(gainedW[0]);
        gainedC.filter(function (t) { return t !== gainedW[0]; }).forEach(function (t) { fxFill(t, { delay: 220 }); });
        vibrate([35, 70, 35]);
      } else {                                                 // 정답: 차오름 + 기포 + 진동 한 번 + 진행 막대 한 칸
        fxFill(gainedC[0], { bubbles: true });
        vibrate(40);
        advanceProgress();
      }
    });
    tiles.forEach(function (t) { obs.observe(t, { attributes: true, attributeFilter: ['class'], attributeOldValue: true }); });
  }

  /* ============================ 5. 파형 (끌기 · 글자 소리 파문) ============================ */
  function scrub(surface, h) {                // 한 면에 손가락 하나씩. 포인터 캡처로 밖으로 나가도 따라간다
    var cur = null;
    function ratio(e) { var r = surface.getBoundingClientRect(); return clamp((e.clientX - r.left) / (r.width || 1), 0, 1); }
    surface.addEventListener('pointerdown', function (e) {
      if (cur || (e.pointerType === 'mouse' && e.button !== 0)) return;
      cur = { id: e.pointerId, x0: e.clientX, moved: false };
      try { surface.setPointerCapture(e.pointerId); } catch (x) { /* 캡처 불가 */ }
      h.start(ratio(e), e);
    });
    surface.addEventListener('pointermove', function (e) {
      if (!cur || e.pointerId !== cur.id) return;
      if (!cur.moved && Math.abs(e.clientX - cur.x0) > 5) cur.moved = true;
      h.move(ratio(e), e);
    });
    function end(e) {
      if (!cur || e.pointerId !== cur.id) return;
      var c = cur; cur = null;
      h.end(c.moved, ratio(e), e.type === 'pointercancel');
    }
    surface.addEventListener('pointerup', end);
    surface.addEventListener('pointercancel', end);
  }

  /* 소리 파문: 글자 가운데에서 동심원 세 겹 */
  function soundRipple(el, color) {
    if (reduced()) return;
    if (getComputedStyle(el).position === 'static') el.classList.add('ix-rel');
    var box = el.querySelector(':scope > .ix-sound');
    if (!box) { box = mk('span', 'ix-sound'); box.setAttribute('aria-hidden', 'true'); el.appendChild(box); }
    for (var i = 0; i < 3; i++) {
      (function (i) {
        var r = mk('span', 'ix-sring');
        if (color) r.style.borderColor = color;
        box.appendChild(r);
        var a = anim(r, [
          { transform: 'scale(0.5)', opacity: 0.6 },
          { transform: 'scale(3.3)', opacity: 0 }
        ], { duration: 720, delay: i * 130, easing: EASE_OUT, fill: 'backwards' });
        if (a) a.onfinish = function () { r.remove(); }; else r.remove();
      })(i);
    }
  }

  /* --- 오늘 화면: 파형 한 줄(소 / 조) --- */
  function todayWave(pair) {
    var svg = $('svg.wave-svg', pair);
    if (!svg) return;
    var syl = $('.syllable-big, .syllable-pc', pair);
    var W = svg.viewBox.baseVal.width, H = svg.viewBox.baseVal.height;
    var line, dot, apply, rest, injected = false;
    var active = $('[data-clip-active]', svg);
    if (active) {                                               // BC2 방식: active / rest 두 클립
      var restRect = $('[data-clip-rest]', svg);
      line = $('[data-cursor-line]', svg); dot = $('[data-cursor-dot]', svg);
      W = +pair.getAttribute('data-max-x') || W;
      rest = +pair.getAttribute('data-rest-x') || +active.getAttribute('width');
      apply = function (x) {
        active.setAttribute('width', x); restRect.setAttribute('x', x); restRect.setAttribute('width', Math.max(0, W - x));
        if (line) { line.setAttribute('x1', x); line.setAttribute('x2', x); }
        if (dot) dot.setAttribute('cx', x);
      };
    } else {                                                    // BC1·BC3 방식: onset / vowel 두 클립
      var on = $('clipPath[id$="-onset"] rect', svg), vo = $('clipPath[id$="-vowel"] rect', svg);
      if (!on || !vo) return;
      rest = +on.getAttribute('width');
      line = $('.onset-cursor-line', svg); dot = $('.onset-cursor-dot', svg);
      if (!line) {                                              // BC3: 커서가 없으니 만들어 붙인다 (평소엔 투명)
        var ns = 'http://www.w3.org/2000/svg';
        line = document.createElementNS(ns, 'line');
        line.setAttribute('class', 'ix-cur'); line.setAttribute('y1', 4); line.setAttribute('y2', H - 4);
        line.setAttribute('stroke', 'var(--ix-accent)'); line.setAttribute('stroke-width', 2.2); line.setAttribute('stroke-linecap', 'round');
        dot = document.createElementNS(ns, 'circle');
        dot.setAttribute('class', 'ix-cur'); dot.setAttribute('cy', 4); dot.setAttribute('r', 3.6); dot.setAttribute('fill', 'var(--ix-accent)');
        svg.appendChild(line); svg.appendChild(dot);
        injected = true;
      }
      apply = function (x) {
        on.setAttribute('width', x); vo.setAttribute('x', x); vo.setAttribute('width', Math.max(0, W - x));
        if (line) { line.setAttribute('x1', x); line.setAttribute('x2', x); }
        if (dot) dot.setAttribute('cx', x);
      };
    }
    var x = rest, job = null, hotTimer = 0, sylAnim = null;
    function set(v) { x = clamp(v, 4, W - 4); apply(x); }
    function stopJob() { if (job) { job.cancel(); job = null; } }
    function hot(on) {
      clearTimeout(hotTimer);
      if (!syl) return;
      if (on) {
        syl.style.setProperty('--ix-hot', pair.getAttribute('data-accent-text') || '');
        if (!pair.getAttribute('data-accent-text')) syl.style.removeProperty('--ix-hot');
        syl.classList.add('ix-hot');
        if (!reduced()) {
          var s = curScale(syl);
          if (sylAnim) sylAnim.cancel();
          sylAnim = anim(syl, [{ scale: s }, { scale: 1.12 }], { duration: 200, easing: spring(0.7), fill: 'forwards' });
        }
      } else {
        syl.classList.remove('ix-hot');
        if (sylAnim) { var s = curScale(syl); sylAnim.cancel(); sylAnim = reduced() ? null : anim(syl, [{ scale: s }, { scale: 1 }], { duration: 280, easing: spring(0.75) }); }
      }
    }
    function goTo(to, dur, z, done) {
      stopJob();
      var from = x;
      if (reduced() || dur <= 0) { set(to); if (done) done(); return; }
      job = tween(dur, function (e) { set(from + (to - from) * e); }, function (t) { return springAt(z, t); }, function () { job = null; if (done) done(); });
    }
    function settle() {
      hot(false);
      goTo(rest, 360, 0.78, function () { pair.classList.remove('ix-live'); });
    }
    function sweepFrom(from) {                                 // 누르면(톡) 그 자리에서 끝까지 한 번 훑고 돌아온다
      pair.classList.add('ix-live'); hot(true);
      set(from);
      if (reduced()) { settle(); return; }
      stopJob();
      var a = x, b = W - 4;
      job = tween(Math.max(260, 760 * (b - a) / W), function (e) { set(a + (b - a) * e); },
        function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
        function () { job = null; setTimeout(settle, 120); });
    }
    scrub($('svg.wave-svg', pair), {
      start: function (r) { stopJob(); pair.classList.add('ix-live'); hot(true); set(r * W); },
      move: function (r) { set(r * W); },
      end: function (moved, r, cancelled) {
        if (!moved && !cancelled) sweepFrom(x); else settle();
      }
    });
    pair.addEventListener('click', function (ev) {              // 원본의 재생 훑기는 막고 이 층이 맡는다
      ev.stopImmediatePropagation();
      if (!svg.contains(ev.target)) sweepFrom(4);
    }, true);
    if (syl) syl.addEventListener('pointerdown', function () { soundRipple(syl, pair.getAttribute('data-accent-text')); });
    pair.__ixWave = { set: set, rest: rest, injected: injected };
  }

  /* --- 듣기 화면: 재생 파형 --- */
  function listenAdapter() {
    var svg, set, play, minX, maxX, vbW;
    if (window.__BC1_MOTION && $('#listen-wave-svg')) {          // BC1
      svg = $('#listen-wave-svg'); minX = 6; maxX = 312;
      set = function (r) { window.__BC1_MOTION.seekPlayback(clamp(r, 0, 1) * 600); };
      play = ['#btn-play-main', '#btn-play-replay']; 
    } else if (window.bc2Listen && $('#listenWaveSvg')) {        // BC2
      svg = $('#listenWaveSvg'); minX = 6; maxX = 312;
      set = function (r) { window.bc2Listen.renderProgress(r); };
      play = ['#btnPlayAudio', '#btnReplayAudio'];
    } else if (window.__bc3Listen && $('svg.listen-wave')) {     // BC3
      svg = $('svg.listen-wave'); minX = 8; maxX = 310;
      set = function (r) { window.__bc3Listen.setPlaybackProgress(r); };
      play = ['#playBtn', '#replayAudioBtn'];
    } else return null;
    vbW = svg.viewBox.baseVal.width;
    return { svg: svg, set: set, play: play, minX: minX, maxX: maxX, vbW: vbW, mainBtn: $(play[0]) };
  }
  function setupListenWave() {
    var L = listenAdapter();
    if (!L) return;
    var job = null, stage = L.svg.closest('.wave-stage') || L.svg.parentNode;
    function stop() { if (job) { job.cancel(); job = null; } L.mainBtn.classList.remove('is-playing'); }
    function ratioFromView(r) {                                  // 손가락 위치(0~1) → 재생 비율
      var vx = r * L.vbW;
      return clamp((vx - L.minX) / (L.maxX - L.minX), 0, 1);
    }
    function isSlow() { return $$('.speed-opt').some(function (b) { return b.classList.contains('on') && /0\.75/.test(b.textContent); }); }
    function startPlay() {
      stop();
      if (reduced()) { L.set(0.66); return; }
      L.mainBtn.classList.add('is-playing');
      var dur = isSlow() ? 1500 : 1100;
      job = tween(dur, function (e) { L.set(e); },
        function (t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; },
        function () { job = null; L.mainBtn.classList.remove('is-playing'); });
    }
    // 원본의 재생 루프는 취소할 수 없으므로, 재생 단추를 이 층이 받아 같은 곳(L.set)으로 그린다
    document.addEventListener('click', function (e) {
      var hit = L.play.some(function (s) { var b = $(s); return b && b.contains(e.target); });
      if (!hit) return;
      e.stopImmediatePropagation();
      startPlay();
    }, true);
    scrub(L.svg, {
      start: function (r) { stop(); stage.classList.add('ix-live'); L.set(ratioFromView(r)); L.mainBtn.classList.remove('is-playing'); },
      move: function (r) { L.set(ratioFromView(r)); L.mainBtn.classList.remove('is-playing'); },
      end: function () { stage.classList.remove('ix-live'); L.mainBtn.classList.remove('is-playing'); }
    });
    window.__ixListen = { set: L.set, startPlay: startPlay, stop: stop };
  }

  /* ============================ 7. 스크롤: 큰 제목 → 작은 머리글 ============================ */
  function setupHeader() {
    var bar = $('.topbar'), title = bar && $('.page-title', bar);
    if (!title) return;
    html.classList.add('ix-collapse');
    var room = mk('div', 'ix-scroll-room');                     // 시안 화면은 한 화면에 꽉 차서, 내려 볼 여유를 아래에 둔다
    room.setAttribute('aria-hidden', 'true');
    var screen = bar.closest('.screen') || document.body;
    screen.appendChild(room);
    var cur = 0, goal = 0, raf = 0;
    function frame() {
      cur += (goal - cur) * 0.3;
      if (Math.abs(goal - cur) < 0.004) cur = goal;
      bar.style.setProperty('--ix-p', cur.toFixed(3));
      raf = cur === goal ? 0 : requestAnimationFrame(frame);
    }
    function onScroll() {
      goal = clamp((window.pageYOffset || html.scrollTop) / 56, 0, 1);
      if (reduced()) { cur = goal = goal > 0.5 ? 1 : 0; bar.style.setProperty('--ix-p', cur); return; }
      if (!raf) raf = requestAnimationFrame(frame);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  /* ============================ 8. 아래 탭 ============================ */
  function setupTabs() {
    var bar = $('.tabbar');
    if (!bar) return;
    var tabs = $$('.tab-item', bar);
    if (!tabs.length) return;
    var ind = mk('span', 'ix-tab-ind');
    ind.setAttribute('aria-hidden', 'true');
    bar.appendChild(ind);
    var curX = 0;
    function xOf(tab) {
      var b = bar.getBoundingClientRect(), r = tab.getBoundingClientRect();
      return r.left - b.left + r.width / 2 - 16;
    }
    function place(x) { curX = x; ind.style.transform = 'translateX(' + x + 'px)'; }
    function activeTab() { return tabs.filter(function (t) { return t.classList.contains('active'); })[0] || tabs[0]; }
    place(xOf(activeTab()));
    window.addEventListener('resize', function () { place(xOf(activeTab())); });
    window.addEventListener('load', function () { place(xOf(activeTab())); });
    function bounce(tab) {
      var ico = $('.ico', tab);
      if (!ico || reduced()) return;
      anim(ico, [
        { translate: '0 0', scale: 1, easing: EASE_OUT },
        { translate: '0 -6px', scale: 1.14, offset: 0.32, easing: spring(0.5) },
        { translate: '0 0', scale: 1 }
      ], { duration: 480 });
    }
    bar.addEventListener('click', function (e) {
      var tab = e.target.closest && e.target.closest('.tab-item');
      if (!tab || tabs.indexOf(tab) < 0) return;
      e.preventDefault();
      var to = xOf(tab), from = curX;
      tabs.forEach(function (t) {
        var on = t === tab;
        t.classList.toggle('active', on);
        if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
      });
      bounce(tab);
      place(to);
      if (reduced() || from === to) return;
      anim(ind, [{ transform: 'translateX(' + from + 'px)' }, { transform: 'translateX(' + to + 'px)' }],
        { duration: 520, easing: spring(0.7) });
      anim(ind, [{ scale: '1 1' }, { scale: '1.9 1', offset: 0.3 }, { scale: '1 1' }],     // 옮겨 갈 때 물방울처럼 길어졌다 돌아옴
        { duration: 420, easing: EASE_OUT });
    });
  }

  /* ============================ 9. 주 단추 → 원 + 물 차오르는 진행 표시 ============================ */
  var morphing = false;
  function setupMorph() {
    var btn = $('.hero-card .btn-primary');
    if (!btn) return;
    btn.addEventListener('click', function () { runMorph(btn); });
  }
  function runMorph(btn) {
    if (morphing) return;
    morphing = true;
    if (reduced()) {                                            // 움직임 줄이기: 변신 없이 글자·색만 바뀐다
      var orig = btn.innerHTML;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = '준비 중…';
      setTimeout(function () { btn.innerHTML = orig; btn.removeAttribute('aria-busy'); morphing = false; }, 1600);
      return;
    }
    var host = btn.parentElement;
    if (getComputedStyle(host).position === 'static') host.classList.add('ix-rel');
    var cs = getComputedStyle(btn);
    var W = btn.offsetWidth, H = btn.offsetHeight, L = btn.offsetLeft, T = btn.offsetTop, D = (W - H) / 2;
    var ov = mk('div', 'ix-morph');
    ov.setAttribute('aria-hidden', 'true');
    ov.style.cssText = 'left:' + L + 'px;top:' + T + 'px;width:' + W + 'px;height:' + H + 'px;--ix-m-bg:' + cs.backgroundColor + ';' +
      'color:' + cs.color + ';font:' + cs.font + ';letter-spacing:' + cs.letterSpacing;
    ov.innerHTML = '<span class="ix-m-mid" style="left:' + (H / 2) + 'px;width:' + Math.max(0, W - H) + 'px"></span>' +
      '<span class="ix-m-l" style="width:' + H + 'px"></span><span class="ix-m-r" style="width:' + H + 'px"></span>' +
      '<span class="ix-m-label"></span>' +
      '<span class="ix-m-disc" style="left:' + D + 'px;width:' + H + 'px;height:' + H + 'px"><span class="ix-m-water">' + CREST + '</span><span class="ix-m-ring"></span></span>';
    $('.ix-m-label', ov).textContent = btn.textContent.trim();
    host.appendChild(ov);
    btn.setAttribute('aria-busy', 'true');

    var TOTAL = 2490, OUT = 'cubic-bezier(0.3, 0.7, 0.2, 1)', A = [];
    var l = $('.ix-m-l', ov), r = $('.ix-m-r', ov), mid = $('.ix-m-mid', ov), label = $('.ix-m-label', ov);
    var disc = $('.ix-m-disc', ov), water = $('.ix-m-water', ov);
    A.push(timeline(ov, 'opacity', [[0, 0, 'linear'], [90, 1], [2400, 1, 'linear'], [2490, 0]], TOTAL));
    A.push(timeline(btn, 'opacity', [[0, 1, 'linear'], [90, 0], [2400, 0, 'linear'], [2490, 1]], TOTAL));
    A.push(timeline(l, 'transform', [[0, 'translateX(0px)'], [40, 'translateX(0px)', OUT], [400, 'translateX(' + D + 'px)'], [2040, 'translateX(' + D + 'px)', OUT], [2400, 'translateX(0px)']], TOTAL));
    A.push(timeline(r, 'transform', [[0, 'translateX(0px)'], [40, 'translateX(0px)', OUT], [400, 'translateX(' + (-D) + 'px)'], [2040, 'translateX(' + (-D) + 'px)', OUT], [2400, 'translateX(0px)']], TOTAL));
    A.push(timeline(mid, 'transform', [[0, 'scaleX(1)'], [40, 'scaleX(1)', OUT], [400, 'scaleX(0)'], [2040, 'scaleX(0)', OUT], [2400, 'scaleX(1)']], TOTAL));
    A.push(timeline(label, 'opacity', [[0, 1, 'linear'], [40, 1], [200, 0], [2250, 0, 'linear'], [2400, 1]], TOTAL));
    A.push(timeline(disc, 'opacity', [[0, 0], [300, 0, 'linear'], [400, 1], [2040, 1, 'linear'], [2130, 0]], TOTAL));
    A.push(timeline(water, 'transform', [[0, 'translateY(100%)'], [420, 'translateY(100%)', 'cubic-bezier(0.45, 0.05, 0.55, 0.95)'], [1920, 'translateY(0%)']], TOTAL));
    A.push(anim($('.ix-crest', water), [{ transform: 'translateX(0)' }, { transform: 'translateX(-50%)' }],
      { duration: 500, delay: 420, iterations: 3, easing: 'linear' }));
    [[26, 6, 30, -3, 560], [54, 8, 34, 4, 880], [72, 5, 28, -2, 1220]].forEach(function (s) {
      var b = mk('span', 'ix-m-bub');
      b.style.cssText = 'left:' + s[0] + '%;width:' + s[1] + 'px;height:' + s[1] + 'px';
      disc.appendChild(b);
      A.push(anim(b, [
        { transform: 'translate(0,0) scale(0.5)', opacity: 0 },
        { transform: 'translate(' + (s[3] * 0.5) + 'px,' + (-s[2] * 0.4) + 'px) scale(1)', opacity: 0.95, offset: 0.25 },
        { transform: 'translate(' + s[3] + 'px,' + (-s[2]) + 'px) scale(1.6)', opacity: 0 }
      ], { duration: 640, delay: s[4], easing: EASE_OUT, fill: 'both' }));
    });
    function done() {
      A.forEach(function (a) { if (a) a.cancel(); });
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      btn.removeAttribute('aria-busy');
      morphing = false;
    }
    var fin = A.filter(Boolean).map(function (a) { return a.finished; });
    Promise.all(fin).then(done, done);
    window.__ixMorph = { anims: A, ov: ov };
  }

  /* ============================ 10. 도카 ============================ */
  function setupDoka() {
    var title = $('.topbar .page-title');
    if (!title || !$('.hero-card')) return;                     // 오늘 화면에만. 학습(듣기) 화면에는 넣지 않는다
    var wrap = mk('div', 'ix-greet');
    title.parentNode.insertBefore(wrap, title);
    var b = mk('button', 'ix-doka');
    b.type = 'button';
    b.setAttribute('aria-label', '도카 — 누르면 폴짝 뛰어요');
    var img = mk('img');
    img.alt = ''; img.draggable = false;
    img.src = new URL('../mascot2/D1/doka.svg', SCRIPT_SRC || location.href).href;
    var ring = mk('span', 'ix-doka-ring');
    b.appendChild(img); b.appendChild(ring);
    wrap.appendChild(b);
    wrap.appendChild(title);
    b.addEventListener('click', function () {
      if (reduced()) return;
      b.getAnimations().forEach(function (a) { a.cancel(); });
      ring.getAnimations().forEach(function (a) { a.cancel(); });
      var T = 680;
      timeline(b, 'transform', [
        [0, 'translateY(0) scale(1, 1)', EASE_OUT],
        [110, 'translateY(0) scale(1.14, 0.84)', EASE_OUT],                // 웅크림
        [270, 'translateY(-22px) scale(0.92, 1.1)', 'ease-out'],           // 폴짝
        [360, 'translateY(-26px) scale(1, 1)', 'cubic-bezier(0.55, 0, 1, 0.45)'],
        [490, 'translateY(0) scale(1.12, 0.86)', spring(0.55)],            // 착지
        [T, 'translateY(0) scale(1, 1)']
      ], T, { fill: 'none' });
      anim(ring, [
        { transform: 'scale(0.4)', opacity: 0.55 },
        { transform: 'scale(1.9)', opacity: 0 }
      ], { duration: 460, delay: 480, easing: EASE_OUT, fill: 'backwards' });
    });
  }

  /* ============================ 시작 · 다시 보기 ============================ */
  var inited = false;
  function replayAll() {
    setupReveal();
    resetProgress();
    tiles.forEach(function (t) { clearTileFx(t); });
    $$('.week-row .day-mark').forEach(function (m) { (m.__ixA || []).forEach(function (a) { if (a) a.cancel(); }); m.style.backgroundColor = ''; });
    onFirstReveal.push(function () { setTimeout(playWeek, 200); });
  }
  function init() {
    if (inited) return;
    inited = true;
    html.classList.add('ix-js');
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerup', onPointerEnd, { passive: true });
    document.addEventListener('pointercancel', onPointerEnd, { passive: true });
    document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest(PRESS)) e.preventDefault(); });
    document.addEventListener('click', function (e) {           // 시안의 href="#" 는 쪽 맨 위로 튀지 않게
      var a = e.target.closest && e.target.closest('a[href="#"]');
      if (a) e.preventDefault();
    });

    setupAnswers();
    setupReveal();
    setupProgress();
    setupWeek();
    setupHeader();
    setupTabs();
    setupDoka();
    setupMorph();
    $$('.wave-pair').forEach(todayWave);
    setupListenWave();

    $$('#btn-replay-motion, #btnReplayMotion, #replayMotionBtn').forEach(function (b) {
      b.addEventListener('click', function () { setTimeout(replayAll, 0); });
    });
    window.__ix = { version: '1.0', spring: spring, replay: replayAll, reduced: reduced };
  }

  if (document.readyState === 'complete') init();
  else document.addEventListener('DOMContentLoaded', init);
  setTimeout(function () { html.classList.remove('ix-boot'); }, 3500);
})();
