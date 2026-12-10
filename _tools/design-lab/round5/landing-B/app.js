/* ==========================================================================
   립랩 LP-B 「색의 교실」 인터랙션 & 스크롤 모션 엔진
   - 바닐라 JS · dpr <= 2 · document.hidden 시 정지 · prefers-reduced-motion 완전 대응
   - transform/opacity 중심 스크롤 모션, 방문 무작위 배치, 물리 충돌 캔버스,
     포인터 기포·음절 팝, L1 물결 차오름, 숨은 빼꼼 도카
   ========================================================================== */
(function () {
  'use strict';

  var NS = 'http://www.w3.org/2000/svg';
  var TAU = Math.PI * 2;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };

  // 첫 화면 진입 보장
  document.documentElement.classList.add('m-enter-done');

  // ── 1. 흐르는 띠 복제 및 멈춤 단추 ──
  ['1', '2'].forEach(function (id) {
    var src = $('[data-ribbon-src="' + id + '"]');
    var clone = $('[data-ribbon-clone="' + id + '"]');
    if (src && clone) clone.innerHTML = src.innerHTML;
  });
  $$('[data-ribbon-pause]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var band = document.getElementById(btn.getAttribute('data-ribbon-pause'));
      if (!band) return;
      var paused = band.classList.toggle('is-paused');
      btn.setAttribute('aria-pressed', String(paused));
      btn.textContent = paused ? '▶' : '❚❚';
      btn.setAttribute('aria-label', paused ? '흐르는 띠 다시 움직이기' : '흐르는 띠 멈추기');
    });
  });

  // ── 2. 포인터 기포 & 클릭 음절 팝 캔버스 (유휴 시 rAF 0) ──
  var fxCanvas = $('#pointer-fx-canvas');
  var fxCtx = fxCanvas ? fxCanvas.getContext('2d') : null;
  var fxW = 0, fxH = 0, fxDpr = 1;
  var fxBubbles = [];
  var fxSyls = [];
  var fxRings = [];
  var fxRunning = false;
  var fxLastSpawn = 0;
  var PALETTE = ['#155DFC', '#FF7852', '#9EF542', '#FFE042', '#6D28D9', '#FF9EBB', '#67E3FF'];
  var SYLS = ['소', '조', '바', '파', '사', '자', '우', '유', '고', '초'];

  function resizeFx() {
    if (!fxCanvas) return;
    fxDpr = Math.min(window.devicePixelRatio || 1, 2);
    fxW = window.innerWidth;
    fxH = window.innerHeight;
    fxCanvas.width = Math.round(fxW * fxDpr);
    fxCanvas.height = Math.round(fxH * fxDpr);
    if (fxCtx) fxCtx.setTransform(fxDpr, 0, 0, fxDpr, 0, 0);
  }
  resizeFx();
  window.addEventListener('resize', resizeFx, { passive: true });

  function startFxLoop() {
    if (reduce || fxRunning || document.hidden || !fxCtx) return;
    fxRunning = true;
    var last = performance.now();
    function tick(now) {
      if (document.hidden || reduce) {
        fxRunning = false;
        return;
      }
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      fxCtx.clearRect(0, 0, fxW, fxH);

      // 기포 업데이트
      for (var i = fxBubbles.length - 1; i >= 0; i--) {
        var b = fxBubbles[i];
        b.life -= dt;
        b.y -= b.vy * dt;
        b.x += Math.sin(now * 0.006 + b.phase) * 18 * dt;
        if (b.life <= 0) {
          fxBubbles.splice(i, 1);
          continue;
        }
        var alpha = clamp(b.life / b.maxLife, 0, 1);
        fxCtx.save();
        fxCtx.globalAlpha = alpha * 0.85;
        fxCtx.fillStyle = b.color;
        fxCtx.beginPath();
        fxCtx.arc(b.x, b.y, b.r, 0, TAU);
        fxCtx.fill();
        fxCtx.lineWidth = 2;
        fxCtx.strokeStyle = '#101828';
        fxCtx.stroke();
        fxCtx.fillStyle = 'rgba(255,255,255,0.65)';
        fxCtx.beginPath();
        fxCtx.arc(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.28, 0, TAU);
        fxCtx.fill();
        fxCtx.restore();
      }

      // 터짐 링 업데이트
      for (var r = fxRings.length - 1; r >= 0; r--) {
        var rg = fxRings[r];
        rg.life -= dt;
        rg.rad += 140 * dt;
        if (rg.life <= 0) {
          fxRings.splice(r, 1);
          continue;
        }
        fxCtx.save();
        fxCtx.globalAlpha = clamp(rg.life / rg.maxLife, 0, 1);
        fxCtx.strokeStyle = rg.color;
        fxCtx.lineWidth = 3;
        fxCtx.beginPath();
        fxCtx.arc(rg.x, rg.y, rg.rad, 0, TAU);
        fxCtx.stroke();
        fxCtx.restore();
      }

      // 튀어나오는 음절 칩 업데이트
      for (var j = fxSyls.length - 1; j >= 0; j--) {
        var s = fxSyls[j];
        s.life -= dt;
        s.vy += 420 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vrot * dt;
        if (s.life <= 0) {
          fxSyls.splice(j, 1);
          continue;
        }
        var sa = clamp(s.life / 0.35, 0, 1);
        fxCtx.save();
        fxCtx.globalAlpha = sa;
        fxCtx.translate(s.x, s.y);
        fxCtx.rotate(s.rot);
        fxCtx.fillStyle = s.bg;
        fxCtx.strokeStyle = '#101828';
        fxCtx.lineWidth = 2.5;
        fxCtx.beginPath();
        fxCtx.roundRect(-20, -20, 40, 40, 11);
        fxCtx.fill();
        fxCtx.stroke();
        fxCtx.fillStyle = s.fg;
        fxCtx.font = '900 20px "Wanted Sans Variable", "Pretendard Variable", sans-serif';
        fxCtx.textAlign = 'center';
        fxCtx.textBaseline = 'middle';
        fxCtx.fillText(s.ch, 0, 1);
        fxCtx.restore();
      }

      if (fxBubbles.length || fxSyls.length || fxRings.length) {
        requestAnimationFrame(tick);
      } else {
        fxRunning = false;
      }
    }
    requestAnimationFrame(tick);
  }

  function spawnBubble(x, y) {
    if (reduce || fxBubbles.length > 42) return;
    var r = 6 + Math.random() * 10;
    fxBubbles.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y + (Math.random() - 0.5) * 16,
      r: r,
      vy: 36 + Math.random() * 52,
      phase: Math.random() * TAU,
      color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
      life: 0.9 + Math.random() * 0.6,
      maxLife: 1.5
    });
    startFxLoop();
  }

  function burstAt(x, y, forcedSyl) {
    if (reduce) return;
    var col = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    fxRings.push({ x: x, y: y, rad: 8, color: col, life: 0.34, maxLife: 0.34 });
    for (var i = 0; i < 6; i++) spawnBubble(x, y);
    var count = forcedSyl ? 1 : 2;
    for (var k = 0; k < count; k++) {
      if (fxSyls.length > 24) break;
      var bg = PALETTE[Math.floor(Math.random() * PALETTE.length)];
      var darkBg = bg === '#155DFC' || bg === '#6D28D9';
      fxSyls.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.5) * 210,
        vy: -170 - Math.random() * 140,
        rot: (Math.random() - 0.5) * 0.5,
        vrot: (Math.random() - 0.5) * 4,
        ch: forcedSyl || SYLS[Math.floor(Math.random() * SYLS.length)],
        bg: bg,
        fg: darkBg ? '#FFFFFF' : '#101828',
        life: 0.95 + Math.random() * 0.35
      });
    }
    startFxLoop();
  }

  if (!reduce) {
    window.addEventListener('pointermove', function (e) {
      var now = performance.now();
      if (now - fxLastSpawn < 65) return;
      fxLastSpawn = now;
      spawnBubble(e.clientX, e.clientY);
    }, { passive: true });

    window.addEventListener('pointerdown', function (e) {
      if (e.target && e.target.closest && e.target.closest('#physics-canvas')) return;
      burstAt(e.clientX, e.clientY);
    }, { passive: true });
  }

  // ── 3. 방문마다 달라지는 무작위 교실 배치 (스티커·등장 방식·음절 순서) ──
  var STICKER_SLOTS = {
    'hero-main': [
      { top: '12px', right: '14px' },
      { top: '76px', right: '26px' }
    ],
    'hero-art': [
      { top: '10px', left: '10px' },
      { bottom: '10px', right: '10px' }
    ],
    'scenes-head': [
      { top: '12px', right: '16px' },
      { bottom: '12px', right: '24px' }
    ],
    'feat-0': [{ top: '14px', right: '14px' }],
    'feat-1': [{ top: '14px', right: '14px' }],
    'feat-2': [{ top: '14px', right: '14px' }],
    'feat-3': [{ top: '14px', right: '14px' }],
    'assemble-head': [{ top: '14px', right: '16px' }],
    'fit-head': [{ top: '14px', right: '16px' }]
  };

  var CHIP_STYLES = [
    { bg: '#FFE042', fg: '#101828', cls: '' },
    { bg: '#9EF542', fg: '#101828', cls: 'sticker-chip--circle' },
    { bg: '#FF7852', fg: '#101828', cls: 'sticker-chip--pill' },
    { bg: '#67E3FF', fg: '#101828', cls: '' },
    { bg: '#FF9EBB', fg: '#101828', cls: 'sticker-chip--circle' },
    { bg: '#6D28D9', fg: '#FFFFFF', cls: 'sticker-chip--pill' },
    { bg: '#155DFC', fg: '#FFFFFF', cls: '' }
  ];

  var ANIM_MODES = ['fold', 'slide', 'pop', 'tilt'];

  function shuffleArr(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function randomizeClassroom(withBurst) {
    // 1) 섹션별 등장 방식 무작위 배정
    $$('.bento-sec').forEach(function (sec) {
      var mode = ANIM_MODES[Math.floor(Math.random() * ANIM_MODES.length)];
      sec.setAttribute('data-anim-mode', mode);
    });

    // 2) 스티커 & 음절 칩 무작위 색·글자·각도 배치
    var pool = shuffleArr(SYLS.concat(['★', '●', '♪', '소·조', '바·파']));
    var idx = 0;
    $$('[data-stickers]').forEach(function (layer) {
      var key = layer.getAttribute('data-stickers');
      var slots = STICKER_SLOTS[key] || [];
      layer.textContent = '';
      slots.forEach(function (pos) {
        var st = CHIP_STYLES[Math.floor(Math.random() * CHIP_STYLES.length)];
        var label = pool[idx % pool.length];
        idx++;
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'sticker-chip ' + st.cls;
        chip.textContent = label;
        chip.setAttribute('aria-label', label + ' 스티커 눌러서 기포 터뜨리기');
        var rot = ((Math.random() * 16) - 8).toFixed(1) + 'deg';
        chip.style.setProperty('--chip-bg', st.bg);
        chip.style.setProperty('--chip-fg', st.fg);
        chip.style.setProperty('--rot', rot);
        if (pos.top) chip.style.top = pos.top;
        if (pos.right) chip.style.right = pos.right;
        if (pos.bottom) chip.style.bottom = pos.bottom;
        if (pos.left) chip.style.left = pos.left;
        chip.addEventListener('click', function (ev) {
          ev.stopPropagation();
          var r = chip.getBoundingClientRect();
          burstAt(r.left + r.width / 2, r.top + r.height / 2, label.charAt(0));
        });
        layer.appendChild(chip);
      });
    });

    // 3) 음절 짝 순서 무작위 섞기
    var pairGrid = $('#pair-grid');
    if (pairGrid) {
      var cards = shuffleArr($$('.pair-block', pairGrid));
      cards.forEach(function (c) { pairGrid.appendChild(c); });
    }

    if (withBurst) {
      burstAt(window.innerWidth * 0.72, 64);
    }
  }

  randomizeClassroom(false);

  var shuffleBtn = $('#shuffle-btn');
  if (shuffleBtn) {
    shuffleBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      randomizeClassroom(true);
    });
  }

  // ── 4. 파형 생성기 (소·조·초·고 고유 특성) ──
  function rng(seed) {
    var s = seed;
    return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }

  function buildWave(kind) {
    var x0 = 10, x1 = 510, cy = 70, A = 52, N = 220;
    var seeds = { so: 11, jo: 29, cho: 47, go: 73 };
    var consEnds = { so: 0.42, jo: 0.35, cho: 0.44, go: 0.28 };
    var r = rng(seeds[kind] || 11);
    var consEnd = consEnds[kind] || 0.4;
    var P = [];
    for (var i = 0; i <= N; i++) {
      var t = i / N, x = x0 + (x1 - x0) * t, y = 0, env = 0, vow = false;
      if (t < consEnd) {
        if (kind === 'so') {
          var k = t / consEnd;
          env = (0.24 + 0.12 * Math.sin(k * Math.PI)) * Math.min(1, (1 - k) / 0.1);
          y = Math.sin(t * TAU * 44 + r() * 1.1) * env * (0.65 + 0.55 * r());
        } else if (kind === 'jo') {
          if (t < 0.14) { env = 0; y = 0; }
          else {
            var kj = (t - 0.14) / (consEnd - 0.14);
            env = 0.52 * Math.exp(-kj * 3) * Math.min(1, kj * 12) * Math.min(1, (1 - kj) / 0.12);
            y = Math.sin(t * TAU * 52 + r() * 1.1) * env * (0.65 + 0.55 * r());
          }
        } else if (kind === 'cho') {
          if (t < 0.12) { env = 0; y = 0; }
          else {
            var kc = (t - 0.12) / (consEnd - 0.12);
            env = 0.84 * Math.exp(-kc * 2.1) * Math.min(1, kc * 16) * Math.min(1, (1 - kc) / 0.1);
            y = Math.sin(t * TAU * 58 + r() * 1.3) * env * (0.65 + 0.55 * r());
          }
        } else {
          if (t < 0.16) { env = 0; y = 0; }
          else {
            var kg = (t - 0.16) / (consEnd - 0.16);
            env = 0.64 * Math.exp(-kg * 5.2) * Math.min(1, kg * 18);
            y = Math.sin(t * TAU * 22 + r() * 0.7) * env;
          }
        }
      } else {
        vow = true;
        var u = (t - consEnd) / (1 - consEnd);
        env = 0.95 * (1 - Math.exp(-u * 10)) * Math.exp(-u * 1.6);
        y = env * (Math.sin(u * TAU * 5.2) + 0.16 * Math.sin(u * TAU * 10.4 + 0.6));
      }
      P.push({ x: x, y: cy - y * A, env: env, vow: vow });
    }
    var cons = P.filter(function (p) { return !p.vow; });
    var vowel = P.filter(function (p) { return p.vow; });
    cons.push(vowel[0]);
    var line = function (arr) { return arr.map(function (p, i) { return (i ? 'L' : 'M') + f1(p.x) + ' ' + f1(p.y); }).join(''); };
    var poly = function (arr) {
      var top = arr.map(function (p, i) { return (i ? 'L' : 'M') + f1(p.x) + ' ' + f1(cy - p.env * A); }).join('');
      var bot = arr.slice().reverse().map(function (p) { return 'L' + f1(p.x) + ' ' + f1(cy + p.env * A); }).join('');
      return top + bot + 'Z';
    };
    return { cons: line(cons), vow: line(vowel), fill: poly(cons), ghost: poly(vowel), bx: x0 + (x1 - x0) * consEnd, frac: consEnd, x0: x0, x1: x1, cy: cy };
  }

  function svgEl(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }

  function mountWave(svg, kindOverride) {
    var kind = kindOverride || svg.getAttribute('data-wave') || 'so';
    var d = buildWave(kind);
    svg.textContent = '';
    svg.appendChild(svgEl('path', { 'class': 'w-ghost', d: d.ghost }));
    svg.appendChild(svgEl('path', { 'class': 'w-fill', d: d.fill }));
    svg.appendChild(svgEl('path', { 'class': 'w-base', d: 'M' + d.x0 + ' ' + d.cy + 'H' + d.x1 }));
    var c = svgEl('path', { 'class': 'w-cons', d: d.cons, pathLength: '1' });
    var v = svgEl('path', { 'class': 'w-vow', d: d.vow, pathLength: '1' });
    c.style.strokeDasharray = '1'; c.style.strokeDashoffset = '0';
    v.style.strokeDasharray = '1'; v.style.strokeDashoffset = '0';
    svg.appendChild(c); svg.appendChild(v);
    svg.appendChild(svgEl('line', { 'class': 'w-cur', x1: d.bx, x2: d.bx, y1: 10, y2: 130 }));
    svg.appendChild(svgEl('circle', { 'class': 'w-dot', cx: d.bx, cy: 10, r: 6 }));
    svg.classList.add('drawn');
    svg._w = { c: c, v: v, frac: d.frac };
  }

  function drawWave(svg, dur) {
    var w = svg._w; if (!w) return;
    if (reduce || !w.c.animate) {
      w.c.style.strokeDashoffset = '0'; w.v.style.strokeDashoffset = '0';
      svg.classList.add('drawn');
      return;
    }
    var total = dur || 760;
    svg.classList.remove('drawn');
    [w.c, w.v].forEach(function (p) {
      p.getAnimations().forEach(function (a) { a.cancel(); });
      p.style.strokeDashoffset = '1';
    });
    var d1 = total * w.frac, d2 = total * (1 - w.frac);
    w.c.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: d1, easing: 'cubic-bezier(0.22,1,0.36,1)', fill: 'forwards' });
    w.v.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: d2, delay: d1, easing: 'cubic-bezier(0.22,1,0.36,1)', fill: 'forwards' });
    setTimeout(function () { svg.classList.add('drawn'); }, d1);
  }

  $$('svg[data-wave]').forEach(function (s) { mountWave(s); });

  // 첫 화면 살아 있는 요소: 소 / 조
  var wread = $('#wread');
  $$('[data-wave-btn]').forEach(function (btn) {
    btn.addEventListener('click', function (ev) {
      var kind = btn.getAttribute('data-wave-btn');
      $$('[data-wave-btn]').forEach(function (b) { b.setAttribute('aria-pressed', String(b === btn)); });
      var targetSvg = $('#live svg[data-wave="' + kind + '"]');
      if (targetSvg) drawWave(targetSvg, 780);
      if (wread) {
        wread.textContent = kind === 'so'
          ? '‘소’는 이 사이 바람이 길게 깔린 뒤 모음 ㅗ가 크게 열려요.'
          : '‘조’는 잠깐 멈췄다 짧고 또렷하게 터진 뒤 모음 ㅗ가 이어져요.';
      }
      var r = btn.getBoundingClientRect();
      burstAt(r.left + r.width / 2, r.top + r.height / 2, kind === 'so' ? '소' : '조');
      ev.stopPropagation();
    });
  });

  // ── 5. 기능 4종 고정 휴대폰 & 색 교실 전환 ──
  var featSec = $('#features');
  var featTabs = $$('.feat-tab');
  var storyPanels = $$('.feat-story-panel');
  var phoneScreens = $$('.app-screen[data-phone]');
  var phoneTitle = $('#phone-title');
  var PHONE_TITLES = ['01 듣기 미리보기', '02 독화 미리보기', '03 말하기 미리보기', '04 대화 카드 미리보기'];
  var activeFeat = 0;
  var manualFeatUntil = 0;

  function setFeature(idx) {
    idx = clamp(idx, 0, 3);
    if (idx === activeFeat && featSec && featSec.getAttribute('data-active-feat') === String(idx)) return;
    activeFeat = idx;
    if (featSec) featSec.setAttribute('data-active-feat', String(idx));
    featTabs.forEach(function (t) { t.setAttribute('aria-selected', String(Number(t.getAttribute('data-f')) === idx)); });
    storyPanels.forEach(function (p) { p.classList.toggle('is-active', Number(p.getAttribute('data-f')) === idx); });
    phoneScreens.forEach(function (s) { s.classList.toggle('is-active', Number(s.getAttribute('data-phone')) === idx); });
    if (phoneTitle) phoneTitle.textContent = PHONE_TITLES[idx];
  }

  featTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var idx = Number(tab.getAttribute('data-f'));
      manualFeatUntil = performance.now() + 1800;
      setFeature(idx);
    });
  });

  // 휴대폰 0: 듣기 미리보기
  var listenSvg = $('svg[data-listen="1"]');
  var listenCons = $('#listen-cons');
  var listenDur = $('#listen-dur');
  var listenHint = $('#listen-hint');
  var listenHintBtn = $('#listen-hint-btn');
  var listenReplay = $('#listen-replay');
  var curListenOpt = 'so';
  var curListenSpeed = 'normal';
  var LISTEN_META = {
    so: { cons: '첫소리 ㅅ (긴 마찰)', hint: '입모양 힌트: ㅅ은 이 사이로 바람을 가늘게 내보내며 시작해요.' },
    jo: { cons: '첫소리 ㅈ (짧은 파찰)', hint: '입모양 힌트: ㅈ은 혀끝이 입천장에 닿았다 짧게 터지며 열려요.' },
    cho: { cons: '첫소리 ㅊ (거센 바람)', hint: '입모양 힌트: ㅊ은 ㅈ보다 숨이 세게 쏟아지며 시작해요.' },
    go: { cons: '첫소리 ㄱ (목 안쪽 파열)', hint: '입모양 힌트: ㄱ은 입술 변화 없이 목 안쪽에서 짧게 울려요.' }
  };

  function updateListen(redraw) {
    var m = LISTEN_META[curListenOpt] || LISTEN_META.so;
    if (listenCons) listenCons.textContent = m.cons;
    if (listenDur) listenDur.textContent = (curListenSpeed === 'slow' ? '0.75배 천천히' : '보통 속도') + ' · 모음 ㅗ';
    if (listenHint) listenHint.textContent = m.hint;
    if (listenSvg) {
      mountWave(listenSvg, curListenOpt);
      if (redraw) drawWave(listenSvg, curListenSpeed === 'slow' ? 1100 : 720);
    }
  }

  $$('[data-opt]').forEach(function (b) {
    b.addEventListener('click', function () {
      curListenOpt = b.getAttribute('data-opt');
      $$('[data-opt]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      updateListen(true);
    });
  });
  $$('[data-speed]').forEach(function (b) {
    b.addEventListener('click', function () {
      curListenSpeed = b.getAttribute('data-speed');
      $$('[data-speed]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      updateListen(true);
    });
  });
  if (listenReplay) listenReplay.addEventListener('click', function () { updateListen(true); });
  if (listenHintBtn && listenHint) {
    listenHintBtn.addEventListener('click', function () {
      var open = listenHint.hidden;
      listenHint.hidden = !open;
      listenHintBtn.setAttribute('aria-pressed', String(open));
    });
  }

  // 휴대폰 1: 독화 미리보기 + L1 물 차오름 캔버스
  var LIP_DATA = {
    '우유': ['1음절 ‘우’ — 입술을 앞으로 둥글게 모아요.', '2음절 ‘유’ — 둥근 입모양을 유지하며 부드럽게 이어가요.'],
    '오이': ['1음절 ‘오’ — 입술을 둥글게 모아요.', '2음절 ‘이’ — 입꼬리를 양옆으로 길게 당겨요.'],
    '여우': ['1음절 ‘여’ — 입을 위아래로 부드럽게 벌려요.', '2음절 ‘우’ — 입술을 앞으로 동그랗게 모아 닫아요.'],
    '아기': ['1음절 ‘아’ — 턱을 내려 입을 크게 벌려요.', '2음절 ‘기’ — 입꼬리를 옆으로 좁히며 마무리해요.']
  };
  var lipGuideView = $('#lip-guide-view');
  var lipLoadView = $('#lip-load-view');
  var lipQt = $('#lip-qt');
  var lipWordTitle = $('#lip-word-title');
  var lipWordDesc = $('#lip-word-desc');
  var l1PreviewActive = false;

  $$('[data-lip-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      var mode = b.getAttribute('data-lip-tab');
      $$('[data-lip-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      var isLoad = mode === 'load';
      if (lipGuideView) lipGuideView.hidden = isLoad;
      if (lipLoadView) lipLoadView.hidden = !isLoad;
      if (lipQt) lipQt.textContent = isLoad ? '물이 차오르며 남은 준비를 알려 줘요' : '낱말별 입모양 변화를 글로 봐요';
      l1PreviewActive = isLoad;
      if (isLoad) startL1Preview();
    });
  });

  $$('[data-lip-word]').forEach(function (b) {
    b.addEventListener('click', function () {
      var w = b.getAttribute('data-lip-word');
      $$('[data-lip-word]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (lipWordTitle) lipWordTitle.textContent = w;
      if (lipWordDesc && LIP_DATA[w]) {
        lipWordDesc.innerHTML = LIP_DATA[w].map(function (line) { return '<li>' + line + '</li>'; }).join('');
      }
    });
  });

  // L1 물결·기포 캔버스 공용 렌더러 (독화 미리보기 + 마지막 섹션)
  function createWaterScene(canvas, opts) {
    var ctx = canvas ? canvas.getContext('2d') : null;
    if (!ctx) return { drawOnce: function () {}, start: function () {} };
    var bubbles = [];
    var t = 0;
    var running = false;
    var W = 0, H = 0, dpr = 1;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      var rect = canvas.getBoundingClientRect();
      W = Math.max(10, rect.width);
      H = Math.max(10, rect.height);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function drawFrame(dt) {
      if (W < 20 || H < 20) resize();
      t += dt;
      ctx.clearRect(0, 0, W, H);
      var levelFrac = opts.levelFn ? opts.levelFn(t) : 0.48;
      var lv = H * levelFrac;

      // 뒤 물결
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (var x = 0; x <= W + 8; x += 8) {
        var y1 = lv - 10 + Math.sin((x + t * 48) * TAU / 280) * 8;
        ctx.lineTo(x, y1);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = opts.backColor || 'rgba(103, 227, 255, 0.85)';
      ctx.fill();

      // 앞 물결
      ctx.beginPath();
      ctx.moveTo(0, H);
      for (var x2 = 0; x2 <= W + 8; x2 += 8) {
        var y2 = lv + Math.sin((x2 - t * 68) * TAU / 210) * 7 + Math.sin((x2 + t * 32) * TAU / 110) * 2.5;
        ctx.lineTo(x2, y2);
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fillStyle = opts.frontColor || 'rgba(21, 93, 252, 0.82)';
      ctx.fill();

      // 기포
      if (!reduce && bubbles.length < (opts.maxBubbles || 24) && Math.random() < 0.25) {
        bubbles.push({
          x: 12 + Math.random() * (W - 24),
          y: H + 8,
          r: 3 + Math.random() * 8,
          vy: 42 + Math.random() * 55,
          popped: 0
        });
      }
      for (var i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i];
        if (!b.popped) {
          b.y -= b.vy * dt;
          if (b.y < lv + 4) b.popped = 0.01;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, TAU);
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = 'rgba(255,255,255,0.92)';
          ctx.stroke();
        } else {
          b.popped += dt * 4;
          if (b.popped >= 1) { bubbles.splice(i, 1); continue; }
          ctx.beginPath();
          ctx.arc(b.x, lv, b.r * (1 + b.popped * 1.4), 0, TAU);
          ctx.strokeStyle = 'rgba(255,255,255,' + (1 - b.popped).toFixed(2) + ')';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
    }

    function loop(last) {
      if (!running || document.hidden || (opts.keepRunning && !opts.keepRunning())) {
        running = false;
        return;
      }
      var now = performance.now();
      var dt = Math.min(0.05, (now - last) / 1000);
      drawFrame(dt);
      if (opts.onTick) opts.onTick(t);
      requestAnimationFrame(function () { loop(now); });
    }

    window.addEventListener('resize', resize, { passive: true });
    return {
      drawOnce: function () { resize(); drawFrame(0.016); },
      start: function () {
        resize();
        if (reduce) { drawFrame(0.016); return; }
        if (running) return;
        running = true;
        loop(performance.now());
      }
    };
  }

  var l1PctEl = $('#l1-pct-num');
  var l1Preview = createWaterScene($('#l1-preview-canvas'), {
    backColor: 'rgba(255, 196, 38, 0.72)',
    frontColor: 'rgba(255, 120, 82, 0.85)',
    maxBubbles: 18,
    levelFn: function (t) { return 0.78 - ((t * 0.16) % 0.52); },
    keepRunning: function () { return l1PreviewActive; },
    onTick: function (t) {
      if (l1PctEl) l1PctEl.textContent = String(Math.round(35 + ((t * 16) % 60)));
    }
  });
  function startL1Preview() { l1Preview.start(); }

  // 휴대폰 2: 말하기 미리보기
  var SPEAK_ITEMS = [
    { cnt: '2/6 문장', html: '천천히 말씀해 <strong>주세요</strong>', score: 82, syls: ['천천히', '말씀해', '주세요'], t: 'M10 85C60 85 78 36 130 38S192 72 232 44S284 32 310 60', m: 'M10 89C60 87 80 42 132 44S194 74 234 45S284 34 310 62' },
    { cnt: '3/6 문장', html: '예약 확인 <strong>부탁해요</strong>', score: 88, syls: ['예약', '확인', '부탁해요'], t: 'M10 74C64 42 110 42 158 64S230 30 310 52', m: 'M10 78C64 46 112 48 160 66S232 34 310 56' },
    { cnt: '4/6 문장', html: '글로 적어 <strong>주시겠어요</strong>', score: 79, syls: ['글로', '적어', '주시겠어요'], t: 'M10 62C70 84 128 32 184 56S250 76 310 38', m: 'M10 66C70 80 130 38 186 58S252 72 310 44' }
  ];
  var speakIdx = 0;
  var speakCnt = $('#speak-cnt'), speakPhrase = $('#speak-phrase'), speakScore = $('#speak-score'), speakSyls = $('#speak-syls');
  var pBand = $('#pitch-band'), pTarget = $('#pitch-target'), pMine = $('#pitch-mine');
  var mirrorBtn = $('#mirror-btn'), mirrorNote = $('#mirror-note');

  function renderSpeak(animateLine) {
    var it = SPEAK_ITEMS[speakIdx];
    if (speakCnt) speakCnt.textContent = it.cnt;
    if (speakPhrase) speakPhrase.innerHTML = it.html;
    if (speakScore) speakScore.textContent = String(it.score);
    if (speakSyls) speakSyls.innerHTML = '<span>' + it.syls[0] + '</span><span>' + it.syls[1] + '</span><b>' + it.syls[2] + '</b>';
    if (pBand) pBand.setAttribute('d', it.t);
    if (pTarget) pTarget.setAttribute('d', it.t);
    if (pMine) {
      pMine.setAttribute('d', it.m);
      if (animateLine && !reduce && pMine.animate) {
        pMine.setAttribute('pathLength', '1');
        pMine.style.strokeDasharray = '1';
        pMine.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 720, easing: 'cubic-bezier(0.22,1,0.36,1)', fill: 'forwards' });
      }
    }
  }
  var speakRedraw = $('#speak-redraw'), speakNext = $('#speak-next');
  if (speakRedraw) speakRedraw.addEventListener('click', function () { renderSpeak(true); });
  if (speakNext) speakNext.addEventListener('click', function () { speakIdx = (speakIdx + 1) % SPEAK_ITEMS.length; renderSpeak(true); });
  if (mirrorBtn && mirrorNote) {
    mirrorBtn.addEventListener('click', function () {
      var open = mirrorNote.hidden;
      mirrorNote.hidden = !open;
      mirrorBtn.setAttribute('aria-pressed', String(open));
    });
  }

  // 휴대폰 3: 대화 카드 / 상황 대화
  var SIT_DATA = [
    { cards: ['접수할 때 글로<br>적어 주세요', '진료 순서를<br>화면으로 알려 주세요'], heard: '“성함과 생년월일 말씀해 주세요.”', replies: ['“생년월일이라고 하셨나요?”', '“천천히 글로 적어 주세요.”'], fb: ['들은 부분을 짚어 되물으면 상대가 핵심만 또렷하게 답해 줘요.', '글로 보여 달라고 요청하는 문장도 바로 꺼내 쓸 수 있어요.'] },
    { cards: ['입금할 금액을<br>화면에 적어 주세요', '마스크를 잠시<br>내려 주실 수 있나요'], heard: '“신분증과 통장 함께 주시겠어요?”', replies: ['“신분증이랑 통장이요?”', '“종이에 적어 주실래요?”'], fb: ['핵심 단어 둘만 되물으면 창구에서 바로 확인돼요.', '짧고 분명한 요청으로 대화 피로를 줄여요.'] },
    { cards: ['서류 이름을<br>메모로 적어 주세요', '창구 번호를<br>손으로 가리켜 주세요'], heard: '“등본은 3번 창구에서 받으세요.”', replies: ['“3번 창구 맞나요?”', '“글씨로 한 번만 적어 주세요.”'], fb: ['숫자만 짚어 확인하면 다시 묻는 부담이 줄어요.', '소리가 울리는 로비에서도 글로 정확히 확인해요.'] },
    { cards: ['포장으로<br>부탁드릴게요', '영수증 번호를<br>보여 주세요'], heard: '“매장에서 드세요, 포장하세요?”', replies: ['“포장해 주세요.”', '“메뉴판 가리켜서 고를게요.”'], fb: ['소음이 큰 식당에서도 짧은 문장으로 빠르게 소통해요.', '큰 글씨 카드를 바로 보여 줄 수도 있어요.'] }
  ];
  var curSit = 0, curCardIdx = 0;
  var talkCardView = $('#talk-card-view'), talkSitView = $('#talk-sit-view');
  var demoCard = $('#demo-card'), demoFlip = $('#demo-flip'), demoNext = $('#demo-next');
  var sitHeard = $('#sit-heard'), sitReplies = $('#sit-replies'), sitFb = $('#sit-fb');

  function renderSit() {
    var d = SIT_DATA[curSit];
    if (demoCard) {
      demoCard.innerHTML = d.cards[curCardIdx % d.cards.length];
      demoCard.classList.remove('is-flipped');
    }
    if (demoFlip) demoFlip.setAttribute('aria-pressed', 'false');
    if (sitHeard) sitHeard.innerHTML = '<strong>상대</strong> ' + d.heard;
    if (sitReplies) {
      sitReplies.innerHTML = d.replies.map(function (r, i) {
        return '<button type="button" class="sbtn" data-reply="' + i + '" aria-pressed="' + (i === 0) + '">' + r + '</button>';
      }).join('');
      $$('[data-reply]', sitReplies).forEach(function (rb) {
        rb.addEventListener('click', function () {
          var ri = Number(rb.getAttribute('data-reply'));
          $$('[data-reply]', sitReplies).forEach(function (x) { x.setAttribute('aria-pressed', String(x === rb)); });
          if (sitFb) sitFb.textContent = d.fb[ri];
        });
      });
    }
    if (sitFb) sitFb.textContent = d.fb[0];
  }
  $$('[data-talk-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      var mode = b.getAttribute('data-talk-tab');
      $$('[data-talk-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (talkCardView) talkCardView.hidden = mode !== 'card';
      if (talkSitView) talkSitView.hidden = mode !== 'sit';
    });
  });
  $$('[data-sit-idx]').forEach(function (b) {
    b.addEventListener('click', function () {
      curSit = Number(b.getAttribute('data-sit-idx'));
      curCardIdx = 0;
      $$('[data-sit-idx]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      renderSit();
    });
  });
  if (demoFlip && demoCard) {
    demoFlip.addEventListener('click', function () {
      var flipped = demoCard.classList.toggle('is-flipped');
      demoFlip.setAttribute('aria-pressed', String(flipped));
    });
  }
  if (demoNext) {
    demoNext.addEventListener('click', function () {
      curCardIdx++;
      renderSit();
    });
  }

  // ── 6. 나에게 맞춤 인터랙션 (#fit) ──
  var FIT_PRESETS = [
    { title: '듣기 4단계 · 소음 속 낱말', meta: '7분 · 15문항', desc: '카페·병원 배경 소리 속에서 비슷한 말소리를 구별해요.', badge: '소음 환경 듣기부터 바로 시작해요', stg: { listen: '4단계', lip: '2단계', speak: '선택', talk: '회의' } },
    { title: '듣기 3단계 · ㅅ과 ㅈ', meta: '5분 · 12문항', desc: '입모양이 비슷한 ㅅ·ㅈ 소리를 눈으로 먼저 구별해요.', badge: '소 ↔ 조 파형 비교부터 바로 시작해요', stg: { listen: '3단계', lip: '1단계', speak: '선택', talk: '병원' } },
    { title: '듣기 1단계 · 소리 모양 익히기', meta: '5분 · 10문항', desc: '길이·크기 차이가 큰 소리부터 천천히 눈으로 확인해요.', badge: '0.75배 속도와 파형 안내를 켜 둬요', stg: { listen: '1단계', lip: '1단계', speak: '선택', talk: '병원' } },
    { title: '독화 & 대화 카드 우선 추천', meta: '5분 · 글·입모양 중심', desc: '듣기·말하기는 접어 두고 독화와 현장 대화 카드를 맨 앞에 둬요.', badge: '소리 없이도 모든 화면을 바로 써요', stg: { listen: '접어 둠', lip: '1단계', speak: '접어 둠', talk: '대화 카드' } },
    { title: '가벼운 첫 연습 · 5분 둘러보기', meta: '5분 · 8문항', desc: '부담 없이 소·조 파형과 대화 카드를 하나씩 체험해 봐요.', badge: '언제든 내 수준을 다시 바꿀 수 있어요', stg: { listen: '2단계', lip: '1단계', speak: '선택', talk: '병원' } }
  ];

  $$('[data-fit-idx]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var idx = Number(btn.getAttribute('data-fit-idx'));
      var p = FIT_PRESETS[idx] || FIT_PRESETS[1];
      $$('[data-fit-idx]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === btn)); });
      var t = $('#fit-rec-title'), m = $('#fit-rec-meta'), d = $('#fit-rec-desc'), bg = $('#fit-rec-badge');
      if (t) t.textContent = p.title;
      if (m) m.textContent = p.meta;
      if (d) d.textContent = p.desc;
      if (bg) bg.textContent = p.badge;
      $$('[data-fit-stg]').forEach(function (el) {
        var k = el.getAttribute('data-fit-stg');
        if (p.stg[k]) el.textContent = p.stg[k];
      });
    });
  });

  // ── 7. 스크롤 연동 모션그래픽 엔진 (passive scroll -> rAF) ──
  var scenesSec = $('#scenes');
  var morphPath = $('#morph-wave-path');
  var assembleSec = $('#assemble');
  var dokaTrack = $('#doka-track');
  var dokaRoller = $('#doka-roller');
  var dokaRollerUse = dokaRoller ? dokaRoller.querySelector('use') : null;
  var ROLLER_POSES = ['#d-cheer', '#d-think', '#d-happy', '#d-rest'];
  var scrollScheduled = false;

  function sectionProgress(el) {
    if (!el) return 0;
    var rect = el.getBoundingClientRect();
    var vh = window.innerHeight || 900;
    var span = Math.max(1, rect.height - vh);
    if (rect.height <= vh * 1.05) {
      return clamp((vh - rect.top) / (vh + rect.height), 0, 1);
    }
    return clamp(-rect.top / span, 0, 1);
  }

  function updateMorphWave(p) {
    if (!morphPath) return;
    // 스크롤에 따라 잔잔한 파형이 또렷한 리듬 파형·도형으로 자란다
    var amp = 6 + Math.sin(p * Math.PI) * 20;
    var freq = 3 + p * 7;
    var pts = [];
    for (var i = 0; i <= 48; i++) {
      var u = i / 48;
      var x = (u * 1200).toFixed(1);
      var env = Math.sin(u * Math.PI);
      var y = (30 - Math.sin(u * TAU * freq + p * 6) * amp * env).toFixed(1);
      pts.push((i === 0 ? 'M' : 'L') + x + ' ' + y);
    }
    morphPath.setAttribute('d', pts.join(' '));
  }

  function onScrollFrame() {
    scrollScheduled = false;
    var isDesktop = window.innerWidth >= 1024;

    // 1) 당사자 장면: 키네틱 글자, 파형 변형, 3개 색 블록 순차 펼침
    if (scenesSec) {
      var sp = sectionProgress(scenesSec);
      scenesSec.style.setProperty('--p', sp.toFixed(3));
      scenesSec.style.setProperty('--s0', clamp(sp * 3.2, 0, 1).toFixed(3));
      scenesSec.style.setProperty('--s1', clamp((sp - 0.16) * 3.0, 0, 1).toFixed(3));
      scenesSec.style.setProperty('--s2', clamp((sp - 0.34) * 3.0, 0, 1).toFixed(3));
      updateMorphWave(sp);
    }

    // 2) 기능 4종: 스크롤에 맞춰 색 교실 & 고정 휴대폰 화면 자동 전환 (PC 고정 무대)
    if (featSec) {
      var fp = sectionProgress(featSec);
      featSec.style.setProperty('--p', fp.toFixed(3));
      if (isDesktop && !reduce && performance.now() > manualFeatUntil) {
        var idx = Math.min(3, Math.floor(fp * 4));
        setFeature(idx);
      }
    }

    // 3) 음절 조립 + 도카 굴러가기
    if (assembleSec) {
      var ap = sectionProgress(assembleSec);
      var snapP = reduce ? 1 : clamp(ap * 1.45, 0, 1);
      assembleSec.style.setProperty('--ap', snapP.toFixed(3));
      if (dokaTrack && dokaRoller && !reduce) {
        var maxX = Math.max(0, dokaTrack.clientWidth - 104);
        dokaRoller.style.setProperty('--roll-x', (ap * maxX).toFixed(1) + 'px');
        dokaRoller.style.setProperty('--roll-deg', (ap * 720).toFixed(1) + 'deg');
        if (dokaRollerUse) {
          var pose = ROLLER_POSES[Math.min(3, Math.floor(ap * 4))];
          if (dokaRollerUse.getAttribute('href') !== pose) dokaRollerUse.setAttribute('href', pose);
        }
      }
    }

    // 4) 일반 섹션 부드러운 변형 진행률 (--vis)
    var vh = window.innerHeight || 900;
    if (window.scrollY + vh >= document.documentElement.scrollHeight - 200) hidePeek();
    $$('.anim-item').forEach(function (item) {
      var r = item.getBoundingClientRect();
      var v = reduce ? 1 : clamp((vh - r.top) / (vh * 0.45), 0, 1);
      item.style.setProperty('--vis', v.toFixed(3));
    });
  }

  function requestScrollTick() {
    if (scrollScheduled) return;
    scrollScheduled = true;
    requestAnimationFrame(onScrollFrame);
  }

  window.addEventListener('scroll', requestScrollTick, { passive: true });
  window.addEventListener('resize', requestScrollTick, { passive: true });
  onScrollFrame();

  // ── 8. 손에 반응하는 2D 물리 충돌 캔버스 교실 (#physics-canvas) ──
  var physCanvas = $('#physics-canvas');
  var physCtx = physCanvas ? physCanvas.getContext('2d') : null;
  var physBodies = [];
  var physW = 0, physH = 0, physDpr = 1;
  var physPaused = reduce;
  var physVisible = false;
  var physRunning = false;
  var physPtr = { x: -999, y: -999, active: false };

  var PHYS_SPECS = [
    { ch: '소', bg: '#155DFC', fg: '#FFFFFF', shape: 'circle', r: 34 },
    { ch: '조', bg: '#FF7852', fg: '#101828', shape: 'square', r: 32 },
    { ch: '바', bg: '#FFE042', fg: '#101828', shape: 'circle', r: 31 },
    { ch: '파', bg: '#6D28D9', fg: '#FFFFFF', shape: 'pill', r: 32 },
    { ch: '사', bg: '#9EF542', fg: '#101828', shape: 'circle', r: 30 },
    { ch: '자', bg: '#FF9EBB', fg: '#101828', shape: 'square', r: 30 },
    { ch: '우', bg: '#67E3FF', fg: '#101828', shape: 'pill', r: 29 },
    { ch: '유', bg: '#FFC426', fg: '#101828', shape: 'square', r: 30 },
    { ch: '고', bg: '#C7E3FF', fg: '#101828', shape: 'circle', r: 28 },
    { ch: '초', bg: '#D8BFFF', fg: '#101828', shape: 'square', r: 28 },
    { ch: '★', bg: '#FFE042', fg: '#101828', shape: 'circle', r: 24 },
    { ch: '♪', bg: '#9EF542', fg: '#101828', shape: 'circle', r: 24 }
  ];

  function resizePhysics() {
    if (!physCanvas || !physCtx) return;
    physDpr = Math.min(window.devicePixelRatio || 1, 2);
    var rect = physCanvas.getBoundingClientRect();
    physW = Math.max(240, rect.width);
    physH = Math.max(200, rect.height);
    physCanvas.width = Math.round(physW * physDpr);
    physCanvas.height = Math.round(physH * physDpr);
    physCtx.setTransform(physDpr, 0, 0, physDpr, 0, 0);
    if (!physBodies.length) {
      PHYS_SPECS.forEach(function (sp, i) {
        physBodies.push({
          x: 42 + Math.random() * Math.max(120, physW - 84),
          y: 40 + Math.random() * Math.max(80, physH - 120),
          vx: (Math.random() - 0.5) * 260,
          vy: (Math.random() - 0.5) * 180,
          r: sp.r,
          rot: (Math.random() - 0.5) * 0.7,
          vrot: (Math.random() - 0.5) * 2.2,
          ch: sp.ch,
          bg: sp.bg,
          fg: sp.fg,
          shape: sp.shape
        });
      });
      // 첫 프레임부터 자연스럽게 쌓이고 튕기는 물리 상태로 가볍게 미리 전개
      for (var w = 0; w < 16; w++) stepPhysics(0.02);
    }
    drawPhysics();
  }

  function stepPhysics(dt) {
    var g = 520;
    for (var i = 0; i < physBodies.length; i++) {
      var a = physBodies[i];
      a.vy += g * dt;
      // 포인터 밀어내기
      if (physPtr.active) {
        var dxp = a.x - physPtr.x;
        var dyp = a.y - physPtr.y;
        var dp = Math.hypot(dxp, dyp);
        if (dp > 1 && dp < 110) {
          var f = (1 - dp / 110) * 680;
          a.vx += (dxp / dp) * f * dt;
          a.vy += (dyp / dp) * f * dt;
        }
      }
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.vrot * dt;
      a.vx *= 0.994;
      a.vy *= 0.994;
      a.vrot *= 0.985;

      // 벽 충돌
      if (a.x - a.r < 6) { a.x = 6 + a.r; a.vx = Math.abs(a.vx) * 0.78; }
      if (a.x + a.r > physW - 6) { a.x = physW - 6 - a.r; a.vx = -Math.abs(a.vx) * 0.78; }
      if (a.y - a.r < 6) { a.y = 6 + a.r; a.vy = Math.abs(a.vy) * 0.78; }
      if (a.y + a.r > physH - 6) { a.y = physH - 6 - a.r; a.vy = -Math.abs(a.vy) * 0.72; a.vx *= 0.95; }
    }

    // 탄성 원-원 충돌
    for (var i2 = 0; i2 < physBodies.length; i2++) {
      for (var j = i2 + 1; j < physBodies.length; j++) {
        var b1 = physBodies[i2], b2 = physBodies[j];
        var dx = b2.x - b1.x, dy = b2.y - b1.y;
        var dist = Math.hypot(dx, dy);
        var minD = b1.r + b2.r + 2;
        if (dist > 0.001 && dist < minD) {
          var nx = dx / dist, ny = dy / dist;
          var overlap = (minD - dist) * 0.5;
          b1.x -= nx * overlap; b1.y -= ny * overlap;
          b2.x += nx * overlap; b2.y += ny * overlap;
          var rvx = b2.vx - b1.vx, rvy = b2.vy - b1.vy;
          var vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            var imp = -0.82 * vn;
            b1.vx -= imp * nx; b1.vy -= imp * ny;
            b2.vx += imp * nx; b2.vy += imp * ny;
            b1.vrot += (Math.random() - 0.5) * 0.6;
            b2.vrot += (Math.random() - 0.5) * 0.6;
          }
        }
      }
    }
  }

  function drawPhysics() {
    if (!physCtx) return;
    physCtx.clearRect(0, 0, physW, physH);

    // 밝은 격자 칠판 배경 점
    physCtx.fillStyle = 'rgba(16, 24, 40, 0.08)';
    for (var gx = 24; gx < physW; gx += 32) {
      for (var gy = 24; gy < physH; gy += 32) {
        physCtx.beginPath();
        physCtx.arc(gx, gy, 1.8, 0, TAU);
        physCtx.fill();
      }
    }

    for (var i = 0; i < physBodies.length; i++) {
      var b = physBodies[i];
      physCtx.save();
      physCtx.translate(b.x, b.y);
      physCtx.rotate(b.rot);
      physCtx.fillStyle = b.bg;
      physCtx.strokeStyle = '#101828';
      physCtx.lineWidth = 2.5;
      if (b.shape === 'circle') {
        physCtx.beginPath();
        physCtx.arc(0, 0, b.r, 0, TAU);
        physCtx.fill();
        physCtx.stroke();
      } else if (b.shape === 'pill') {
        physCtx.beginPath();
        physCtx.roundRect(-b.r * 1.2, -b.r * 0.85, b.r * 2.4, b.r * 1.7, b.r);
        physCtx.fill();
        physCtx.stroke();
      } else {
        physCtx.beginPath();
        physCtx.roundRect(-b.r, -b.r, b.r * 2, b.r * 2, 14);
        physCtx.fill();
        physCtx.stroke();
      }
      physCtx.fillStyle = b.fg;
      physCtx.font = '900 24px "Wanted Sans Variable", "Pretendard Variable", sans-serif';
      physCtx.textAlign = 'center';
      physCtx.textBaseline = 'middle';
      physCtx.fillText(b.ch, 0, 1);
      physCtx.restore();
    }
  }

  function startPhysicsLoop() {
    if (physRunning || physPaused || !physVisible || document.hidden || reduce) return;
    physRunning = true;
    var last = performance.now();
    function tick(now) {
      if (physPaused || !physVisible || document.hidden || reduce) {
        physRunning = false;
        return;
      }
      var dt = Math.min(0.033, (now - last) / 1000);
      last = now;
      stepPhysics(dt);
      drawPhysics();
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  if (physCanvas) {
    setTimeout(resizePhysics, 0);
    window.addEventListener('resize', resizePhysics, { passive: true });
    physCanvas.addEventListener('pointermove', function (e) {
      var r = physCanvas.getBoundingClientRect();
      physPtr.x = e.clientX - r.left;
      physPtr.y = e.clientY - r.top;
      physPtr.active = true;
    }, { passive: true });
    physCanvas.addEventListener('pointerleave', function () { physPtr.active = false; });
    physCanvas.addEventListener('pointerdown', function (e) {
      var r = physCanvas.getBoundingClientRect();
      var lx = e.clientX - r.left, ly = e.clientY - r.top;
      // 새 음절 도형 추가(최대 16개 유지) + 주변 튕기기
      physBodies.forEach(function (b) {
        var dx = b.x - lx, dy = b.y - ly;
        var d = Math.max(12, Math.hypot(dx, dy));
        if (d < 150) { b.vx += (dx / d) * 280; b.vy -= 260; }
      });
      var sp = PHYS_SPECS[Math.floor(Math.random() * PHYS_SPECS.length)];
      if (physBodies.length >= 16) physBodies.shift();
      physBodies.push({
        x: clamp(lx, 36, physW - 36),
        y: clamp(ly, 36, physH - 36),
        vx: (Math.random() - 0.5) * 200,
        vy: -240,
        r: sp.r,
        rot: (Math.random() - 0.5) * 0.5,
        vrot: (Math.random() - 0.5) * 3,
        ch: sp.ch, bg: sp.bg, fg: sp.fg, shape: sp.shape
      });
      burstAt(e.clientX, e.clientY, sp.ch);
      drawPhysics();
    });

    var shakeBtn = $('#physics-shake');
    if (shakeBtn) {
      shakeBtn.addEventListener('click', function () {
        physBodies.forEach(function (b) {
          b.vx = (Math.random() - 0.5) * 440;
          b.vy = -260 - Math.random() * 260;
          b.vrot = (Math.random() - 0.5) * 5;
        });
        if (physPaused) drawPhysics();
      });
    }
    var pauseBtn = $('#physics-pause');
    if (pauseBtn) {
      if (reduce) {
        pauseBtn.setAttribute('aria-pressed', 'true');
        pauseBtn.textContent = '움직임 다시 켜기';
      }
      pauseBtn.addEventListener('click', function () {
        physPaused = !physPaused;
        pauseBtn.setAttribute('aria-pressed', String(physPaused));
        pauseBtn.textContent = physPaused ? '움직임 다시 켜기' : '움직임 멈추기';
        if (!physPaused) startPhysicsLoop();
      });
    }
  }

  // ── 9. 마지막 섹션 L1 물결·기포 캔버스 (#l1-final-canvas) ──
  var finalVisible = false;
  var l1Final = createWaterScene($('#l1-final-canvas'), {
    backColor: 'rgba(103, 227, 255, 0.72)',
    frontColor: 'rgba(21, 93, 252, 0.80)',
    maxBubbles: 30,
    levelFn: function (t) { return 0.54 + Math.sin(t * 0.8) * 0.04; },
    keepRunning: function () { return finalVisible; }
  });
  l1Final.drawOnce();

  // IntersectionObserver로 보이는 캔버스만 구동 (성능 최적화)
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.target === physCanvas) {
          physVisible = e.isIntersecting;
          if (physVisible) startPhysicsLoop();
        }
        if (e.target.id === 'start') {
          finalVisible = e.isIntersecting;
          if (finalVisible) l1Final.start();
        }
      });
    }, { threshold: 0.05 });
    if (physCanvas) io.observe(physCanvas);
    var startSec = $('#start');
    if (startSec) io.observe(startSec);
  }

  // 탭 숨김 시 정지, 복귀 시 재개
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) {
      if (physVisible && !physPaused) startPhysicsLoop();
      if (finalVisible) l1Final.start();
      if (l1PreviewActive) l1Preview.start();
    }
  });

  // ── 10. 숨은 재미: 가장자리에서 가끔 빼꼼 나오는 2D 도카 ──
  var peekBtn = $('#peek-doka');
  var peekMsg = $('#peek-msg');
  var peekUse = peekBtn ? peekBtn.querySelector('use') : null;
  var PEEK_LINES = [
    { msg: '빼꼼! 소와 조 눌러 봤어요?', pose: '#d-cheer' },
    { msg: '여기도 도카! 교실 섞기 해 보세요', pose: '#d-happy' },
    { msg: '하루 5분이면 충분해요!', pose: '#d-think' },
    { msg: '지치면 잠깐 쉬어 가도 돼요', pose: '#d-rest' }
  ];
  var PEEK_SIDES = ['right', 'left', 'bottom'];
  var peekTimer = null;

  function hidePeek() {
    if (peekBtn) peekBtn.classList.remove('is-peeking');
  }

  function showPeek() {
    if (reduce || document.hidden || !peekBtn) return;
    var nearBottom = (window.scrollY + window.innerHeight) >= (document.documentElement.scrollHeight - 220);
    if (nearBottom) { hidePeek(); return; }
    var pick = PEEK_LINES[Math.floor(Math.random() * PEEK_LINES.length)];
    var side = PEEK_SIDES[Math.floor(Math.random() * PEEK_SIDES.length)];
    peekBtn.setAttribute('data-side', side);
    if (peekMsg) peekMsg.textContent = pick.msg;
    if (peekUse) peekUse.setAttribute('href', pick.pose);
    peekBtn.classList.add('is-peeking');
    clearTimeout(peekTimer);
    peekTimer = setTimeout(hidePeek, 4800);
  }

  if (peekBtn && !reduce) {
    peekBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var r = peekBtn.getBoundingClientRect();
      burstAt(r.left + r.width / 2, r.top + r.height / 2, '도');
      if (peekUse) peekUse.setAttribute('href', '#d-happy');
      if (peekMsg) peekMsg.textContent = '반가워요! 같이 시작해 봐요';
      clearTimeout(peekTimer);
      peekTimer = setTimeout(hidePeek, 1200);
    });
    // 가끔만 출몰 (첫 등장 6.5초 뒤, 이후 19~28초 간격)
    setTimeout(function scheduleNextPeek() {
      showPeek();
      setTimeout(scheduleNextPeek, 19000 + Math.random() * 9000);
    }, 6500);
  }
})();
