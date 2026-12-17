// P5-V · 말하기 4단계 '모음 만들기' (단계 카드 → 바로 과제)
// 위(왼쪽): 목표 모음과 본보기 얼굴(입 모양 보기) / 아래(오른쪽): 모음 지도와 말하기 자리
// 마이크 소리에서 포먼트(F1·F2)를 바로 구해 지도 위 점으로 보여 준다. 목표 칸에 0.7초 머물면 성공.
// 처음 한 번 '아—' 로 목소리를 맞춘다(남녀·아이 차이). 맞춘 값은 이 기기에만 둔다. 소리는 저장하지 않는다.
// 판정은 참고로만 보여 준다. 기록: 모음마다 learn-store 문항 기록(말하기 · 모음 만들기), 판 끝에 커리큘럼 판 기록(말하기 4단계)
import { nQuit, nProgress, setNProgress, nRound, nButton, nIcon, nDone, nBars, appear, esc } from '../nd.js';
import { nFacePlayer, bindFace } from '../nd-face.js';
import { haptic, setRecording } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { stop as stopTts } from '../tts-play.js';
import { openMic } from '../speak-rec.js';
import { beginSession, logAttempt, finishSession } from '../learn-store.js';
import { vowelReport, allGood } from '../round-report.js';
import { withRoundCard } from './nd-round-card.js';
import { logRound, readRounds } from '../curriculum.js';
import { VOWELS, NEAR, HOLD_MS, K_DEFAULT, formantsOf, scaleFromA, norm, nearest, inTarget, toMap, planOf, holdStep, median, dist } from '../speak-vowel.js';

export const nd = true;

const EXIT = '#/practice';
const STEP = '모음 만들기';
const K_KEY = 'liplab.vowel.k';
const TRY_MS = 15000; // 모음 하나에 주는 시간
const CAL_FRAMES = 30; // '아' 맞추기에 쓰는 목소리 토막 수(약 1초)
const MIC_HELP = {
  denied: '주소창에서 마이크를 허용해 주세요',
  nomic: '마이크가 연결돼 있는지 확인해 주세요',
  busy: '마이크를 쓰는 다른 앱을 닫아 주세요',
  unsupported: '크롬·사파리·엣지 최신판에서 열어 주세요',
  error: '잠시 뒤에 다시 눌러 주세요',
};
const WORD = { ok: '머물렀어요', near: '가까이 갔어요', far: '다시 해 봐요' };

const readK = () => { try { const v = JSON.parse(localStorage.getItem(K_KEY) || 'null'); return v && v.k1 > 0 && v.k2 > 0 ? v : null; } catch { return null; } };
const saveK = (k) => { try { localStorage.setItem(K_KEY, JSON.stringify({ ...k, t: Date.now() })); } catch { /* 못 적어도 이번 판은 계속 */ } };
/** ㅏ·ㅣ·ㅜ 를 한 판에서 셋 넘게 머물렀으면 ㅓ·ㅡ 까지 */
const moreOpen = () => { try { return readRounds().some((r) => r.k === 'speak' && r.s === 4 && r.ok >= 3); } catch { return false; } };

/* ───────── 모음 지도 ───────── */
const W = 400; const H = 280; const PAD = 34;
const px = (p) => { const m = toMap(p); return { x: PAD + m.x * (W - PAD * 2), y: PAD + m.y * (H - PAD * 2) }; };
const RING = 2 * Math.PI * 34;
function mapHTML(set, target) {
  const zones = set.map((v) => {
    const c = px(VOWELS[v]); const on = v === target;
    return `<g class="nvow-zone${on ? ' is-target' : ''}" data-v="${esc(v)}"><circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="30"/>${on ? `<circle class="nvow-ring" cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="34" stroke-dasharray="0 ${RING.toFixed(1)}" transform="rotate(-90 ${c.x.toFixed(1)} ${c.y.toFixed(1)})"/>` : ''}<text x="${c.x.toFixed(1)}" y="${(c.y + 1).toFixed(1)}">${esc(v)}</text></g>`;
  }).join('');
  return `<div class="nvow-map">
    <div class="nvow-axes" aria-hidden="true"><span>입술 옆으로</span><span>입술 동그랗게</span></div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="모음 지도. 목표는 ${esc(target)} 칸"><rect class="nvow-bg" x="1" y="1" width="${W - 2}" height="${H - 2}" rx="20"/>${zones}<path class="nvow-trail" id="nvow-trail" d=""/><circle class="nvow-dot is-rest" id="nvow-dot" r="12" cx="-40" cy="-40"/></svg>
    <p class="nvow-down" aria-hidden="true">아래로 갈수록 입을 크게</p>
  </div>`;
}

