/* 립랩 로딩 2차 공통: 수학·색·도카 그리기·기포·재생 엔진 (바닐라 JS, 외부 라이브러리 없음)
 *
 * - 시뮬레이션은 step(dt, T)로만 진행하고 draw()는 상태를 그리기만 한다.
 *   그래서 seek(t)가 같은 장면을 언제든 똑같이 다시 만들 수 있다(스크린샷용).
 * - 로딩 한 바퀴(약 3초)가 끝나면 requestAnimationFrame을 멈춘다. 다시 보기를 눌러야 다시 돈다.
 * - 화면이 숨겨지면(visibilitychange) 멈추고, 돌아오면 이어서 그린다.
 * - prefers-reduced-motion이면 정지 그림(진행 50%)과 숫자만 그린다.
 */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var LL = (window.LL = {});

  /* ---------- 수학 ---------- */
  LL.TAU = TAU;
  LL.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  LL.lerp = function (a, b, t) { return a + (b - a) * t; };
  LL.easeIO = function (x) { x = LL.clamp(x, 0, 1); return 0.5 - 0.5 * Math.cos(Math.PI * x); };
  LL.easeOut = function (x) { x = LL.clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); };

  // 시드 고정 난수(mulberry32): 같은 시드 → 같은 기포
  LL.rng = function (seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ---------- 색 ---------- */
  function parseColor(s) {
    s = String(s).trim();
    if (s.charAt(0) === '#') {
      if (s.length === 4) s = '#' + s.charAt(1) + s.charAt(1) + s.charAt(2) + s.charAt(2) + s.charAt(3) + s.charAt(3);
      var n = parseInt(s.slice(1), 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    var m = s.match(/[\d.]+/g) || [116, 70, 206];
    return [+m[0], +m[1], +m[2]];
  }
  LL.mix = function (a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  };
  LL.rgba = function (c, a) {
    var r = Math.round(c[0]), g = Math.round(c[1]), b = Math.round(c[2]);
    return a == null || a >= 1 ? 'rgb(' + r + ',' + g + ',' + b + ')' : 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  };
  var WHITE = [255, 255, 255];
  var INK = [26, 26, 46];

  // CSS 변수 --mascot 하나에서 모든 색을 만든다. t = 흰색을 섞는 비율.
  // 먹색(#1A1A2E) 글자 대비 4.5:1 이상을 지키려면 물/파도는 tone(0.30) 이상으로 밝아야 한다.
  LL.palette = function () {
    var raw = getComputedStyle(document.documentElement).getPropertyValue('--mascot');
    var M = parseColor(raw || '#7446CE');
    return {
      M: M,
      light: LL.mix(M, WHITE, 0.45), // 도카 몸 그라데이션의 밝은 쪽 (#BEA2FA에 가까움)
      ink: INK,
      tone: function (t) { return LL.mix(M, WHITE, t); }
    };
  };

  // 상대 휘도·대비 (검증용으로도 쓴다)
  LL.lum = function (c) {
    function f(v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  LL.contrast = function (a, b) {
    var la = LL.lum(a), lb = LL.lum(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  };

  /* ---------- 도카 (D1 doka.svg와 같은 좌표계 0~240) ---------- */
  var BODY = new Path2D('M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z');
  var MOUTH = new Path2D('M94 145C102 171 138 171 146 145');
  LL.Doka = {
    BODY: BODY,
    MOUTH: MOUTH,
    BODY_H: 192, // 몸 높이 (y 16~208)
    // 몸 바닥 중앙(120,208)을 화면의 (cx, by)에 맞추고 s배 확대. sx/sy는 찌그러짐, rot는 기울기.
    place: function (c, cx, by, s, o) {
      o = o || {};
      c.translate(cx, by);
      if (o.rot) c.rotate(o.rot);
      c.scale(s * (o.sx || 1), s * (o.sy || 1));
      c.translate(-120, -208);
    },
    grad: function (c, pal) {
      var g = c.createLinearGradient(44, 24, 194, 196);
      g.addColorStop(0, LL.rgba(pal.light));
      g.addColorStop(1, LL.rgba(pal.M));
      return g;
    },
    highlight: function (c) {
      c.save();
      c.translate(78, 56);
      c.rotate(-32 * Math.PI / 180);
      c.scale(40, 22);
      var g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,255,255,0.42)');
      g.addColorStop(0.65, 'rgba(255,255,255,0.14)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g;
      c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
      c.restore();
    },
    cheeks: function (c) {
      c.fillStyle = 'rgba(255,255,255,0.36)';
      c.beginPath(); c.arc(57, 118, 12, 0, TAU); c.fill();
      c.beginPath(); c.arc(183, 118, 12, 0, TAU); c.fill();
    },
    // open: 1 = 뜬 눈, 0.08 = 감은 눈
    eyes: function (c, open) {
      var xs = [96, 144];
      for (var i = 0; i < 2; i++) {
        c.save();
        c.translate(xs[i], 106);
        c.scale(1, open);
        c.fillStyle = '#0F172A';
        c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill();
        c.fillStyle = 'rgba(255,255,255,0.95)';
        c.beginPath(); c.arc(-4.8, -4.8, 4.2, 0, TAU); c.fill();
        c.restore();
      }
    },
    mouth: function (c, color) {
      c.strokeStyle = color;
      c.lineWidth = 11.5;
      c.lineCap = 'round';
      c.stroke(MOUTH);
    },
    // 깜빡임: times 목록의 각 시각에서 0.18초 동안 눈이 닫혔다 열린다
    blink: function (T, times) {
      for (var i = 0; i < times.length; i++) {
        var d = T - times[i];
        if (d >= 0 && d < 0.18) return 1 - 0.92 * Math.sin((d / 0.18) * Math.PI);
      }
      return 1;
    }
  };

  /* ---------- 기포 ----------
   * 흔들리며(사인) 올라오다가 limit(b) 높이에 닿으면 톡 터진다(링이 퍼지며 사라짐).
   * o.limit(b): 터지는 y, o.wob: 흔들림 폭 배율, o.drops: 터질 때 물방울, o.popTime: 터짐 시간(초)
   */
  LL.Bubbles = function (rng, o) {
    var list = [], drops = [];
    var popTime = o.popTime || 0.22;
    var api = { list: list, drops: drops };

    api.clear = function () { list.length = 0; drops.length = 0; };

    api.add = function (x, y, r, vy, extra) {
      var b = {
        x0: x, x: x, y: y, r: r, r0: r, vy: vy,
        ph: rng() * TAU, wf: 1.8 + rng() * 2.2, wa: (1.5 + rng() * 3.5) * (o.wob || 1),
        age: 0, pop: -1, py: 0
      };
      if (extra) for (var k in extra) b[k] = extra[k];
      list.push(b);
    };

    api.step = function (dt) {
      var i, b;
      for (i = list.length - 1; i >= 0; i--) {
        b = list[i];
        if (b.pop >= 0) {
          b.pop += dt;
          if (b.pop > popTime) list.splice(i, 1);
          continue;
        }
        b.age += dt;
        b.y -= b.vy * dt;
        b.r = b.r0 * (1 + 0.12 * Math.min(1, b.age / 3)); // 올라오며 살짝 커진다
        b.x = b.x0 + Math.sin(b.age * b.wf + b.ph) * b.wa;
        var lim = o.limit(b);
        if (b.y - b.r * 0.55 <= lim) {
          b.pop = 0; b.py = b.y;
          if (o.drops && b.r0 >= 4.5) {
            var n = 2 + ((rng() * 2) | 0);
            for (var k = 0; k < n; k++) {
              drops.push({
                x: b.x + (rng() - 0.5) * b.r, y: lim,
                vx: (rng() - 0.5) * 70, vy: -(70 + rng() * 90),
                r: 1.3 + rng() * 1.4, age: 0
              });
            }
          }
        }
      }
      for (i = drops.length - 1; i >= 0; i--) {
        var d = drops[i];
        d.age += dt;
        d.vy += 500 * dt;
        d.x += d.vx * dt; d.y += d.vy * dt;
        if (d.age > 0.42) drops.splice(i, 1);
      }
    };

    // st: { ring, fill, pop, drop, lw }  (색은 CSS 문자열)
    api.draw = function (c, st) {
      var i, b;
      c.lineWidth = st.lw || 1.5;
      for (i = 0; i < list.length; i++) {
        b = list[i];
        c.beginPath();
        if (b.pop < 0) {
          c.arc(b.x, b.y, b.r, 0, TAU);
          c.fillStyle = st.fill; c.fill();
          c.strokeStyle = st.ring; c.stroke();
        } else {
          var e = b.pop / popTime;
          var ee = 1 - (1 - e) * (1 - e);
          c.globalAlpha = 1 - e;
          c.arc(b.x, b.py, b.r * (1 + 0.85 * ee), 0, TAU);
          c.strokeStyle = st.pop || st.ring; c.stroke();
          c.globalAlpha = 1;
        }
      }
      if (st.drop && drops.length) {
        c.fillStyle = st.drop;
        for (i = 0; i < drops.length; i++) {
          var d = drops[i];
          c.globalAlpha = 1 - d.age / 0.42;
          c.beginPath(); c.arc(d.x, d.y, d.r, 0, TAU); c.fill();
        }
        c.globalAlpha = 1;
      }
    };
    return api;
  };

  /* ---------- 재생 엔진 ----------
   * cfg: { stage, canvas, duration, prewarm, staticProgress, numEl, barEl,
   *        scene(view) -> { reset(view), step(dt, T, view), draw(c, view), progress(T, view), resize?(view) } }
   */
  LL.run = function (cfg) {
    var stage = cfg.stage, canvas = cfg.canvas;
    var ctx = canvas.getContext('2d');
    var mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    var view = { W: 0, H: 0, dpr: 1, T: 0, pal: LL.palette(), reduced: mq.matches };
    var scene = cfg.scene(view);
    var STEP = 1 / 60;
    var T = 0, raf = 0, last = 0, playing = false, shownPct = -1;

    function setPct(p) {
      var v = Math.round(LL.clamp(p, 0, 1) * 100);
      if (v === shownPct) return;
      shownPct = v;
      if (cfg.numEl) cfg.numEl.textContent = v;
      if (cfg.barEl) cfg.barEl.setAttribute('aria-valuenow', v);
    }

    function draw() {
      view.T = view.reduced ? 0 : T;
      ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
      ctx.clearRect(0, 0, view.W, view.H);
      scene.draw(ctx, view);
      setPct(view.reduced ? (cfg.staticProgress || 0.5) : scene.progress(T, view));
    }

    function resize() {
      var r = stage.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 2); // 3배 화면도 2배로 제한해 fill-rate를 아낀다
      var w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
      var cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      view.W = w; view.H = h; view.dpr = dpr;
      if (scene.resize) scene.resize(view);
      draw();
    }

    function resetSim() {
      scene.reset(view);
      var pre = cfg.prewarm || 0;
      for (T = -pre; T < -1e-6; T += STEP) scene.step(STEP, T, view);
      T = 0;
    }

    function stop() {
      playing = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }

    function frame(ts) {
      raf = 0;
      if (!playing) return;
      if (document.hidden) { last = 0; return; } // 숨겨지면 멈춘다 (돌아오면 visibilitychange가 이어서 돌린다)
      if (!last) last = ts;
      var dt = LL.clamp((ts - last) / 1000, 0, 1 / 30);
      last = ts;
      var rest = cfg.duration - T;
      if (dt >= rest) dt = rest;
      scene.step(dt, T, view);
      T += dt;
      draw();
      if (T >= cfg.duration - 1e-6) {
        playing = false;
        stage.dataset.state = 'done';
        stage.setAttribute('aria-busy', 'false');
        return;
      }
      raf = requestAnimationFrame(frame);
    }

    function play() {
      stop();
      view.reduced = mq.matches;
      if (view.reduced) { T = 0; stage.dataset.state = 'still'; draw(); return; }
      resetSim();
      stage.dataset.state = 'loading';
      stage.setAttribute('aria-busy', 'true');
      playing = true; last = 0;
      draw();
      raf = requestAnimationFrame(frame);
    }

    // 스크린샷용: 정해진 시각의 장면을 고정 스텝으로 재현한다
    function seek(t) {
      stop();
      view.reduced = false;
      resetSim();
      while (T < t - 1e-6) {
        var dt = Math.min(STEP, t - T);
        scene.step(dt, T, view);
        T += dt;
      }
      draw();
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { if (raf) { cancelAnimationFrame(raf); raf = 0; } last = 0; }
      else if (playing && !raf) { last = 0; raf = requestAnimationFrame(frame); }
    });
    mq.addEventListener && mq.addEventListener('change', play);

    if (typeof ResizeObserver === 'function') new ResizeObserver(resize).observe(stage);
    else window.addEventListener('resize', resize);

    /* 도구줄: 보라/파랑, 다시 보기 */
    var themeBtns = document.querySelectorAll('[data-theme-btn]');
    function applyTheme(name) {
      if (name === 'blue') document.documentElement.setAttribute('data-theme', 'blue');
      else document.documentElement.removeAttribute('data-theme');
      for (var i = 0; i < themeBtns.length; i++) {
        themeBtns[i].setAttribute('aria-pressed', themeBtns[i].getAttribute('data-theme-btn') === (name === 'blue' ? 'blue' : 'purple') ? 'true' : 'false');
      }
      view.pal = LL.palette();
      if (!playing) draw();
    }
    for (var i = 0; i < themeBtns.length; i++) {
      themeBtns[i].addEventListener('click', function (e) { applyTheme(e.currentTarget.getAttribute('data-theme-btn')); });
    }
    var rb = document.getElementById('replayBtn');
    if (rb) rb.addEventListener('click', play);

    var q = new URLSearchParams(location.search).get('theme');
    applyTheme(q === 'blue' ? 'blue' : 'purple');

    resize();
    play();

    window.__loading = { seek: seek, play: play, view: view, scene: scene, duration: cfg.duration };
    return window.__loading;
  };
})();
