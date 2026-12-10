/* 립랩 서비스 소개 페이지 동작: 바닐라 JS · IntersectionObserver · Canvas (round4/loading2 L1 물 차오름·기포)
   - 웹 시안과 같은 시안 바꾸기(bc1·bc2·bc3, localStorage 'liplab.theme')
   - 소/조 파형 비교(살아 있는 요소), 기능 4종 모든 단추 실제 동작(소·조·초·고 고유 파형, 독화 L1/안내, 말하기 문장 전환, 상황 대화/카드 전환)
   - prefers-reduced-motion이면 이동 없이 정지 최종 상태만 보여 준다. */
(function () {
  'use strict';
  var root = document.documentElement;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  var TAU = Math.PI * 2;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var mix = function (a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  var rgba = function (c, a) { return 'rgba(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ',' + (a == null ? 1 : a) + ')'; };
  var WHITE = [255, 255, 255];

  function parseColor(s, fb) {
    var str = String(s || '').trim();
    if (str.charAt(0) === '#') {
      var h = str.length === 4 ? str[1] + str[1] + str[2] + str[2] + str[3] + str[3] : str.slice(1);
      var n = parseInt(h, 16);
      if (!isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    var m = str.match(/[\d.]+/g);
    return m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : (fb || [21, 93, 252]);
  }
  function getWaterPalette() {
    var cs = getComputedStyle(root);
    var base = parseColor(cs.getPropertyValue('--c-accent') || cs.getPropertyValue('--wave-a'), [21, 93, 252]);
    var bg = cs.getPropertyValue('--c-bg').trim() || '#F3F4F6';
    return {
      bg: bg,
      tone: function (t) { return mix(base, WHITE, t); }
    };
  }

  /* ───────── 시안 바꾸기 (BC1·BC2·BC3, 웹 시안과 공유) ───────── */
  var KEY = 'liplab.theme';
  var ALIAS = { '1': 'bc1', '2': 'bc2', '3': 'bc3', 'bc1': 'bc1', 'bc2': 'bc2', 'bc3': 'bc3' };
  var onThemeCallbacks = [];
  function setTheme(raw) {
    var t = ALIAS[String(raw || '').toLowerCase()] || 'bc1';
    root.setAttribute('data-theme', t);
    $$('[data-theme-btn]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-theme-btn') === t));
    });
    try { localStorage.setItem(KEY, t); } catch (e) {}
    onThemeCallbacks.forEach(function (fn) { fn(); });
  }
  var q = /[?&]theme=(bc[123]|[123])/i.exec(location.search);
  var saved = null; try { saved = localStorage.getItem(KEY); } catch (e) {}
  setTheme(q ? q[1] : (saved || 'bc1'));
  $$('[data-theme-btn]').forEach(function (b) {
    b.addEventListener('click', function () { setTheme(b.getAttribute('data-theme-btn')); });
  });

  /* ───────── 파형 만들기 (소·조·초·고 고유 특성 반영) ───────── */
  function rng(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function f1(v) { return (Math.round(v * 10) / 10).toString(); }
  function build(kind) {
    var x0 = 10, x1 = 510, cy = 70, A = 54, N = 260;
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
          env = (0.22 + 0.1 * Math.sin(k * Math.PI)) * Math.min(1, (1 - k) / 0.1);
          y = Math.sin(t * TAU * 47 + r() * 1.2) * env * (0.6 + 0.6 * r());
        } else if (kind === 'jo') {
          if (t < 0.15) { env = 0; y = 0; }
          else {
            var kj = (t - 0.15) / (consEnd - 0.15);
            env = 0.48 * Math.exp(-kj * 3) * Math.min(1, kj * 12) * Math.min(1, (1 - kj) / 0.12);
            y = Math.sin(t * TAU * 55 + r() * 1.2) * env * (0.6 + 0.6 * r());
          }
        } else if (kind === 'cho') {
          if (t < 0.12) { env = 0; y = 0; }
          else {
            var kc = (t - 0.12) / (consEnd - 0.12);
            env = 0.82 * Math.exp(-kc * 2.1) * Math.min(1, kc * 16) * Math.min(1, (1 - kc) / 0.1);
            y = Math.sin(t * TAU * 62 + r() * 1.4) * env * (0.65 + 0.55 * r());
          }
        } else {
          /* go: 무음 폐쇄 뒤 짧고 묵직한 저주파 파열 */
          if (t < 0.16) { env = 0; y = 0; }
          else {
            var kg = (t - 0.16) / (consEnd - 0.16);
            env = 0.62 * Math.exp(-kg * 5.2) * Math.min(1, kg * 18);
            y = Math.sin(t * TAU * 22 + r() * 0.7) * env;
          }
        }
      } else {
        vow = true;
        var u = (t - consEnd) / (1 - consEnd);
        env = 0.95 * (1 - Math.exp(-u * 10)) * Math.exp(-u * 1.6);
        y = env * (Math.sin(u * TAU * 5.2) + 0.16 * Math.sin(u * TAU * 10.4 + 0.6));
        if (kind === 'jo') y *= 0.94;
        if (kind === 'go') y *= 0.9;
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
  function el(name, attrs) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    return n;
  }
  function mount(svg, kindOverride) {
    var kind = kindOverride || svg.getAttribute('data-wave');
    var d = build(kind);
    svg.textContent = '';
    svg.appendChild(el('path', { 'class': 'w-ghost', d: d.ghost }));
    svg.appendChild(el('path', { 'class': 'w-fill', d: d.fill }));
    svg.appendChild(el('path', { 'class': 'w-base', d: 'M' + d.x0 + ' ' + d.cy + 'H' + d.x1 }));
    var c = el('path', { 'class': 'w-cons', d: d.cons, pathLength: '1' });
    var v = el('path', { 'class': 'w-vow', d: d.vow, pathLength: '1' });
    [c, v].forEach(function (p) { p.style.strokeDasharray = '1'; p.style.strokeDashoffset = '1'; });
    svg.appendChild(c); svg.appendChild(v);
    svg.appendChild(el('line', { 'class': 'w-cur', x1: d.bx, x2: d.bx, y1: 8, y2: 132 }));
    svg.appendChild(el('circle', { 'class': 'w-dot', cx: d.bx, cy: 8, r: 6 }));
    svg._w = { c: c, v: v, frac: d.frac };
    return svg;
  }
  function show(svg) {
    var w = svg._w; if (!w) return;
    w.c.style.strokeDashoffset = '0'; w.v.style.strokeDashoffset = '0';
    svg.classList.add('drawn');
  }
  function draw(svg, total) {
    var w = svg._w; if (!w) return;
    total = total || 820;
    if (reduce || !w.c.animate) { show(svg); return; }
    svg.classList.remove('drawn');
    [w.c, w.v].forEach(function (p) { p.getAnimations().forEach(function (a) { a.cancel(); }); p.style.strokeDashoffset = '1'; });
    var ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    var d1 = total * w.frac, d2 = total * (1 - w.frac);
    w.c.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: d1, easing: ease, fill: 'forwards' });
    w.v.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: d2, delay: d1, easing: ease, fill: 'forwards' });
    setTimeout(function () { svg.classList.add('drawn'); }, d1);
  }
  $$('svg[data-wave]').forEach(function (s) { mount(s); });
  $$('svg[data-static]').forEach(show);

  /* ───────── 0. 헤더 높이 동기화(200% 확대 대응) & 시작하기 버튼 경쟁 방지 ───────── */
  var hdr = $('.hdr');
  var hdrCta = $('#hdr-cta');
  var heroCtaEl = $('.hero-cta');
  var finalCtaEl = $('#start .btn');
  function syncHdrHeight() {
    if (!hdr) return;
    var h = Math.ceil(hdr.getBoundingClientRect().height);
    if (h > 0) root.style.setProperty('--hdr-h', h + 'px');
  }
  syncHdrHeight();
  if (hdr && typeof ResizeObserver === 'function') {
    new ResizeObserver(syncHdrHeight).observe(hdr);
  }
  window.addEventListener('resize', syncHdrHeight);
  if (hdr && hdrCta && 'IntersectionObserver' in window) {
    var ctaVis = { hero: true, end: false };
    var syncHdrCta = function () {
      var show = !ctaVis.hero && !ctaVis.end;
      hdr.classList.toggle('show-cta', show);
      if (show) {
        hdrCta.removeAttribute('aria-hidden');
        hdrCta.removeAttribute('tabindex');
      } else {
        hdrCta.setAttribute('aria-hidden', 'true');
        hdrCta.setAttribute('tabindex', '-1');
      }
    };
    syncHdrCta();
    var hio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.target === heroCtaEl) ctaVis.hero = e.isIntersecting;
        if (e.target === finalCtaEl) ctaVis.end = e.isIntersecting;
      });
      syncHdrCta();
    }, { threshold: 0.05 });
    if (heroCtaEl) hio.observe(heroCtaEl);
    if (finalCtaEl) hio.observe(finalCtaEl);
  }

  /* ───────── 1. 살아 있는 요소: 소와 조 ───────── */
  var heroState = { so: false, jo: false };
  var wread = $('#wread');
  var READ = {
    so: '‘소’의 ㅅ은 바람 새는 소리가 먼저 길게 이어지고, 그다음에 모음이 나와요.',
    jo: '‘조’의 ㅈ은 잠깐 조용했다가 짧게 터지고, 그다음에 모음이 나와요.',
    both: '첫소리 구간이 달라요. ㅅ은 길고 고르게 이어지고, ㅈ은 조용했다가 짧게 터져요. 소리 없이 눈으로 구별해요.'
  };
  function heroPress(kind) {
    var btn = $('[data-wave-btn="' + kind + '"]');
    var box = $('[data-wave-box="' + kind + '"]');
    var svg = $('svg[data-wave="' + kind + '"]', box);
    btn.setAttribute('aria-pressed', 'true');
    box.classList.add('drawn');
    heroState[kind] = true;
    draw(svg, 860);
    wread.textContent = (heroState.so && heroState.jo) ? READ.both : READ[kind];
  }
  $$('[data-wave-btn]').forEach(function (b) { b.addEventListener('click', function () { heroPress(b.getAttribute('data-wave-btn')); }); });
  if (reduce) { heroPress('so'); heroPress('jo'); }
  else { setTimeout(function () { if (!heroState.so && !heroState.jo) heroPress('so'); }, 450); }

  /* ───────── 2. 기능 1 (듣기): 소·조·초·고 고유 파형 비교 + 속도 + 입모양 힌트 ───────── */
  var listenSvg = $('svg[data-listen]');
  var listenCons = $('#listen-cons');
  var listenHint = $('#listen-hint');
  var listenHintBtn = $('#listen-hint-btn');
  var listenDur = $('#listen-dur');
  var listenSpeed = 820;
  var LISTEN_INFO = {
    so: { label: '첫소리 ㅅ (긴 마찰)', hint: '입모양 힌트: ㅅ은 이 사이로 바람을 가늘게 내보내며 시작해요.' },
    jo: { label: '첫소리 ㅈ (짧은 터짐)', hint: '입모양 힌트: ㅈ은 혀끝을 윗잇몸에 댔다가 짧게 떼며 시작해요.' },
    cho: { label: '첫소리 ㅊ (센 숨 터짐)', hint: '입모양 힌트: ㅊ은 ㅈ보다 숨을 훨씬 세게 내보내며 터뜨려요.' },
    go: { label: '첫소리 ㄱ (낮은 파열)', hint: '입모양 힌트: ㄱ은 입 안쪽에서 혀 뒤를 올렸다 짧게 열어요.' }
  };
  if (listenSvg) {
    show(listenSvg);
    var opts = $$('[data-opt]');
    opts.forEach(function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-opt');
        opts.forEach(function (x) {
          x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false');
        });
        b.classList.add('sel'); b.setAttribute('aria-pressed', 'true');
        if (listenCons && LISTEN_INFO[k]) listenCons.textContent = LISTEN_INFO[k].label;
        if (listenHint && LISTEN_INFO[k]) listenHint.textContent = LISTEN_INFO[k].hint;
        mount(listenSvg, k);
        draw(listenSvg, listenSpeed);
      });
    });
    $$('[data-speed]').forEach(function (b) {
      b.addEventListener('click', function () {
        var slow = b.getAttribute('data-speed') === 'slow';
        listenSpeed = slow ? 1000 : 780;
        $$('[data-speed]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        if (listenDur) listenDur.textContent = slow ? '0.75배 느리게 · 모음 ㅗ' : '보통 속도 · 모음 ㅗ';
        draw(listenSvg, listenSpeed);
      });
    });
    if (listenHintBtn && listenHint) {
      listenHintBtn.addEventListener('click', function () {
        var open = listenHint.hidden;
        listenHint.hidden = !open;
        listenHintBtn.setAttribute('aria-pressed', String(open));
      });
    }
    $$('[data-listen-replay]').forEach(function (b) {
      b.addEventListener('click', function () { draw(listenSvg, listenSpeed); });
    });
    if ('IntersectionObserver' in window && !reduce) {
      var lio = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting) { draw(listenSvg, listenSpeed); lio.unobserve(e.target); } });
      }, { threshold: 0.35 });
      lio.observe(listenSvg);
    }
  }

  /* ───────── 3. 기능 2 (독화): 입모양 글 안내 기본 ↔ 3D 불러오기(L1) 전환 ───────── */
  var lipLoadView = $('#lip-load-view');
  var lipGuideView = $('#lip-guide-view');
  var lipWordTitle = $('#lip-word-title');
  var lipWordDesc = $('#lip-word-desc');
  var lipQt = $('#lip-qt');
  var lipSub = $('#lip-sub');
  var lipAltBtn = $('#lip-altbtn');
  var lipAltLabel = $('#lip-alt-label');
  var lipMode = 'guide';
  var l1Preview = null;
  var LIP_WORDS = {
    '우유': [['1음절 ‘우’', '입술을 앞으로 둥글게 모아요.'], ['2음절 ‘유’', '둥근 입모양을 유지하며 부드럽게 이어가요.']],
    '오이': [['1음절 ‘오’', '입술을 둥글게 모으며 조금 열어요.'], ['2음절 ‘이’', '입꼬리를 양옆으로 길게 당겨요.']],
    '여우': [['1음절 ‘여’', '턱을 내리며 입을 자연스럽게 열어요.'], ['2음절 ‘우’', '입술을 앞으로 작게 오므려요.']],
    '아기': [['1음절 ‘아’', '입을 위아래로 크게 벌려요.'], ['2음절 ‘기’', '입꼬리를 양옆으로 펴며 마무리해요.']]
  };
  function setLipTab(mode) {
    lipMode = mode === 'load' ? 'load' : 'guide';
    var isGuide = lipMode === 'guide';
    if (lipLoadView) lipLoadView.hidden = isGuide;
    if (lipGuideView) lipGuideView.hidden = !isGuide;
    $$('[data-lip-tab]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(b.getAttribute('data-lip-tab') === lipMode));
    });
    if (lipQt) lipQt.textContent = isGuide ? '낱말별 입모양 변화를 글로 살펴보세요' : '실시간 3D 얼굴을 준비하는 화면이에요';
    if (lipSub) lipSub.textContent = isGuide ? '아래 낱말을 눌러 음절별 입모양을 비교해 보세요.' : '3D를 열 수 없는 기기에서는 입모양 글 안내로 바로 전환돼요.';
    if (lipAltLabel) lipAltLabel.textContent = isGuide ? '파형으로 소리 모양 함께 보기' : '기다리지 않고 입모양 글 안내 보기';
    if (lipAltBtn) {
      var u = $('use', lipAltBtn);
      if (u) u.setAttribute('href', isGuide ? '#i-wave' : '#i-eye');
    }
    if (!isGuide && l1Preview) l1Preview.draw();
  }
  $$('[data-lip-tab]').forEach(function (b) {
    b.addEventListener('click', function () { setLipTab(b.getAttribute('data-lip-tab')); });
  });
  $$('[data-lip-word]').forEach(function (b) {
    b.addEventListener('click', function () {
      var w = b.getAttribute('data-lip-word');
      $$('[data-lip-word]').forEach(function (x) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
      b.classList.add('sel'); b.setAttribute('aria-pressed', 'true');
      if (lipWordTitle) lipWordTitle.textContent = w;
      if (lipWordDesc && LIP_WORDS[w]) {
        lipWordDesc.innerHTML = LIP_WORDS[w].map(function (row) {
          return '<li><strong>' + row[0] + '</strong><span>' + row[1] + '</span></li>';
        }).join('');
      }
      setLipTab('guide');
    });
  });
  if (lipAltBtn) {
    lipAltBtn.addEventListener('click', function (e) {
      if (lipMode === 'load') {
        e.preventDefault();
        setLipTab('guide');
      } else if (typeof setFeatTab === 'function') {
        setFeatTab(0);
      }
    });
  }

  /* ───────── 4. 기능 3 (말하기): 입 거울 + 본보기 + 다시 그리기 + 다음 문장 ───────── */
  var pitchMine = $('#pitch-mine');
  var pitchTarget = $('#pitch-target');
  var pitchBand = $('#pitch-band');
  var pitchDot = $('#pitch-dot');
  var speakPhrase = $('#speak-phrase');
  var speakScore = $('#speak-score');
  var speakSyls = $('#speak-syls');
  var speakFb = $('#speak-fb');
  var speakCnt = $('#speak-cnt');
  var mirrorBtn = $('#mirror-btn');
  var mirrorNote = $('#mirror-note');
  var SPEAK_ITEMS = [
    {
      cnt: '2/6', html: '천천히 말씀해 <strong class="say-hi">주세요</strong>', score: '82',
      target: 'M10 92C60 92 78 40 130 42S192 78 232 48S284 36 310 66',
      mine: 'M10 96C60 94 80 46 132 48S194 80 234 49S284 38 310 68', dotY: 68,
      syls: ['천천히', '말씀해', '<b>주세요</b>'], fb: '끝부분 ‘주세요’ 높낮이가 목표와 잘 맞았어요.'
    },
    {
      cnt: '3/6', html: '글로 적어 <strong class="say-hi">주실 수 있나요</strong>', score: '86',
      target: 'M10 86C70 76 96 54 150 56S218 68 258 44S290 28 310 24',
      mine: 'M10 88C70 79 98 58 152 60S218 70 258 47S290 31 310 27', dotY: 27,
      syls: ['글로', '적어', '<b>주실 수 있나요</b>'], fb: '묻는 말 끝을 올리는 흐름이 또렷하게 잡혔어요.'
    },
    {
      cnt: '4/6', html: '다시 한번 <strong class="say-hi">알려 주세요</strong>', score: '79',
      target: 'M10 74C58 48 110 46 164 62S228 84 268 58S294 54 310 72',
      mine: 'M10 78C58 54 112 52 166 66S228 86 268 62S294 58 310 76', dotY: 76,
      syls: ['다시', '한번', '<b>알려 주세요</b>'], fb: '가운데 ‘한번’ 구간을 조금 더 부드럽게 이어 보세요.'
    }
  ];
  var speakIdx = 0;
  function animatePitch(targetOnly) {
    var node = targetOnly ? pitchTarget : pitchMine;
    if (!node || reduce || !node.animate) return;
    if (!targetOnly) {
      node.getAnimations().forEach(function (a) { a.cancel(); });
      var len = Math.ceil((node.getTotalLength ? node.getTotalLength() : 400) * 3);
      node.style.strokeDasharray = String(len);
      node.style.strokeDashoffset = String(len);
      var anim = node.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: 600, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      anim.onfinish = function () {
        node.style.strokeDasharray = '';
        node.style.strokeDashoffset = '';
      };
      anim.oncancel = function () {
        node.style.strokeDasharray = '';
        node.style.strokeDashoffset = '';
      };
    } else {
      node.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
    }
  }
  function loadSpeak(i) {
    speakIdx = (i + SPEAK_ITEMS.length) % SPEAK_ITEMS.length;
    var it = SPEAK_ITEMS[speakIdx];
    if (speakCnt) speakCnt.textContent = it.cnt;
    if (speakPhrase) speakPhrase.innerHTML = it.html;
    if (speakScore) speakScore.textContent = it.score;
    if (pitchBand) pitchBand.setAttribute('d', it.target);
    if (pitchTarget) pitchTarget.setAttribute('d', it.target);
    if (pitchMine) pitchMine.setAttribute('d', it.mine);
    if (pitchDot) pitchDot.setAttribute('d', 'M310 ' + it.dotY + 'h0.01');
    if (speakSyls) speakSyls.innerHTML = it.syls.map(function (s) { return s.indexOf('<') === 0 ? s : '<span>' + s + '</span>'; }).join('');
    if (speakFb) speakFb.textContent = it.fb;
    animatePitch(false);
  }
  if (mirrorBtn && mirrorNote) {
    mirrorBtn.addEventListener('click', function () {
      var open = mirrorNote.hidden;
      mirrorNote.hidden = !open;
      mirrorBtn.setAttribute('aria-pressed', String(open));
    });
  }
  var speakSample = $('#speak-sample');
  var speakRec = $('#speak-rec');
  var speakNext = $('#speak-next');
  if (speakSample) speakSample.addEventListener('click', function () { animatePitch(true); });
  if (speakRec) speakRec.addEventListener('click', function () { animatePitch(false); });
  if (speakNext) speakNext.addEventListener('click', function () { loadSpeak(speakIdx + 1); });
  if (pitchMine && 'IntersectionObserver' in window && !reduce) {
    var pio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { animatePitch(false); pio.unobserve(e.target); } });
    }, { threshold: 0.35 });
    pio.observe(pitchMine);
  }

  /* ───────── 5. 기능 4 (상황 대화 + 대화 카드 동기화) ───────── */
  var SITUATIONS = [
    {
      card: '접수할 때 글로\n적어 주세요',
      heard: '“성함과 생년월일 말씀해 주세요.”',
      replies: ['“생년월일이라고 하셨나요?”', '“천천히 글로 적어 주세요.”'],
      fb: ['들은 부분을 짚어 되물으면 상대가 핵심만 또렷하게 답해 줘요.', '마스크나 소음이 심할 때는 글로 요청하는 편이 빠르고 정확해요.']
    },
    {
      card: '안내 사항을 화면으로\n보여 주세요',
      heard: '“신분증 주시고 비밀번호 눌러 주세요.”',
      replies: ['“비밀번호를 지금 누르면 되나요?”', '“순서를 종이에 적어 주세요.”'],
      fb: ['순서를 확인해 묻는 말은 창구에서 실수를 줄여 줘요.', '서류나 절차 안내는 글로 받으면 나중에 다시 확인하기 좋아요.']
    },
    {
      card: '필요한 서류를\n적어 주세요',
      heard: '“등본이랑 신분증 챙겨서 3번 창구로 가세요.”',
      replies: ['“3번 창구라고 하셨나요?”', '“창구 번호를 적어 주실 수 있나요?”'],
      fb: ['숫자와 창구 번호를 그대로 되짚어 묻는 연습이에요.', '안내를 글로 받으면 다음 창구에서도 바로 이어갈 수 있어요.']
    },
    {
      card: '주문 내용을\n확인해 주세요',
      heard: '“뜨거운 걸로 드릴까요, 차가운 걸로 드릴까요?”',
      replies: ['“따뜻한 걸로 하나 주세요.”', '“메뉴판을 가리키며 보여 드릴게요.”'],
      fb: ['주변 소음이 큰 식당에서는 짧고 또렷한 답을 미리 익혀 둬요.', '대화 카드나 메뉴판을 함께 쓰면 되묻는 피로가 줄어요.']
    }
  ];
  var curSit = 0;
  var demoCard = $('#demo-card');
  var demoFlip = $('#demo-flip');
  var demoNext = $('#demo-next');
  var sitHeard = $('#sit-heard');
  var sitReplies = $('#sit-replies');
  var sitFb = $('#sit-fb');
  var talkCardView = $('#talk-card-view');
  var talkSitView = $('#talk-sit-view');
  var sitBtns = $$('[data-sit-idx]');

  function resetCardFlip() {
    if (demoCard) demoCard.classList.remove('flipped');
    if (demoFlip) demoFlip.setAttribute('aria-pressed', 'false');
  }
  function renderSituation(idx) {
    resetCardFlip();
    curSit = (idx + SITUATIONS.length) % SITUATIONS.length;
    var s = SITUATIONS[curSit];
    if (demoCard) demoCard.innerHTML = s.card.split('\n').join('<br>');
    if (sitHeard) sitHeard.innerHTML = '<strong>상대</strong>' + s.heard;
    if (sitReplies) {
      sitReplies.innerHTML = s.replies.map(function (r, i) {
        return '<button type="button" class="sbtn' + (i === 0 ? ' sel' : '') + '" data-reply="' + i + '" aria-pressed="' + (i === 0) + '">' + r + '</button>';
      }).join('');
      $$('[data-reply]', sitReplies).forEach(function (rb) {
        rb.addEventListener('click', function () {
          var ri = +rb.getAttribute('data-reply');
          $$('[data-reply]', sitReplies).forEach(function (x) { x.classList.remove('sel'); x.setAttribute('aria-pressed', 'false'); });
          rb.classList.add('sel'); rb.setAttribute('aria-pressed', 'true');
          if (sitFb) sitFb.textContent = s.fb[ri];
        });
      });
    }
    if (sitFb) sitFb.textContent = s.fb[0];
    sitBtns.forEach(function (b) {
      var active = +b.getAttribute('data-sit-idx') === curSit;
      b.classList.toggle('sel', active);
      b.setAttribute('aria-pressed', String(active));
    });
  }
  $$('[data-talk-tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      resetCardFlip();
      var isSit = b.getAttribute('data-talk-tab') === 'sit';
      if (talkCardView) talkCardView.hidden = isSit;
      if (talkSitView) talkSitView.hidden = !isSit;
      $$('[data-talk-tab]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    });
  });
  if (demoFlip && demoCard) {
    demoFlip.addEventListener('click', function () {
      var on = demoCard.classList.toggle('flipped');
      demoFlip.setAttribute('aria-pressed', String(on));
    });
  }
  if (demoNext) demoNext.addEventListener('click', function () { renderSituation(curSit + 1); });
  sitBtns.forEach(function (b) {
    b.addEventListener('click', function () { renderSituation(+b.getAttribute('data-sit-idx')); });
  });
  renderSituation(0);

  /* ───────── 5-2. 나에게 맞춤 (#fit) 실제 연동 미리보기 ───────── */
  var FIT_PRESETS = [
    {
      title: '듣기 4단계 · 소음 속 ㅊ과 ㄱ', meta: '5분 · 12문항',
      waves: [['초', 'cho'], ['고', 'go']],
      desc: '조용한 대화가 편한 분은 카페·병원 소음 속 구별부터 시작해요.',
      stg: { listen: '4단계 추천', lip: '2단계', speak: '선택', talk: '회의·전화' }
    },
    {
      title: '듣기 3단계 · ㅅ과 ㅈ', meta: '5분 · 12문항',
      waves: [['소', 'so'], ['조', 'jo']],
      desc: '입모양이 비슷한 ㅅ·ㅈ 소리를 눈으로 먼저 구별해요.',
      stg: { listen: '3단계', lip: '1단계', speak: '선택', talk: '병원' }
    },
    {
      title: '듣기 1단계 · 소리 길이와 세기', meta: '5분 · 8문항',
      waves: [['소', 'so'], ['고', 'go']],
      desc: '긴 바람 소리와 짧은 파열음 차이를 파형으로 먼저 익혀요.',
      stg: { listen: '1단계 추천', lip: '1단계', speak: '선택', talk: '병원' }
    },
    {
      title: '독화 1단계 · 입모양과 대화 카드', meta: '5분 · 8문항',
      waves: null, visual: true,
      desc: '듣기·말하기는 접어 두고 독화와 대화 카드를 맨 앞에 둬요.',
      stg: { listen: '원할 때', lip: '1단계 추천', speak: '선택', talk: '대화 카드 우선' }
    },
    {
      title: '짧은 소리 체크 · 시작점 찾기', meta: '3분 · 8문항',
      waves: [['소', 'so'], ['조', 'jo']],
      desc: '편한 속도로 몇 소리를 확인하고 오늘의 시작점을 함께 골라요.',
      stg: { listen: '체크 뒤 추천', lip: '1단계', speak: '선택', talk: '병원' }
    }
  ];
  var fitOpts = $$('[data-fit-idx]');
  var fitRecTitle = $('#fit-rec-title');
  var fitRecMeta = $('#fit-rec-meta');
  var fitRecDesc = $('#fit-rec-desc');
  var fitRecWaves = $('#fit-rec-waves');
  var fitRecVisual = $('#fit-rec-visual');
  function applyFitPreset(idx) {
    var p = FIT_PRESETS[idx] || FIT_PRESETS[1];
    fitOpts.forEach(function (b) {
      var on = +b.getAttribute('data-fit-idx') === idx;
      b.classList.toggle('sel', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (fitRecTitle) fitRecTitle.textContent = p.title;
    if (fitRecMeta) fitRecMeta.textContent = p.meta;
    if (fitRecDesc) fitRecDesc.textContent = p.desc;
    if (fitRecWaves) fitRecWaves.hidden = !!p.visual;
    if (fitRecVisual) fitRecVisual.hidden = !p.visual;
    if (fitRecWaves && p.waves) {
      var rows = $$('.mini-row', fitRecWaves);
      p.waves.forEach(function (pair, i) {
        if (!rows[i]) return;
        var b = $('b', rows[i]);
        var svg = $('svg', rows[i]);
        if (b) b.textContent = pair[0];
        if (svg) { mount(svg, pair[1]); show(svg); }
      });
    }
    ['listen', 'lip', 'speak', 'talk'].forEach(function (k) {
      var node = $('[data-fit-stg="' + k + '"]');
      if (node && p.stg[k]) node.textContent = p.stg[k];
    });
  }
  fitOpts.forEach(function (b) {
    b.addEventListener('click', function () { applyFitPreset(+b.getAttribute('data-fit-idx')); });
  });

  /* ───────── 5-3. 모바일(<1024px) 탭 전환 (#scenes · #features · #fit) ───────── */
  function revealPanelContent(panel) {
    if (!panel) return;
    $$('.rise', panel).forEach(function (n) { n.classList.add('in'); });
    $$('[data-count]', panel).forEach(function (n) {
      if (n.getAttribute('data-counted') === '1') return;
      n.setAttribute('data-counted', '1');
      var to = parseFloat(n.getAttribute('data-count'));
      var dec = +n.getAttribute('data-dec') || 0;
      if (typeof count === 'function') count(n, to, dec, 600);
      else n.textContent = dec ? to.toFixed(dec) : String(Math.round(to));
    });
  }
  function bindMobileTabs(tabAttr, panelSelector, onSwitch) {
    var tabs = $$('[' + tabAttr + ']');
    var panels = $$(panelSelector);
    if (!tabs.length || !panels.length) return function () {};
    function setIdx(idx) {
      var safe = clamp(idx, 0, panels.length - 1);
      tabs.forEach(function (t) {
        var on = +t.getAttribute(tabAttr) === safe;
        t.setAttribute('aria-selected', String(on));
      });
      panels.forEach(function (p, i) {
        var on = i === safe;
        p.classList.toggle('m-active', on);
        if (on) revealPanelContent(p);
      });
      if (onSwitch) onSwitch(safe, panels[safe]);
    }
    tabs.forEach(function (t) {
      t.addEventListener('click', function () { setIdx(+t.getAttribute(tabAttr)); });
    });
    return setIdx;
  }
  bindMobileTabs('data-scene-tab', '#scenes .scene-list .scene');
  var setFeatTab = bindMobileTabs('data-feat-tab', '#features .feat-list .feat-row', function (idx) {
    if (idx === 1 && lipMode === 'load' && l1Preview) l1Preview.draw();
  });
  var setFitTab = bindMobileTabs('data-fit-tab', '#fit .fit-grid .fit-step');
  var fitGotoRec = $('#fit-goto-rec');
  if (fitGotoRec) {
    fitGotoRec.addEventListener('click', function () { setFitTab(1); });
  }

  /* ───────── 6. round4/loading2 L1 물 차오름·기포·도카 (독화 불러오기 + 마지막 시작하기 마감) ───────── */
  var DOKA_BODY = typeof Path2D === 'function' ? new Path2D('M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z') : null;
  var DOKA_MOUTH = typeof Path2D === 'function' ? new Path2D('M94 145C102 171 138 171 146 145') : null;
  function getDokaColors() {
    var cs = getComputedStyle(root);
    return {
      top: cs.getPropertyValue('--doka-top').trim() || '#66A4FF',
      bottom: cs.getPropertyValue('--doka-bottom').trim() || '#155DFC',
      eye: cs.getPropertyValue('--doka-eye').trim() || '#101828',
      smile: cs.getPropertyValue('--doka-smile').trim() || '#FFFFFF',
      cheek: cs.getPropertyValue('--doka-cheek').trim() || '#FFFFFF',
      cheekOp: parseFloat(cs.getPropertyValue('--doka-cheek-op')) || 0.34,
      hl: parseFloat(cs.getPropertyValue('--doka-hl')) || 0.42,
      catchOp: cs.getPropertyValue('--doka-catch').trim() === '0' ? 0 : (parseFloat(cs.getPropertyValue('--doka-catch')) || 0.95)
    };
  }
  function drawFloatingDoka(ctx, cx, surfY, slope, T, s) {
    if (!DOKA_BODY || !DOKA_MOUTH) return;
    var dc = getDokaColors();
    var bob = reduce ? 0 : Math.sin(T * 2.3) * 2.5;
    var by = surfY + 0.16 * 192 * s + bob;
    var rot = Math.atan(slope) * 0.85 + (reduce ? 0 : Math.sin(T * 1.7 + 0.5) * 0.025);
    var breathe = reduce ? 0 : 0.012 * Math.sin(T * 2.3 + 1);
    var blinkPhase = T % 3.6;
    var open = (!reduce && blinkPhase > 2.4 && blinkPhase < 2.58) ? (1 - 0.92 * Math.sin(((blinkPhase - 2.4) / 0.18) * Math.PI)) : 1;

    ctx.save();
    ctx.translate(cx, by);
    ctx.rotate(rot);
    ctx.scale(s * (1 + breathe), s * (1 - breathe));
    ctx.translate(-120, -208);

    var g = ctx.createLinearGradient(44, 24, 194, 196);
    g.addColorStop(0, dc.top);
    g.addColorStop(1, dc.bottom);
    ctx.fillStyle = g;
    ctx.fill(DOKA_BODY);

    ctx.save();
    ctx.translate(78, 56);
    ctx.rotate(-32 * Math.PI / 180);
    ctx.scale(40, 22);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    hg.addColorStop(0, 'rgba(255,255,255,' + dc.hl + ')');
    hg.addColorStop(0.65, 'rgba(255,255,255,0.12)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.beginPath(); ctx.arc(0, 0, 1, 0, TAU); ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = dc.cheek;
    ctx.globalAlpha = dc.cheekOp;
    ctx.beginPath(); ctx.arc(57, 118, 12, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(183, 118, 12, 0, TAU); ctx.fill();
    ctx.restore();

    [96, 144].forEach(function (ex) {
      ctx.save();
      ctx.translate(ex, 106);
      ctx.scale(1, open);
      ctx.fillStyle = dc.eye;
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, TAU); ctx.fill();
      if (dc.catchOp > 0) {
        ctx.fillStyle = 'rgba(255,255,255,' + dc.catchOp + ')';
        ctx.beginPath(); ctx.arc(-4.8, -4.8, 4.2, 0, TAU); ctx.fill();
      }
      ctx.restore();
    });

    ctx.strokeStyle = dc.smile;
    ctx.lineWidth = 11.5;
    ctx.lineCap = 'round';
    ctx.stroke(DOKA_MOUTH);
    ctx.restore();
  }

  function createL1Surface(canvas, opts) {
    if (!canvas || !canvas.getContext) return null;
    var ctx = canvas.getContext('2d');
    var W = 0, H = 0, dpr = 1;
    var rand = rng(opts.seed || 1207);
    var bubbles = [], drops = [];
    var targetRatio = opts.ratio || 0.46;
    var curRatio = targetRatio;
    var T = 0, last = 0, visible = true;

    function syncSize() {
      var r = canvas.getBoundingClientRect();
      var nw = Math.max(1, Math.round(r.width));
      var nh = Math.max(1, Math.round(r.height));
      var ndpr = Math.min(window.devicePixelRatio || 1, 2);
      var tw = Math.round(nw * ndpr), th = Math.round(nh * ndpr);
      if (nw !== W || nh !== H || ndpr !== dpr || canvas.width !== tw || canvas.height !== th) {
        W = nw; H = nh; dpr = ndpr;
        canvas.width = tw;
        canvas.height = th;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function frontY(x, t, lv) {
      return lv + opts.ampF * Math.sin(((x - 62 * t) * TAU) / opts.wlF) + (opts.ampF * 0.35) * Math.sin(((x + 34 * t) * TAU) / (opts.wlF * 0.45) + 1.2);
    }
    function backY(x, t, lv) {
      return lv - opts.backOffset + opts.ampB * Math.sin(((x + 40 * t) * TAU) / opts.wlB + 2);
    }
    function addBubble() {
      if (bubbles.length >= opts.maxBubbles) return;
      var lv = H * (1 - curRatio);
      var r = opts.minR + (opts.maxR - opts.minR) * Math.pow(rand(), 1.8);
      var y0 = Math.min(H + r, lv + 18 + rand() * Math.max(24, H - lv));
      bubbles.push({
        x0: Math.max(r + 2, rand() * Math.max(4, W - r * 2 - 4)),
        x: 0, y: y0, r: r, r0: r,
        vy: (opts.vy || 40) + r * 6 + rand() * 18,
        ph: rand() * TAU, wf: 2 + rand() * 2, wa: Math.min(3, W * 0.08),
        age: 0, pop: -1, py: 0
      });
    }
    function step(dt) {
      curRatio += (targetRatio - curRatio) * Math.min(1, dt * 8);
      var lv = H * (1 - curRatio);
      if (!reduce && rand() < dt * opts.rate) addBubble();
      for (var i = bubbles.length - 1; i >= 0; i--) {
        var b = bubbles[i];
        if (b.pop >= 0) {
          b.pop += dt;
          if (b.pop > 0.24) bubbles.splice(i, 1);
          continue;
        }
        b.age += dt;
        b.y -= b.vy * dt;
        b.x = b.x0 + Math.sin(b.age * b.wf + b.ph) * b.wa;
        var lim = frontY(b.x, T, lv);
        if (b.y - b.r * 0.5 <= lim) {
          b.pop = 0; b.py = lim;
          if (opts.drops && b.r0 >= 3.2) {
            for (var k = 0; k < 2; k++) {
              drops.push({ x: b.x + (rand() - 0.5) * b.r, y: lim, vx: (rand() - 0.5) * 48, vy: -(45 + rand() * 55), r: 1.2 + rand() * 1.1, age: 0 });
            }
          }
        }
      }
      for (var j = drops.length - 1; j >= 0; j--) {
        var d = drops[j];
        d.age += dt; d.vy += 380 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
        if (d.age > 0.36) drops.splice(j, 1);
      }
    }
    function fillWave(fn, lv, fillStyle) {
      ctx.beginPath();
      ctx.moveTo(-2, H + 2);
      var stepX = Math.max(4, Math.min(8, W / 6));
      for (var x = -2; x <= W + stepX; x += stepX) ctx.lineTo(x, fn(x, T, lv));
      ctx.lineTo(W + stepX, H + 2);
      ctx.closePath();
      ctx.fillStyle = fillStyle;
      ctx.fill();
    }
    function drawFrame() {
      syncSize();
      if (!W || !H) return;
      var pal = getWaterPalette();
      ctx.clearRect(0, 0, W, H);
      if (opts.clearBg) {
        ctx.fillStyle = pal.bg;
        ctx.fillRect(0, 0, W, H);
      }
      var lv = H * (1 - curRatio);
      fillWave(backY, lv, rgba(pal.tone(0.80), opts.backAlpha));
      if (opts.doka) {
        var dcx = W * 0.5;
        var dSurf = frontY(dcx, T, lv);
        var dSlope = (frontY(dcx + 16, T, lv) - frontY(dcx - 16, T, lv)) / 32;
        var ds = clamp(H / 760, 0.24, 0.30);
        drawFloatingDoka(ctx, dcx, dSurf, dSlope, T, ds);
      }
      fillWave(frontY, lv, rgba(pal.tone(0.68), opts.frontAlpha));

      ctx.beginPath();
      var stepX = Math.max(4, Math.min(8, W / 6));
      for (var x = -2; x <= W + stepX; x += stepX) {
        var y = frontY(x, T, lv);
        if (x === -2) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(pal.tone(0.32), 0.65);
      ctx.lineWidth = 2;
      ctx.stroke();

      if (!reduce) {
        ctx.lineWidth = 1.5;
        for (var i = 0; i < bubbles.length; i++) {
          var b = bubbles[i];
          ctx.beginPath();
          if (b.pop < 0) {
            ctx.arc(b.x, b.y, b.r, 0, TAU);
            ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.stroke();
          } else {
            var e = b.pop / 0.24;
            ctx.globalAlpha = 1 - e;
            ctx.arc(b.x, b.py, b.r * (1 + 0.8 * e), 0, TAU);
            ctx.strokeStyle = rgba(pal.tone(0.28), 0.82); ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
        ctx.fillStyle = rgba(pal.tone(0.42), 0.8);
        for (var j = 0; j < drops.length; j++) {
          var d = drops[j];
          ctx.globalAlpha = 1 - d.age / 0.36;
          ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    drawFrame();
    if (!reduce) {
      for (var p = 0; p < (opts.prewarm || 10); p++) { addBubble(); step(0.06); }
      drawFrame();
      var frame = function (now) {
        if (!last) last = now;
        var dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        if (visible) { T += dt; step(dt); drawFrame(); }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    window.addEventListener('resize', drawFrame);
    onThemeCallbacks.push(drawFrame);

    return { setVisible: function (v) { visible = v; }, draw: drawFrame };
  }

  var l1PreviewEl = $('#l1-preview');
  l1Preview = createL1Surface(l1PreviewEl, {
    seed: 1207, ratio: 0.68, clearBg: true, doka: true,
    ampF: 5.0, wlF: 180, ampB: 6.0, wlB: 240, backOffset: 7,
    backAlpha: 0.85, frontAlpha: 0.82,
    maxBubbles: 22, minR: 2.2, maxR: 7.2, vy: 42, rate: 4.5, drops: true, prewarm: 12
  });
  var l1FinalEl = $('#l1-final');
  var l1Final = createL1Surface(l1FinalEl, {
    seed: 808, ratio: 0.26, clearBg: false,
    ampF: 5, wlF: 320, ampB: 6, wlB: 420, backOffset: 8,
    backAlpha: 0.48, frontAlpha: 0.56,
    maxBubbles: 18, minR: 2.4, maxR: 6.5, vy: 34, rate: 2.8, drops: false, prewarm: 8
  });
  if ('IntersectionObserver' in window) {
    [[l1PreviewEl, l1Preview], [l1FinalEl, l1Final]].forEach(function (pair) {
      if (!pair[0] || !pair[1]) return;
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { pair[1].setVisible(e.isIntersecting); });
      }, { threshold: 0.05 });
      io.observe(pair[0]);
    });
  }

  /* ───────── 7. 문단 등장 · 숫자 세기 ───────── */
  var rises = $$('.rise');
  if ('IntersectionObserver' in window && !reduce) {
    var rio = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } });
    }, { threshold: 0.08, rootMargin: '0px 0px -4% 0px' });
    rises.forEach(function (n) { rio.observe(n); });
  } else { rises.forEach(function (n) { n.classList.add('in'); }); }

  function fmt(v, dec) { return dec ? v.toFixed(dec) : String(Math.round(v)); }
  function count(node, to, dec, dur) {
    if (reduce) { node.textContent = fmt(to, dec); return; }
    var t0 = null;
    function step(t) {
      if (t0 === null) t0 = t;
      var p = clamp((t - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 3);
      node.textContent = fmt(to * e, dec);
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  var counters = $$('[data-count]');
  if ('IntersectionObserver' in window && !reduce) {
    counters.forEach(function (n) { n.textContent = fmt(0, +n.getAttribute('data-dec') || 0); });
    var cio = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) {
          var n = e.target; cio.unobserve(n);
          if (n.getAttribute('data-counted') === '1') return;
          n.setAttribute('data-counted', '1');
          count(n, parseFloat(n.getAttribute('data-count')), +n.getAttribute('data-dec') || 0, 780);
        }
      });
    }, { threshold: 0.4 });
    counters.forEach(function (n) { cio.observe(n); });
  }

  window.__landingReady = true;
})();