/* ───────── 말하기 자리 ───────── */
function actHTML(st, o = {}) {
  if (st === 'nomic') return `<h2 class="n-t-card nrhy-say">${esc(o.help || '마이크를 쓸 수 없어요')}</h2><div class="n-btns">${nButton({ label: '건너뛰기', id: 'nvow-skip' })}${nButton({ label: '마이크 켜기', kind: 'main', id: 'nvow-mic-on' })}</div>`;
  if (st === 'listen') {
    return `<div class="nvow-live"><p class="n-t-card nrhy-say" id="nvow-cue">${esc(o.cue || '소리를 길게 내요')}</p>${nRound({ id: 'nvow-stop', label: '그만하기', icon: 'stop', kind: 'recording' })}</div><div class="nrhy-tip" id="nvow-tip" hidden></div>`;
  }
  if (st === 'after') {
    return `<p class="nrhy-res is-${o.key}" role="status"><span class="nrhy-res__mark">${nIcon(o.key === 'ok' ? 'check' : 'again')}</span><span class="n-t-body-b n-c-sub">참고</span><strong class="n-t-title">${esc(o.word)}</strong></p>
      <div class="n-btns">${nButton({ label: '다시 하기', id: 'nvow-again' })}${nButton({ label: '다음', kind: 'main', id: 'nvow-next' })}</div>`;
  }
  if (st === 'cal') {
    return `<p class="n-t-card nrhy-say">먼저 ‘아—’ 하고 길게 내 주세요</p><div class="n-btns">${nButton({ label: '건너뛰기', id: 'nvow-cal-skip' })}${nButton({ label: '시작', kind: 'main', id: 'nvow-cal', icon: 'mic' })}</div>`;
  }
  return `<div class="n-btns">${nButton({ label: '다시 맞추기', id: 'nvow-recal' })}${nButton({ label: '시작', kind: 'main', id: 'nvow-start', icon: 'mic' })}</div>`;
}
const titleHTML = (v, cal) => (cal
  ? '목소리 맞추기 <span class="nspk-key">아</span>'
  : `<span class="nspk-key">${esc(VOWELS[v].say)}</span> 소리를 내요`);

export function render() {
  const plan = planOf(moreOpen()); const cal = !readK(); const v = plan.items[0];
  return `<div class="n-focus nspk nvow">
    <section class="n-stage" aria-label="본보기">
      <div class="n-topbar">${nQuit({ href: EXIT })}${nProgress({ value: 1, max: plan.items.length, id: 'nvow-progress' })}</div>
      <h1 class="n-stage__q n-t-title nspk-line" id="nvow-name">${titleHTML(cal ? 'ㅏ' : v, cal)}</h1>
      <div class="n-stage__mid nvow-mid">${nFacePlayer({ id: 'nvow-face', playLabel: '입 모양 보기' }).replace('class="n-round"', 'class="n-round is-white"')}
        <div class="nvow-board" id="nvow-board">${mapHTML(plan.set, cal ? 'ㅏ' : v)}</div></div>
    </section>
    <section class="n-choose" aria-label="내 소리">
      <ul class="npl-rules nrhy-rules"><li class="n-t-body-b">점을 목표 칸 안에 머물게 해요</li><li class="n-t-body-b">소리는 저장하지 않아요</li></ul>
      <div class="nspk-act nrhy-act" id="nvow-act">${actHTML(cal ? 'cal' : 'ready')}</div>
    </section>
    <p class="sr-only" id="nvow-sr" role="status"></p>
  </div>`;
}

