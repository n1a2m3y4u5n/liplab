// P5-R · 말하기 3단계 '길이와 박자' (단계 카드 → 바로 과제)
// 위(왼쪽): 박자 패턴 이름과 막대 줄. 길게는 짧게의 3배 너비. 소리를 내는 동안 지금 막대가 끝 선을 향해 차오른다.
// 아래(오른쪽): 말하기 자리. 본보기 보기(막대가 박자대로 차오르고 소리도 남) · 마이크로 시작 · 단추를 길게 눌러서 하기
// 소리는 크기만 재고 저장하지 않는다. 판정(맞음·조금 길었어요·짧았어요)은 참고로만 보여 준다.
// 기록: 패턴마다 learn-store 문항 기록(말하기 · 길이와 박자), 판 끝에 커리큘럼 판 기록(말하기 3단계)
import { nQuit, nProgress, setNProgress, nRound, nButton, nIcon, nDone, nBars, appear, esc } from '../nd.js';
import { toast } from '../components.js';
import { haptic, setRecording } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { openMic } from '../speak-rec.js';
import { beginSession, logAttempt, finishSession } from '../learn-store.js';
import { rhythmReport, allGood } from '../round-report.js';
import { withRoundCard } from './nd-round-card.js';
import { logRound, readRounds } from '../curriculum.js';
import { roundPatterns, patternName, patternSay, judgePattern, judgeNote, makeSegmenter, isDone, patternLimit, UNIT, NAME } from '../speak-rhythm.js';

export const nd = true;

const EXIT = '#/practice';
const STEP = '길이와 박자';
const MIC_HELP = {
  denied: '주소창에서 마이크를 허용해 주세요',
  nomic: '마이크가 연결돼 있는지 확인해 주세요',
  busy: '마이크를 쓰는 다른 앱을 닫아 주세요',
  unsupported: '크롬·사파리·엣지 최신판에서 열어 주세요',
  error: '잠시 뒤에 다시 눌러 주세요',
};
const QUIET_HINT_MS = 6000; // 이만큼 소리가 안 잡히면 할 일을 알려 준다
const RESULT_ICON = { ok: 'check', long: 'again', short: 'again', count: 'again' };

/* ───────── 소리 줄 ─────────
   소리 하나 = 화면 폭 전체 회색 트랙 한 줄(위아래로 쌓음). 검은 목표선: 짧게는 트랙 30%, 길게는 80% 자리.
   소리를 내는 동안 파랑이 왼쪽부터 차오르고 목표선에 닿으면 목표 길이(짧게 0.4초·길게 1.2초). 길면 선을 넘어 더 찬다.
   지금 낼 줄은 파란 테두리, 끝난 줄은 왼쪽에 표시(맞음 체크 · 길었음/짧았음 되돌이)와 트랙 안 오른쪽 글자. */
const GOAL = { S: 0.3, L: 0.8 };
const WORD_OF = { ok: '맞음', long: '길었음', short: '짧았음', miss: '안 냄' };
function barsHTML(p) {
  return `<ol class="nrhy-bars" id="nrhy-bars" aria-label="${esc(patternName(p))}">${[...p].map((c, i) => `<li class="nrhy-bar is-${c}${i ? '' : ' is-now'}" data-i="${i}" style="--end:${GOAL[c]}"><span class="nrhy-bar__mark" aria-hidden="true"></span><span class="nrhy-bar__name">${NAME[c]}</span><span class="nrhy-bar__box"><i class="nrhy-bar__fill"></i><i class="nrhy-bar__end"></i></span></li>`).join('')}</ol><p class="nrhy-legend n-t-body-b" aria-hidden="true"><i class="nrhy-legend__line"></i>검은 선까지 · 짧게 0.4초 · 길게 1.2초</p>`;
}
/** 제목 한 줄: 지금 낼 소리(i). 끝나면 결과 보기 */
function cueText(p, i) {
  if (i >= p.length) return '줄마다 표시를 봐요';
  return `‘아—’ ${p.length > 1 ? `${i + 1}번째 ` : ''}<span class="nrhy-now">${NAME[p[i]]}</span>`;
}
/** 줄 표시: 'now' | 'ok' | 'long' | 'short' | 'miss' | '' */
function tagBar(bar, key) {
  if (!bar) return;
  bar.classList.remove('is-now', 'is-ok', 'is-long', 'is-short', 'is-miss');
  if (key) bar.classList.add(`is-${key}`);
  const m = bar.querySelector('.nrhy-bar__mark');
  if (m) m.innerHTML = key === 'ok' ? nIcon('check') : key && key !== 'now' ? nIcon('again') : '';
  bar.setAttribute('aria-label', WORD_OF[key] ? `${NAME[bar.classList.contains('is-S') ? 'S' : 'L']} · ${WORD_OF[key]}` : '');
}
/** 줄 i 를 ms 만큼 채운다(목표 길이가 목표선 자리) */
function fillBar(root, i, ms, kind) {
  const bar = root.querySelector(`.nrhy-bar[data-i="${i}"]`); if (!bar) return;
  const f = Math.max(0, (ms / UNIT[kind]) * GOAL[kind]);
  bar.style.setProperty('--fill', Math.min(1, f).toFixed(3));
  bar.classList.toggle('is-over', ms > UNIT[kind]);
}
function clearBars(root) { root.querySelectorAll('.nrhy-bar').forEach((b) => { b.style.removeProperty('--fill'); b.classList.remove('is-over'); tagBar(b, ''); }); }
const setCue = (root, p, i) => { const c = root.querySelector('#nrhy-name'); const h = cueText(p, i); if (c && c.innerHTML !== h) c.innerHTML = h; };

