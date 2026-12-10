/* 립랩 소개 LP-A 「소리가 터진다」 · 캔버스
   1) 손 따라 기포: 마우스·손가락을 따라 기포가 생기고 떠올라 터진다. 누르면 기포가 터지며 음절이 튀어나온다.
   2) 첫 화면 공: 다섯 색 공과 음절 공이 떨어져 쌓이고 서로 부딪힌다. 누르면 통 튀고, 스크롤하면 들썩인다.
   3) 마지막 물: 내려갈수록 파란 물이 차오르고 기포가 수면에서 터진다(로딩 L1 모티프). 도카가 떠 있다.
   규칙: dpr 은 2 를 넘지 않는다 · 화면이 숨겨지거나 캔버스가 화면 밖이면 멈춘다 · 움직임 줄이기면 그리지 않거나 한 장만 그린다 */
(function () {
  'use strict';
  var INK = '#1A1530';
  var PAL = ['#4A8DFF', '#FF7657', '#A3E04B', '#FFD12E', '#FF7DB8', '#46DDB8', '#9AD8FF', '#FFA53A'];
  var SYL = ['소', '조', '바', '파', '사', '자', '초', '고', '우', '유', '오', '이', '아', '말', '귀', '눈', '듣', '봐'];
  var FONT = '"Wanted Sans", "Pretendard", system-ui, sans-serif';
  var R = Math.random;
  function rand(a, b) { return a + R() * (b - a); }
  function pick(a) { return a[Math.floor(R() * a.length)]; }
  function still() { return window.LP ? window.LP.still() : window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function DPR() { return Math.min(2, window.devicePixelRatio || 1); }
  var DOKA = new Path2D('M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z');

  function fit(cv, w, h) {
    var d = DPR();
    var W = Math.max(1, Math.round(w * d)), H = Math.max(1, Math.round(h * d));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    var c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    return c;
  }

  /* ================= 1) 손 따라 기포 ================= */
  var fx = document.getElementById('fx');
  var fc = null, parts = [], running = false, last = 0, lastSpawn = 0, px = -1, py = -1;
  function fxSize() { fc = fit(fx, window.innerWidth, window.innerHeight); }
  function bubble(x, y, r) {
    parts.push({ t: 'b', x: x, y: y, r: r, vx: rand(-20, 20), vy: rand(-110, -50), life: rand(0.9, 2.0), age: 0, c: pick(PAL), ph: rand(0, 6) });
  }
  function pop(x, y, r, c) {
    parts.push({ t: 'ring', x: x, y: y, r: r, age: 0, life: 0.32, c: c });
    for (var i = 0; i < 6; i++) { var a = rand(0, Math.PI * 2), s = rand(90, 220); parts.push({ t: 'd', x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, r: rand(2, 4.5), age: 0, life: rand(0.35, 0.6), c: c }); }
  }
  function syllable(x, y, txt) {
    parts.push({ t: 's', x: x, y: y, vx: rand(-260, 260), vy: rand(-760, -480), rot: rand(-0.5, 0.5), vr: rand(-6, 6), size: rand(34, 64), age: 0, life: rand(1.1, 1.6), c: pick(PAL), txt: txt || pick(SYL) });
  }
  function burst(x, y, txt, n) {
    pop(x, y, 26, pick(PAL));
    for (var i = 0; i < (n || 1); i++) syllable(x, y, i === 0 ? txt : pick(SYL));
    for (var k = 0; k < 5; k++) bubble(x + rand(-30, 30), y + rand(-20, 20), rand(6, 16));
    start();
  }
  function start() { if (!running && !document.hidden) { running = true; last = performance.now(); requestAnimationFrame(loop); } }
  function loop(now) {
    if (document.hidden || !parts.length) { running = false; fc && fc.clearRect(0, 0, fx.width, fx.height); return; }
    var dt = Math.min(0.05, (now - last) / 1000); last = now;
    fc.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        if (p.t === 'b') pop(p.x, p.y, p.r, p.c);
        parts.splice(i, 1);
        continue;
      }
      var k = p.age / p.life;
      if (p.t === 'b') {
        p.x += (p.vx + Math.sin(p.age * 6 + p.ph) * 24) * dt; p.y += p.vy * dt;
        fc.globalAlpha = 1;
        fc.beginPath(); fc.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        fc.fillStyle = p.c; fc.globalAlpha = 0.28; fc.fill();
        fc.globalAlpha = 1; fc.lineWidth = 2.2; fc.strokeStyle = INK; fc.stroke();
        fc.beginPath(); fc.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, Math.PI * 2); fc.fillStyle = '#fff'; fc.fill();
      } else if (p.t === 'ring') {
        fc.globalAlpha = 1 - k; fc.beginPath(); fc.arc(p.x, p.y, p.r * (1 + k * 1.6), 0, Math.PI * 2);
        fc.lineWidth = 3; fc.strokeStyle = INK; fc.stroke();
      } else if (p.t === 'd') {
        p.vy += 700 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        fc.globalAlpha = 1 - k; fc.beginPath(); fc.arc(p.x, p.y, p.r, 0, Math.PI * 2); fc.fillStyle = p.c; fc.fill(); fc.lineWidth = 1.5; fc.strokeStyle = INK; fc.stroke();
      } else if (p.t === 's') {
        p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        var sc = k < 0.15 ? 0.4 + 4 * k : 1 + Math.sin(k * 14) * 0.06 * (1 - k);
        fc.save(); fc.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1; fc.translate(p.x, p.y); fc.rotate(p.rot); fc.scale(sc, sc);
        fc.font = '900 ' + p.size.toFixed(0) + 'px ' + FONT; fc.textAlign = 'center'; fc.textBaseline = 'middle';
        fc.lineJoin = 'round'; fc.lineWidth = 7; fc.strokeStyle = INK; fc.strokeText(p.txt, 0, 0);
        fc.fillStyle = p.c; fc.fillText(p.txt, 0, 0);
        fc.restore();
      }
    }
    fc.globalAlpha = 1;
    requestAnimationFrame(loop);
  }
  if (fx) {
    fxSize();
    window.addEventListener('resize', fxSize);
    window.addEventListener('pointermove', function (e) {
      if (still() || parts.length > 150) return;
      var now = performance.now();
      var dx = e.clientX - px, dy = e.clientY - py;
      if (now - lastSpawn < 45 || dx * dx + dy * dy < 220) return;
      lastSpawn = now; px = e.clientX; py = e.clientY;
      bubble(e.clientX + rand(-8, 8), e.clientY + rand(-8, 8), rand(5, 14));
      start();
    }, { passive: true });
    window.addEventListener('pointerdown', function (e) {
      if (still() || e.button > 0) return;
      if (e.target.closest && e.target.closest('[data-wave-btn]')) return;
      burst(e.clientX, e.clientY, null, 1);
    }, { passive: true });
    window.addEventListener('lp-burst', function (e) { if (!still()) burst(e.detail.x, e.detail.y, e.detail.syl, Math.min(3, e.detail.n || 1)); });
    window.addEventListener('lp-calm', function () { if (still()) { parts.length = 0; } });
  }

  /* ================= 2) 첫 화면 공 ================= */
  var hero = document.getElementById('top');
  var bc = document.getElementById('balls');
  var balls = [], hctx = null, HW = 0, HH = 0, floorY = 0, heroOn = true, hRun = false, hLast = 0, scrollPrev = window.scrollY;
  function heroSize() {
    var r = bc.getBoundingClientRect();
    HW = r.width; HH = r.height;
    hctx = fit(bc, HW, HH);
    var band = hero.querySelector('.band');
    floorY = band ? band.getBoundingClientRect().top - r.top + 14 : HH - 40;
  }
  function makeBalls() {
    balls = [];
    var small = HW < 760;
    var n = small ? 9 : 13, base = small ? Math.max(20, HW * 0.055) : Math.min(66, HW * 0.036);
    for (var i = 0; i < n; i++) {
      var r = base * rand(0.75, 1.35);
      balls.push({ x: rand(r, HW - r), y: -rand(60, HH * 1.2) - i * 40, vx: rand(-60, 60), vy: rand(0, 200), r: r, c: PAL[i % PAL.length], txt: R() < 0.5 ? pick(SYL) : '', a: rand(0, 6), sq: 0 });
    }
  }
  function physics(dt) {
    var G = 2300, i, j, b;
    for (i = 0; i < balls.length; i++) {
      b = balls[i];
      b.vy += G * dt; b.x += b.vx * dt; b.y += b.vy * dt;
      if (b.y + b.r > floorY) { if (b.vy > 380) b.sq = Math.min(0.32, b.vy / 4200); b.y = floorY - b.r; b.vy *= -0.5; b.vx *= 0.985; if (Math.abs(b.vy) < 40) b.vy = 0; }
      if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.6; }
      if (b.x + b.r > HW) { b.x = HW - b.r; b.vx = -Math.abs(b.vx) * 0.6; }
      b.a += b.vx * dt / b.r;
      b.sq *= Math.pow(0.002, dt);
    }
    for (i = 0; i < balls.length; i++) for (j = i + 1; j < balls.length; j++) {
      var A = balls[i], B = balls[j], dx = B.x - A.x, dy = B.y - A.y, d2 = dx * dx + dy * dy, m = A.r + B.r;
      if (d2 >= m * m || d2 === 0) continue;
      var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, ov = (m - d) / 2;
      A.x -= nx * ov; A.y -= ny * ov; B.x += nx * ov; B.y += ny * ov;
      var rv = (B.vx - A.vx) * nx + (B.vy - A.vy) * ny;
      if (rv < 0) { var imp = -(1 + 0.62) * rv / 2; A.vx -= imp * nx; A.vy -= imp * ny; B.vx += imp * nx; B.vy += imp * ny; if (-rv > 500) { A.sq = Math.max(A.sq, 0.12); B.sq = Math.max(B.sq, 0.12); } }
    }
  }
  function sprite(b) {
    var d = DPR(), pad = 4, S = Math.ceil((b.r * 2 + pad * 2) * d);
    var cv = document.createElement('canvas'); cv.width = S; cv.height = S;
    var c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.translate(b.r + pad, b.r + pad);
    c.beginPath(); c.arc(0, 0, b.r, 0, Math.PI * 2); c.fillStyle = b.c; c.fill(); c.lineWidth = 3; c.strokeStyle = INK; c.stroke();
    if (b.txt) { c.font = '900 ' + Math.round(b.r * 1.05) + 'px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = INK; c.fillText(b.txt, 0, b.r * 0.06); }
    b.img = cv; b.half = b.r + pad;
  }
  function drawBalls() {
    hctx.clearRect(0, 0, HW, HH);
    for (var i = 0; i < balls.length; i++) {
      var b = balls[i];
      if (b.y + b.r < -10) continue;
      if (!b.img) sprite(b);
      hctx.save();
      hctx.translate(b.x, b.y + b.r);
      hctx.scale(1 + b.sq, 1 - b.sq);
      hctx.translate(0, -b.r);
      hctx.save(); hctx.rotate(b.a); hctx.drawImage(b.img, -b.half, -b.half, b.half * 2, b.half * 2); hctx.restore();
      hctx.beginPath(); hctx.arc(-b.r * 0.38, -b.r * 0.4, b.r * 0.17, 0, Math.PI * 2); hctx.fillStyle = 'rgba(255,255,255,.75)'; hctx.fill();
      hctx.restore();
    }
  }
  function heroLoop(now) {
    if (!heroOn || document.hidden || still()) { hRun = false; return; }
    var dt = Math.min(0.033, (now - hLast) / 1000); hLast = now;
    physics(dt / 2); physics(dt / 2);
    drawBalls();
    requestAnimationFrame(heroLoop);
  }
  function heroStart() { if (!hRun && heroOn && !document.hidden && !still()) { hRun = true; hLast = performance.now(); requestAnimationFrame(heroLoop); } }
  function heroSettle() {
    for (var s = 0; s < 420; s++) physics(1 / 60);
    balls.forEach(function (b) { b.sq = 0; });
    drawBalls();
  }
  if (hero && bc) {
    heroSize(); makeBalls();
    if (still()) heroSettle(); else heroStart();
    new IntersectionObserver(function (es) { heroOn = es[0].isIntersecting; if (heroOn) heroStart(); }).observe(hero);
    var rt;
    window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { var ow = HW; heroSize(); if (Math.abs(ow - HW) > 80) makeBalls(); if (still()) heroSettle(); }, 160); });
    hero.addEventListener('pointermove', function (e) {
      if (still()) return;
      var r = bc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      balls.forEach(function (b) { var dx = b.x - x, dy = b.y - y, d = Math.sqrt(dx * dx + dy * dy), m = b.r + 50; if (d < m && d > 0) { b.vx += dx / d * 260; b.vy += dy / d * 260 - 80; } });
      heroStart();
    }, { passive: true });
    hero.addEventListener('pointerdown', function (e) {
      if (still()) return;
      var r = bc.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      balls.forEach(function (b) { var dx = b.x - x, dy = b.y - y; if (dx * dx + dy * dy < (b.r + 10) * (b.r + 10)) { b.vy = -rand(1100, 1500); b.vx += rand(-260, 260); b.sq = 0.3; } });
      heroStart();
    }, { passive: true });
    window.addEventListener('scroll', function () {
      var y = window.scrollY, dv = y - scrollPrev; scrollPrev = y;
      if (!heroOn || still() || Math.abs(dv) < 4) return;
      var kick = Math.min(900, Math.abs(dv) * 14);
      balls.forEach(function (b) { if (R() < 0.5 && b.y + b.r > floorY - 4) { b.vy = -kick * rand(0.5, 1); b.vx += rand(-120, 120); } });
      heroStart();
    }, { passive: true });
    window.addEventListener('lp-calm', function () { if (still()) heroSettle(); else heroStart(); });
  }

  /* ================= 3) 마지막 물 ================= */
  var fin = document.getElementById('start');
  var wc = document.getElementById('water');
  var wctx = null, WW = 0, WH = 0, wOn = false, wRun = false, wLast = 0, wT = 0, wb = [], acc = 0;
  function wSize() { var r = fin.getBoundingClientRect(); WW = r.width; WH = r.height; wctx = fit(wc, WW, WH); }
  function wLevel() {
    if (still()) return WH * 0.42;
    var r = fin.getBoundingClientRect(), vh = window.innerHeight;
    var p = Math.min(1, Math.max(0, (vh - r.top) / (vh + r.height)));
    var fill = Math.min(1, Math.max(0, (p - 0.12) / 0.4));
    fill = fill * fill * (3 - 2 * fill);
    return WH * (1.04 - 0.66 * fill);
  }
  function fy(x, T, lv) { return lv + 9 * Math.sin((x - 80 * T) * 6.283 / 260) + 3 * Math.sin((x + 40 * T) * 6.283 / 110 + 1.3); }
  function by(x, T, lv) { return lv - 14 + 11 * Math.sin((x + 50 * T) * 6.283 / 360 + 2) + 3 * Math.sin((x - 30 * T) * 6.283 / 140 + 0.4); }
  function wPath(fn, T, lv) { var p = new Path2D(); p.moveTo(-2, WH + 2); for (var x = -2; x <= WW + 10; x += 8) p.lineTo(x, fn(x, T, lv)); p.lineTo(WW + 10, WH + 2); p.closePath(); return p; }
  function wDraw(dt) {
    var lv = wLevel(), T = wT;
    wctx.clearRect(0, 0, WW, WH);
    wctx.fillStyle = '#9AD8FF'; wctx.fill(wPath(by, T, lv));
    // 도카: 수면 위에 떠서 오르내린다
    var cx = WW * 0.78, s = Math.min(0.62, WW / 900), surf = fy(cx, T, lv);
    var slope = (fy(cx + 18, T, lv) - fy(cx - 18, T, lv)) / 36;
    wctx.save();
    wctx.translate(cx, surf + 30 * s + (still() ? 0 : Math.sin(T * 2.3) * 3));
    wctx.rotate(Math.atan(slope) * 0.9);
    wctx.scale(s, s); wctx.translate(-120, -150);
    wctx.fillStyle = '#4A8DFF'; wctx.fill(DOKA); wctx.lineWidth = 7; wctx.strokeStyle = INK; wctx.stroke(DOKA);
    wctx.fillStyle = INK; wctx.beginPath(); wctx.arc(94, 100, 15.5, 0, 6.283); wctx.arc(146, 100, 15.5, 0, 6.283); wctx.fill();
    wctx.fillStyle = '#fff'; wctx.beginPath(); wctx.arc(89, 95, 4.6, 0, 6.283); wctx.arc(141, 95, 4.6, 0, 6.283); wctx.fill();
    wctx.beginPath(); wctx.moveTo(90, 142); wctx.bezierCurveTo(100, 170, 140, 170, 150, 142); wctx.lineWidth = 11.5; wctx.lineCap = 'round'; wctx.strokeStyle = '#fff'; wctx.stroke();
    wctx.restore();
    wctx.fillStyle = '#4A8DFF'; wctx.fill(wPath(fy, T, lv));
    wctx.beginPath(); for (var x = -2; x <= WW + 10; x += 8) { var yy = fy(x, T, lv); if (x === -2) wctx.moveTo(x, yy); else wctx.lineTo(x, yy); }
    wctx.lineWidth = 3; wctx.strokeStyle = INK; wctx.stroke();
    if (still()) return;
    acc += dt * (WW < 700 ? 7 : 14);
    while (acc >= 1) { acc -= 1; if (wb.length < 46) { var r = 3 + 12 * Math.pow(R(), 2); wb.push({ x: rand(14, WW - 14), y: WH + r + rand(0, 30), r: r, v: 90 + r * 9 + rand(0, 40), ph: rand(0, 6), pop: 0 }); } }
    for (var i = wb.length - 1; i >= 0; i--) {
      var b = wb[i];
      if (b.pop) { b.pop += dt; var k = b.pop / 0.25; if (k >= 1) { wb.splice(i, 1); continue; } wctx.globalAlpha = 1 - k; wctx.beginPath(); wctx.arc(b.x, b.y, b.r * (1 + k * 1.4), 0, 6.283); wctx.lineWidth = 2; wctx.strokeStyle = '#fff'; wctx.stroke(); wctx.globalAlpha = 1; continue; }
      b.y -= b.v * dt; b.x += Math.sin(wT * 3 + b.ph) * 0.4;
      var top = fy(b.x, T, lv);
      if (b.y - b.r <= top) { b.y = top; b.pop = 0.0001; continue; }
      wctx.beginPath(); wctx.arc(b.x, b.y, b.r, 0, 6.283); wctx.fillStyle = 'rgba(255,255,255,.22)'; wctx.fill(); wctx.lineWidth = 2; wctx.strokeStyle = 'rgba(255,255,255,.95)'; wctx.stroke();
    }
  }
  function wLoop(now) {
    if (!wOn || document.hidden || still()) { wRun = false; return; }
    var dt = Math.min(0.05, (now - wLast) / 1000); wLast = now; wT += dt;
    wDraw(dt);
    requestAnimationFrame(wLoop);
  }
  function wStart() { if (!wRun && wOn && !document.hidden && !still()) { wRun = true; wLast = performance.now(); requestAnimationFrame(wLoop); } }
  if (fin && wc) {
    wSize();
    wDraw(0);
    new IntersectionObserver(function (es) { wOn = es[0].isIntersecting; if (wOn) { wSize(); wStart(); } }, { rootMargin: '100px 0px' }).observe(fin);
    window.addEventListener('resize', function () { wSize(); if (still()) wDraw(0); });
    window.addEventListener('lp-calm', function () { if (still()) { wSize(); wDraw(0); } else wStart(); });
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { heroStart(); wStart(); start(); }
  });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { balls.forEach(function (b) { b.img = null; }); if (still()) { if (hctx) drawBalls(); if (wctx) wDraw(0); } });
})();