export function mount(root, ctx) {
  const $ = (s) => root.querySelector(s);
  const preview = !!ctx.query.get('show');
  let plan = planOf(moreOpen()); let k = readK() || { ...K_DEFAULT }; let calibrating = !readK();
  let idx = 0; let st = calibrating ? 'cal' : 'ready'; let gone = false; let opening = false; let step = () => {};
  let results = []; // [{ i, v, key, word }] 모음마다 마지막 시도
  const firsts = []; // 모음마다 첫 시도(판 끝 숫자·분석, RESULT4)
  let meter = { voiced: 0, inside: 0, drift: {} }; // 이번 시도: 소리가 잡힌 칸·목표 칸 안·가까운 모음별 칸
  let ac = null; let an = null; let stream = null; let buf = null; let raf = 0;
  let held = 0; let best = 9; let t0 = 0; let last = 0; let frameN = 0; let lastVoice = 0; let hinted = false;
  const calF1 = []; const calF2 = []; const trail = [];
  beginSession('speak');
  const target = () => (calibrating ? 'ㅏ' : plan.items[idx]);
  const face = bindFace($('#nvow-face'), { text: () => VOWELS[target()].say, sound: true, autoplay: false });
  const tell = (t) => { const el = $('#nvow-sr'); if (el) el.textContent = t; };

  const closeMic = () => {
    setRecording(false);
    try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* 이미 멈춤 */ }
    try { ac?.close(); } catch { /* 이미 닫힘 */ }
    stream = null; ac = null; an = null; buf = null;
  };
  const stopLoop = () => { cancelAnimationFrame(raf); raf = 0; setRecording(false); };
  const setAct = (next, o) => {
    const had = $('#nvow-act').contains(document.activeElement);
    st = next; $('#nvow-act').innerHTML = actHTML(next, o);
    if (had || next === 'after') $('#nvow-act button')?.focus({ preventScroll: true });
    if (next === 'after' || next === 'nomic') appear($('#nvow-act'), { y: 0, ms: 180 });
  };
  const redraw = () => {
    $('#nvow-name').innerHTML = titleHTML(target(), calibrating);
    $('#nvow-board').innerHTML = mapHTML(plan.set, target());
    appear($('#nvow-name')); appear($('#nvow-board'));
  };
  const putDot = (p) => {
    const dot = $('#nvow-dot'); const path = $('#nvow-trail'); if (!dot) return;
    if (!p) { dot.classList.add('is-rest'); return; }
    const c = px(p); dot.classList.remove('is-rest');
    dot.setAttribute('cx', c.x.toFixed(1)); dot.setAttribute('cy', c.y.toFixed(1));
    trail.push(c); while (trail.length > 14) trail.shift();
    path.setAttribute('d', trail.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(''));
  };
  const putRing = (f) => { const r = $('#nvow-board .nvow-ring'); if (r) r.setAttribute('stroke-dasharray', `${(RING * Math.min(1, f)).toFixed(1)} ${RING.toFixed(1)}`); };

  const ensureMic = async () => {
    if (stream) return true;
    const mic = await openMic();
    if (gone) { mic.stream?.getTracks().forEach((t) => t.stop()); return false; }
    if (mic.error) { setAct('nomic', { help: MIC_HELP[mic.error] ?? MIC_HELP.error }); tell('마이크를 쓸 수 없어요'); return false; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ac = new AC(); an = ac.createAnalyser(); an.fftSize = 2048;
      ac.createMediaStreamSource(mic.stream).connect(an);
      stream = mic.stream; buf = new Float32Array(an.fftSize);
      return true;
    } catch { mic.stream?.getTracks().forEach((t) => t.stop()); setAct('nomic', { help: MIC_HELP.unsupported }); return false; }
  };

  const listen = async () => {
    if (opening || st === 'listen') return;
    if (face.isPlaying()) face.stop(); else stopTts();
    haptic('select'); opening = true;
    const ok = await ensureMic(); opening = false;
    if (!ok || gone) return;
    try { await ac.resume?.(); } catch { /* 이미 켜짐 */ }
    held = 0; best = 9; frameN = 0; hinted = false; trail.length = 0; calF1.length = 0; calF2.length = 0;
    meter = { voiced: 0, inside: 0, drift: {} };
    t0 = performance.now(); last = t0; lastVoice = t0;
    setAct('listen', { cue: calibrating ? '‘아—’ 하고 길게 내요' : `‘${VOWELS[target()].say}—’ 하고 길게 내요` });
    setRecording(true); tell('듣고 있어요');
    putRing(0);
    raf = requestAnimationFrame(loop);
  };
  const loop = (now) => {
    if (gone || st !== 'listen') return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(100, now - last); last = now; frameN += 1;
    if (frameN % 2) return; // 두 장에 한 번(약 30번/초) 계산
    an.getFloatTimeDomainData(buf);
    const f = formantsOf(buf, ac.sampleRate, { gate: 0.008 });
    if (f) lastVoice = now;
    if (calibrating) {
      if (f) { calF1.push(f.f1); calF2.push(f.f2); putDot(norm(f, k)); }
      putRing(calF1.length / CAL_FRAMES);
      if (calF1.length >= CAL_FRAMES) { calDone(scaleFromA(median(calF1), median(calF2))); return; }
    } else {
      const p = f ? norm(f, k) : null;
      putDot(p);
      if (p) { const d = dist(p, VOWELS[target()]); if (nearest(p, plan.set).v === target()) best = Math.min(best, d); }
      if (p) { const nv = nearest(p, plan.set).v; meter.voiced += 1; meter.drift[nv] = (meter.drift[nv] || 0) + 1; if (inTarget(p, target(), plan.set)) meter.inside += 1; }
      held = holdStep(held, { inside: !!p && inTarget(p, target(), plan.set), voiced: !!p }, dt * 2);
      putRing(held / HOLD_MS);
      $('#nvow-board .nvow-zone.is-target')?.classList.toggle('is-in', !!p && inTarget(p, target(), plan.set));
      if (held >= HOLD_MS) { judge('ok'); return; }
    }
    if (!hinted && now - lastVoice > 5000) {
      hinted = true; const tip = $('#nvow-tip');
      if (tip) { tip.hidden = false; tip.innerHTML = '<p class="n-t-body">소리가 안 잡혀요. 마이크 가까이에서 더 크게, 길게 내 봐요.</p>'; }
      tell('소리가 안 잡혀요');
    }
    if (now - t0 > TRY_MS) { if (calibrating) calDone(null); else judge(best <= NEAR * 1.6 ? 'near' : 'far'); }
  };

  /* '아' 맞추기 */
  const calDone = (kk) => {
    stopLoop();
    if (kk) { k = kk; saveK(k); }
    calibrating = false; haptic(kk ? 'ok' : 'select');
    tell(kk ? '목소리를 맞췄어요' : '보통 목소리로 맞췄어요');
    redraw(); setAct('ready');
    const say = $('#nvow-act'); say?.insertAdjacentHTML('afterbegin', `<p class="n-t-card nrhy-say">${kk ? '목소리를 맞췄어요' : '보통 목소리로 맞췄어요'}</p>`);
  };

  const judge = (key) => {
    if (st !== 'listen') return;
    stopLoop();
    const v = target(); const word = WORD[key];
    const rec = { i: idx, v, key, word, ...meter };
    const prev = results.findIndex((r) => r.i === idx); if (prev >= 0) results[prev] = rec; else results.push(rec);
    if (!firsts.some((r) => r.i === idx)) firsts.push(rec);
    if (!preview) logAttempt({ kind: 'speak', item: VOWELS[v].say, ok: key === 'ok', ms: performance.now() - t0, where: '말하기', step: STEP, shown: v, answer: v, heard: word, extra: { sk: 'vowel' } });
    haptic(key === 'ok' ? 'ok' : 'select');
    setAct('after', { key, word }); tell(`${v} ${word}. 참고로만 봐요`);
  };

  const next = () => {
    if (face.isPlaying()) face.stop(); else stopTts();
    haptic('select');
    if (stepBusy()) return;
    // 모음 사이 전환 화면(nd-step.js)
    const last = idx >= plan.items.length - 1;
    step = stepTo({
      n: idx + 2, total: plan.items.length, last,
      swap: () => { if (gone) return; if (last) { done(); return; } idx += 1; setNProgress($('#nvow-progress'), idx + 1, plan.items.length); redraw(); setAct('ready'); },
    });
  };
  const skip = () => { // 마이크가 안 될 때: 기록 없이 다음 모음(마지막이면 결과)
    if (calibrating) { calibrating = false; redraw(); setAct('nomic', { help: MIC_HELP.denied }); return; }
    if (idx >= plan.items.length - 1) { done(); return; }
    idx += 1; setNProgress($('#nvow-progress'), idx + 1, plan.items.length); redraw(); setAct('nomic', { help: MIC_HELP.denied });
  };

  const done = () => {
    stopLoop(); closeMic(); face.destroy(); st = 'done';
    const okN = results.filter((r) => r.key === 'ok').length;
    if (results.length && !preview) { logRound({ k: 'speak', s: 4, n: results.length, ok: okN }); finishSession('speak'); }
    // 판 끝 숫자·막대·분석은 첫 시도만(RESULT4). 커리큘럼 기록(logRound)은 예전 그대로
    const firstOk = firsts.filter((r) => r.key === 'ok').length; const rep = vowelReport(firsts);
    const rows = results.map((r) => `<li class="n-playline nrhy-row"><span class="n-t-title">${esc(r.v)}</span><span class="nrhy-row__r is-${r.key}">${esc(r.word)}</span></li>`).join('');
    root.innerHTML = withRoundCard(nDone({
      exit: EXIT, cls: 'nfin nrhy-done', title: results.length ? '모음을 끝까지 내 봤어요!' : '마이크가 되면 다시 해 봐요',
      big: firsts.length ? `${firstOk} / ${firsts.length}` : '0개', unit: firsts.length ? '처음에 머묾' : '머물렀어요', art: nBars(firsts.map((r) => r.key === 'ok'), `${firsts.length}개 중 처음에 ${firstOk}개 머묾`),
      sideTitle: results.length ? (results.some((r) => r !== firsts.find((f) => f.i === r.i)) ? '다시 해 본 뒤 모음' : '참고로 본 모음') : '', side: rows ? `<ul class="nfin-list">${rows}</ul>` : '',
      // 다음에 할 것 하나: 모두 85% 이상이면 다음 단계(문장 읽기), 아니면 한 번 더
      actions: rep && allGood(rep.rows) ? [{ label: '문장 읽기 하기', href: '#/practice/speak' }, { label: '한 번 더 하기', id: 'nvow-retry' }] : [{ label: '한 번 더 하기', id: 'nvow-retry' }, { label: '나가기', href: EXIT }],
    }), rep);
    window.scrollTo(0, 0); appear(root.firstElementChild);
  };
  const retry = () => { haptic('select'); window.location.hash = `#/practice/speak/vowel?r=${Date.now() % 1e6}`; };

  const recal = () => { calibrating = true; redraw(); setAct('cal'); };
  const calSkip = () => { calibrating = false; k = { ...K_DEFAULT }; redraw(); setAct('ready'); };
  const micOn = async () => { haptic('select'); const ok = await ensureMic(); if (ok) setAct(calibrating ? 'cal' : 'ready'); };
  const ACT = {
    'nvow-start': listen, 'nvow-cal': listen, 'nvow-again': listen, 'nvow-next': next, 'nvow-skip': skip, 'nvow-mic-on': micOn,
    'nvow-stop': () => { if (calibrating) { stopLoop(); setAct('cal'); } else judge(best <= NEAR * 1.6 ? 'near' : 'far'); },
    'nvow-recal': recal, 'nvow-cal-skip': calSkip, 'nvow-retry': retry,
  };
  const onClick = (e) => { const b = e.target.closest('button'); if (b && ACT[b.id]) ACT[b.id](); };
  root.addEventListener('click', onClick);

  // 모양만 볼 때(사진): ?show=listen 듣는 중, ?show=after 판정 뒤, ?show=done 결과, ?nomic=1 마이크 없음
  const show = ctx.query.get('show');
  if (ctx.query.get('nomic') === '1') setAct('nomic', { help: MIC_HELP.denied });
  if (show === 'listen' || show === 'after') {
    calibrating = false; redraw(); st = 'listen'; $('#nvow-act').innerHTML = actHTML('listen', { cue: `‘${VOWELS[target()].say}—’ 하고 길게 내요` });
    const p = VOWELS[target()]; [[1.25, 0.8], [1.15, 0.88], [1.08, 0.95], [1.03, 0.99], [1.01, 1]].forEach(([a, b]) => putDot({ f1: p.f1 * a, f2: p.f2 * b }));
    putRing(0.6); $('#nvow-board .nvow-zone.is-target')?.classList.add('is-in');
    if (show === 'after') { putRing(1); judge('ok'); }
  }
  if (show === 'done') { results = [{ i: 0, v: 'ㅏ', key: 'ok', word: WORD.ok, voiced: 42, inside: 38, drift: { ㅏ: 40, ㅜ: 2 } }, { i: 1, v: 'ㅣ', key: 'ok', word: WORD.ok, voiced: 35, inside: 31, drift: { ㅣ: 33, ㅏ: 2 } }, { i: 2, v: 'ㅜ', key: 'near', word: WORD.near, voiced: 60, inside: 14, drift: { ㅜ: 20, ㅏ: 31, ㅣ: 9 } }]; firsts.push(...results); done(); } // 보기용 값(사진)

  return () => {
    gone = true; step(); stopLoop(); closeMic(); if (st !== 'done') face.destroy(); stopTts();
    root.removeEventListener('click', onClick);
  };
}