/* ───────── 말하기 자리 ───────── */
function actHTML(st, { res = null, help = '' } = {}) {
  if (st === 'nomic') {
    return `<h2 class="n-t-card nrhy-say">${esc(help || '마이크를 쓸 수 없어요')}</h2><div class="n-btns">${nButton({ label: '단추로 하기', id: 'nrhy-hand' })}${nButton({ label: '마이크 켜기', kind: 'main', id: 'nrhy-mic-on' })}</div>`;
  }
  if (st === 'listen' || st === 'hand') {
    const hand = st === 'hand';
    return `<p class="n-t-card nrhy-say" id="nrhy-cue">${hand ? '검은 선까지 단추를 눌러요' : '준비해요'}</p>
      <div class="nrhy-live">${hand ? `<button type="button" class="n-btn is-main nrhy-hold" id="nrhy-hold">길게 누르면 소리 대신</button>` : `<div class="nrhy-vol" aria-hidden="true"><i id="nrhy-vol"></i></div>`}${nRound({ id: 'nrhy-stop', label: '다 했어요', icon: 'stop', kind: 'recording' })}</div>
      <div class="nrhy-tip" id="nrhy-tip" hidden></div>`;
  }
  if (st === 'after' && res) {
    return `<p class="nrhy-res is-${res.key}" role="status"><span class="nrhy-res__mark">${nIcon(RESULT_ICON[res.key])}</span><span class="n-t-body-b n-c-sub">참고</span><strong class="n-t-title">${esc(res.word)}</strong></p>
      <div class="n-btns">${nButton({ label: '다시 하기', id: 'nrhy-again' })}${nButton({ label: '다음', kind: 'main', id: 'nrhy-next' })}</div>`;
  }
  return `<p class="n-t-card nrhy-say">파랑이 검은 선에 닿을 때까지 ‘아—’</p>
    <div class="n-btns">${nButton({ label: '본보기 보기', id: 'nrhy-demo' })}${nButton({ label: '시작', kind: 'main', id: 'nrhy-start', icon: 'mic' })}</div>
    <button type="button" class="nrhy-link" id="nrhy-hand">마이크 없이 단추로 하기</button>`;
}

export function render() {
  const list = roundPatterns(roundNo());
  return `<div class="n-focus nspk nrhy">
    <section class="n-stage" aria-label="박자">
      <div class="n-topbar">${nQuit({ href: EXIT })}${nProgress({ value: 1, max: list.length, id: 'nrhy-progress' })}</div>
      <h1 class="n-stage__q n-t-title nrhy-title" id="nrhy-name">${cueText(list[0], 0)}</h1>
      <div class="n-stage__mid nrhy-mid"><div class="nrhy-stage" id="nrhy-stage">${barsHTML(list[0])}</div></div>
    </section>
    <section class="n-choose" aria-label="내 소리">
      <ul class="npl-rules nrhy-rules"><li class="n-t-body-b">검은 선까지가 목표 길이예요</li><li class="n-t-body-b">소리는 저장하지 않아요</li></ul>
      <div class="nspk-act nrhy-act" id="nrhy-act">${actHTML('ready')}</div>
    </section>
    <p class="sr-only" id="nrhy-sr" role="status"></p>
  </div>`;
}
/** 지금까지 끝낸 판 수(판마다 패턴이 조금씩 바뀐다) */
function roundNo() { try { return readRounds().filter((r) => r.k === 'speak' && r.s === 3).length; } catch { return 0; } }

export function mount(root, ctx) {
  const $ = (s) => root.querySelector(s);
  const preview = !!ctx.query.get('show'); // 사진용 미리 보기는 기록하지 않는다
  let list = roundPatterns(roundNo());
  let results = []; // [{ i, p, res }] 패턴마다 마지막 시도(목록에 보임)
  const firsts = []; // 패턴마다 첫 시도만(판 끝 숫자·분석, RESULT4 — 다시 하기는 세지 않는다)
  let idx = 0; let st = 'ready'; let gone = false; let opening = false; let step = () => {};
  let ac = null; let an = null; let stream = null; let buf = null; let raf = 0; let demoStop = null;
  let seg = null; let t0 = 0; let lastSound = 0; let hintShown = false; let holdOn = 0; let handSegs = []; let mode = 'mic';
  beginSession('speak');
  const tell = (t) => { $('#nrhy-sr').textContent = t; };

  const closeMic = () => {
    setRecording(false);
    try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* 이미 멈춤 */ }
    try { ac?.close(); } catch { /* 이미 닫힘 */ }
    stream = null; ac = null; an = null; buf = null;
  };
  const stopLoop = () => { cancelAnimationFrame(raf); raf = 0; };
  const stopDemo = () => { demoStop?.(); demoStop = null; };
  const setAct = (next, o) => {
    const had = $('#nrhy-act').contains(document.activeElement);
    st = next; $('#nrhy-act').innerHTML = actHTML(next, o);
    if (had || next === 'after') $('#nrhy-act button')?.focus({ preventScroll: true });
    if (next === 'after' || next === 'nomic') appear($('#nrhy-act'), { y: 0, ms: 180 });
  };

  /* 본보기: 막대가 박자대로 차오르고 같은 길이의 소리가 난다(소리가 안 나도 막대는 움직인다) */
  const demo = () => {
    stopDemo(); clearBars(root); haptic('select');
    const p = list[idx]; let osc = null; let actx = null; let gain = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      actx = new AC(); osc = actx.createOscillator(); gain = actx.createGain();
      osc.type = 'sine'; osc.frequency.value = 220; gain.gain.value = 0; osc.connect(gain).connect(actx.destination); osc.start();
    } catch { actx = null; }
    const plan = []; let at = 300;
    [...p].forEach((c, i) => { plan.push({ i, c, from: at, to: at + UNIT[c] }); at += UNIT[c] + 450; });
    const begin = performance.now(); let id = 0;
    const tick = (now) => {
      const t = now - begin; let on = false;
      for (const x of plan) {
        if (t >= x.from) fillBar(root, x.i, Math.min(t, x.to) - x.from, x.c);
        const live = t >= x.from && t < x.to; if (live) on = true;
        const bar = root.querySelector(`.nrhy-bar[data-i="${x.i}"]`);
        if (live && !bar?.classList.contains('is-now')) { tagBar(bar, 'now'); setCue(root, p, x.i); } else if (!live && t >= x.to && bar?.classList.contains('is-now')) tagBar(bar, '');
      }
      try { if (gain && actx) gain.gain.setTargetAtTime(on ? 0.12 : 0, actx.currentTime, 0.015); } catch { /* 소리는 덤 */ }
      if (t < at) id = requestAnimationFrame(tick); else end();
    };
    const end = () => { cancelAnimationFrame(id); try { osc?.stop(); actx?.close(); } catch { /* 이미 멈춤 */ } demoStop = null; };
    demoStop = () => { end(); clearBars(root); setCue(root, p, 0); };
    id = requestAnimationFrame(tick);
    tell(`본보기: ${patternName(p)}`);
  };

  /* 듣기(마이크) */
  const startListen = async () => {
    if (opening || st === 'listen') return;
    stopDemo(); haptic('select'); opening = true;
    if (!stream) {
      const mic = await openMic();
      if (gone) { mic.stream?.getTracks().forEach((t) => t.stop()); opening = false; return; }
      if (mic.error) { opening = false; setAct('nomic', { help: MIC_HELP[mic.error] ?? MIC_HELP.error }); tell('마이크를 쓸 수 없어요'); return; }
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        ac = new AC(); an = ac.createAnalyser(); an.fftSize = 1024;
        ac.createMediaStreamSource(mic.stream).connect(an);
        stream = mic.stream; buf = new Float32Array(an.fftSize);
      } catch { mic.stream?.getTracks().forEach((t) => t.stop()); opening = false; setAct('nomic', { help: MIC_HELP.unsupported }); return; }
    }
    opening = false; mode = 'mic';
    try { await ac.resume?.(); } catch { /* 이미 켜짐 */ }
    clearBars(root); setAct('listen'); setRecording(true);
    seg = makeSegmenter(); t0 = performance.now(); lastSound = t0; hintShown = false;
    tell('준비해요');
    stopLoop(); raf = requestAnimationFrame(loop);
  };
  const loop = (now) => {
    if (gone || st !== 'listen') return;
    raf = requestAnimationFrame(loop);
    const p = list[idx]; const t = now - t0;
    an.getFloatTimeDomainData(buf);
    let e = 0; for (let i = 0; i < buf.length; i += 1) e += buf[i] * buf[i];
    const rms = Math.sqrt(e / buf.length);
    const ev = seg.feed(rms, t);
    const vol = $('#nrhy-vol'); if (vol) vol.style.setProperty('--v', Math.min(1, rms / Math.max(0.02, seg.threshold * 3)).toFixed(2));
    if (t > 400 && $('#nrhy-cue')?.textContent === '준비해요') { $('#nrhy-cue').textContent = '지금 소리 내요'; tell('지금 소리 내요'); }
    if (ev === 'start' || seg.on) lastSound = now;
    if (ev === 'noise') toast('주변 소리가 커요. 조용한 곳에서 해 볼까요?', { icon: 'info' });
    paint(seg.lengths(), seg.current(t), p); setCue(root, p, seg.lengths().length);
    if (!hintShown && now - lastSound > QUIET_HINT_MS && !seg.segs.length) {
      hintShown = true;
      const tip = $('#nrhy-tip');
      if (tip) { tip.hidden = false; tip.innerHTML = `<p class="n-t-body">소리가 안 잡혀요. 마이크 가까이에서 더 크게 해 봐요.</p>${nButton({ label: '단추로 하기', id: 'nrhy-hand' })}`; }
      tell('소리가 안 잡혀요');
    }
    if (isDone(seg, p, t) || t > patternLimit(p)) finish(seg.lengths());
  };
  /** 끝난 소리들과 지금 나는 소리를 막대에 그린다 */
  const paint = (lens, cur, p) => {
    const all = cur > 0 ? [...lens, cur] : lens;
    root.querySelectorAll('.nrhy-bar').forEach((b, i) => {
      const key = i < lens.length ? judgeNote(p[i], lens[i]) : i === lens.length ? 'now' : '';
      if (!b.classList.contains(`is-${key}`) || (!key && b.querySelector('.nrhy-bar__tag').textContent)) tagBar(b, key);
      if (i < all.length) fillBar(root, i, all[i], p[i]); else { b.style.removeProperty('--fill'); b.classList.remove('is-over'); }
    });
  };

  /* 단추로 하기: 누르는 동안이 소리 */
  const startHand = () => {
    stopDemo(); stopLoop(); setRecording(false); haptic('select');
    mode = 'hand'; handSegs = []; holdOn = 0; clearBars(root); setAct('hand');
    t0 = performance.now(); $('#nrhy-hold')?.focus({ preventScroll: true });
    tell('검은 선까지 단추를 눌러요');
    raf = requestAnimationFrame(handLoop);
  };
  const handLoop = (now) => {
    if (gone || st !== 'hand') return;
    raf = requestAnimationFrame(handLoop);
    const p = list[idx];
    paint(handSegs, holdOn ? now - holdOn : 0, p); setCue(root, p, handSegs.length);
    const lastEnd = handSegs.length ? handSegs.endAt : 0;
    if (!holdOn && handSegs.length >= p.length && now - lastEnd > 700) finish(handSegs.slice());
  };
  const holdDown = () => { if (st === 'hand' && !holdOn) { holdOn = performance.now(); $('#nrhy-hold')?.classList.add('is-holding'); } };
  const holdUp = () => {
    if (st !== 'hand' || !holdOn) return;
    const now = performance.now(); const ms = now - holdOn; holdOn = 0; $('#nrhy-hold')?.classList.remove('is-holding');
    if (ms >= 120) { handSegs.push(ms); handSegs.endAt = now; }
  };

  /* 판정 */
  const finish = (lens) => {
    if (st !== 'listen' && st !== 'hand') return;
    stopLoop(); setRecording(false);
    const p = list[idx]; const res = judgePattern(p, lens);
    clearBars(root); setCue(root, p, p.length);
    res.notes.forEach((x, i) => {
      if (x.ms) fillBar(root, i, x.ms, x.kind);
      tagBar(root.querySelector(`.nrhy-bar[data-i="${i}"]`), x.r);
    });
    const prev = results.findIndex((r) => r.i === idx);
    const rec = { i: idx, p, res, hand: mode === 'hand' };
    if (prev >= 0) results[prev] = rec; else results.push(rec);
    if (!firsts.some((r) => r.i === idx)) firsts.push(rec);
    if (!preview) logAttempt({ kind: 'speak', item: patternSay(p), ok: res.ok, ms: lens.reduce((a, b) => a + b, 0), where: '말하기', step: STEP, shown: patternName(p), answer: patternName(p), heard: res.word, extra: { sk: 'rhythm', ...(mode === 'hand' ? { hand: 1 } : {}) } });
    haptic(res.ok ? 'ok' : 'select');
    setAct('after', { res }); tell(`${res.word}. 참고로만 봐요`);
  };

  const next = () => {
    if (stepBusy()) return;
    stopDemo(); haptic('select');
    // 박자 사이 전환 화면(nd-step.js): 덮인 동안 다음 박자를 그리고, 걷힐 때 손 박자를 시작한다
    const last = idx >= list.length - 1;
    step = stepTo({
      n: idx + 2, total: list.length, last,
      swap: () => {
        if (gone) return;
        if (last) { done(); return; }
        idx += 1;
        setNProgress($('#nrhy-progress'), idx + 1, list.length);
        $('#nrhy-name').innerHTML = cueText(list[idx], 0);
        $('#nrhy-stage').innerHTML = barsHTML(list[idx]);
        setAct(mode === 'hand' ? 'hand' : 'ready');
      },
      done: () => { if (!gone && !last && mode === 'hand') startHand(); },
    });
  };

  /* 판 끝: 같은 화면에서 결과(연습 완료와 같은 모양) */
  const done = () => {
    stopLoop(); closeMic(); stopDemo(); st = 'done';
    const okN = results.filter((r) => r.res.ok).length;
    if (results.length && !preview) { logRound({ k: 'speak', s: 3, n: results.length, ok: okN }); finishSession('speak'); }
    // 판 끝 숫자·막대·분석은 첫 시도만(RESULT4). 커리큘럼 기록(logRound)은 예전 그대로 둔다(통과 규칙을 바꾸지 않음)
    const firstOk = firsts.filter((r) => r.res.ok).length; const rep = rhythmReport(firsts);
    const rows = results.map((r) => `<li class="n-playline nrhy-row"><span class="n-t-card">${esc(patternName(r.p))}</span><span class="nrhy-row__r is-${r.res.key}">${esc(r.res.word)}</span></li>`).join('');
    root.innerHTML = withRoundCard(nDone({
      exit: EXIT, cls: 'nfin nrhy-done', title: results.length ? '박자를 끝까지 맞춰 봤어요!' : '다음에 다시 해 봐요',
      big: firsts.length ? `${firstOk} / ${firsts.length}` : '0개', unit: firsts.length ? '처음에 맞음' : '맞음', art: nBars(firsts.map((r) => r.res.ok), `${firsts.length}개 중 처음에 ${firstOk}개 맞음`),
      sideTitle: results.length ? (results.some((r) => r !== firsts.find((f) => f.i === r.i)) ? '다시 해 본 뒤 박자' : '참고로 본 박자') : '', side: rows ? `<ul class="nfin-list">${rows}</ul>` : '',
      // 다음에 할 것 하나: 모두 85% 이상이면 다음 단계(모음 만들기), 아니면 한 번 더
      actions: rep && allGood(rep.rows) ? [{ label: '모음 만들기 하기', href: '#/practice/speak/vowel' }, { label: '한 번 더 하기', id: 'nrhy-retry' }] : [{ label: '한 번 더 하기', id: 'nrhy-retry' }, { label: '나가기', href: EXIT }],
    }), rep);
    window.scrollTo(0, 0); appear(root.firstElementChild);
  };

  const micOn = async () => { setAct('ready'); await startListen(); };
  const ACT = {
    'nrhy-demo': demo, 'nrhy-start': startListen, 'nrhy-again': () => (mode === 'hand' ? startHand() : startListen()), 'nrhy-next': next,
    'nrhy-stop': () => (mode === 'hand' ? finish(handSegs.slice()) : finish(seg ? seg.lengths() : [])), 'nrhy-hand': startHand, 'nrhy-mic-on': micOn,
    'nrhy-retry': () => { haptic('select'); window.location.hash = `#/practice/speak/rhythm?r=${Date.now() % 1e6}`; }, // 새 판(판 수가 늘어 패턴이 조금 바뀐다)
  };
  const onClick = (e) => { const b = e.target.closest('button'); if (b && ACT[b.id]) ACT[b.id](); };
  const onDown = (e) => { const b = e.target.closest('#nrhy-hold'); if (!b) return; e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* 없어도 됨 */ } holdDown(); };
  const onUp = () => holdUp();
  const onKeyDown = (e) => {
    if (e.code !== 'Space' || e.repeat || e.target.closest?.('a, button:not(#nrhy-hold), input, textarea')) return;
    if (st === 'hand') { e.preventDefault(); holdDown(); }
  };
  const onKeyUp = (e) => { if (e.code === 'Space' && st === 'hand') { e.preventDefault(); holdUp(); } };
  const onMenu = (e) => { if (e.target.closest('#nrhy-hold')) e.preventDefault(); };
  root.addEventListener('click', onClick);
  root.addEventListener('pointerdown', onDown); root.addEventListener('pointerup', onUp); root.addEventListener('pointercancel', onUp);
  root.addEventListener('contextmenu', onMenu);
  document.addEventListener('keydown', onKeyDown); document.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onUp);

  // 모양만 볼 때(사진): ?show=listen 듣는 중, ?show=after 판정 뒤, ?show=done 결과, ?nomic=1 마이크 없음
  const show = ctx.query.get('show');
  const pat = ctx.query.get('pat'); // 사진용: ?pat=SLS 로 첫 패턴 고정
  if (preview && /^[SL]{1,4}$/.test(pat || '')) { list[0] = pat; $('#nrhy-name').innerHTML = cueText(pat, 0); $('#nrhy-stage').innerHTML = barsHTML(pat); }
  for (let i = Number(ctx.query.get('at')) || 0; preview && i > 0 && idx < list.length - 1; i -= 1) next(); // ?at=4: 다섯째 패턴
  if (ctx.query.get('nomic') === '1') setAct('nomic', { help: MIC_HELP.denied });
  if (show === 'listen') { st = 'listen'; $('#nrhy-act').innerHTML = actHTML('listen'); $('#nrhy-cue').textContent = '지금 소리 내요'; const pp = list[idx]; paint([...pp].slice(0, -1).map((c) => UNIT[c]), UNIT[pp[pp.length - 1]] * 0.6, pp); setCue(root, pp, pp.length - 1); }
  if (show === 'after') { st = 'listen'; finish([...list[idx]].map((c, i) => (i === 1 ? UNIT[c] * 1.9 : UNIT[c] * 1.05))); }
  if (show === 'done') { results.push({ i: 0, p: list[0], res: judgePattern(list[0], [1250]) }, { i: 1, p: list[1], res: judgePattern(list[1], [420, 600]) }, { i: 2, p: list[2], res: judgePattern(list[2], [400, 1000, 400]) }); firsts.push(...results); done(); }

  return () => {
    gone = true; step(); stopLoop(); stopDemo(); closeMic();
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKeyDown); document.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onUp);
  };
}
