// COACH · AI 코치(#/coach) — 피그마 '12 AI 코치·분석 안'의 coach-phone·coach-pc.
// 폰·태블릿: 위 닫기·"코치", 말풍선, 계획 카드(파란 테두리, "오늘 계획 · N분", "바뀜 N", 줄마다 8→4), 빠른 질문 칩, 입력창.
// PC: 왼쪽 대화, 오른쪽 "오늘 계획" 판(지금 계획 + 통과 판정 한 줄).
// - 첫 말은 AI 없이 기록에서 만든 규칙 문장(coach-plan.js openingLine, 비용 0).
// - 계획은 [적용]을 눌러야만 바뀐다(applyPlan → 오늘 탭 코치 추천). [그대로]는 아무것도 안 바꾼다.
// - 서버가 실패하거나 키가 없으면(source 'rule') 규칙 추천(todayPlan) 카드를 보여 준다. 화면은 깨지지 않는다.
// - 서버로 보내는 것: 내가 쓴 말, 최근 대화 10개, 기록 요약(summaryFor), 지금 계획. 이름·이메일·녹음은 보내지 않는다.
// - 처음 쓸 때 국외 이전 동의 카드(coach-consent.js). 동의 전에는 입력창 대신 카드만, 서버도 403 으로 막는다.
import { esc, nIcon } from '../nd.js';
import { haptic, reducedMotion } from '../motion.js';
import { apiPost, requireLogin, getCachedSession } from '../auth-client.js';
import { applyLearning, migrateReview } from '../learn-store.js';
import { cellOf } from '../curriculum.js';
import { privacyUrl } from '../legal-links.js';
import { CONSENT_LINES, readLocal, setConsent, syncConsent, writeLocal } from '../coach-consent.js';
import { RULE_LINE, applyPlan, countText, currentPlan, itemTitle, minutesOf, openingLine, quickChips, summaryFor } from '../coach-plan.js';

export const nd = true;
export const layout = 'focus';

const SEND = '<svg class="n-ico" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const MAX_LEN = 300;
const ERR_REPLY = '지금은 코치와 연결이 안 돼요. 기록으로 정한 오늘 계획을 보여 드릴게요.';
const LOGIN_REPLY = '로그인하면 코치와 이야기할 수 있어요.';
const uid = () => getCachedSession().user?.id || '';
const LINE_ICON = { send: 'net', lock: 'account', trash: 'check', off: 'no' };

// 대화는 앱을 켜 둔 동안만 기억한다(화면을 나갔다 와도 남음). 날짜가 바뀌면 새로 시작.
let mem = null;
/** 헷갈린 짝이 몇 단계 것인지: 자모 낱자 자음 → 3단계, 모음 → 2단계, 그 밖(낱말·문장)은 붙이지 않음 */
const pairStage = (x) => (/^[ㄱ-ㅎ]$/.test(x.heard) ? 3 : /^[ㅏ-ㅣ]$/.test(x.heard) ? 2 : 0);
let st = null;

function freshState() {
  let base; try { base = currentPlan(); } catch { base = { items: [], minutes: 0, from: 'rule' }; }
  let first = ''; try { first = openingLine(); } catch { first = '오늘은 얼마나 연습할지 말해 주세요. 계획을 맞춰 드릴게요.'; }
  let chips = []; try { chips = quickChips(); } catch { chips = ['쉬운 걸로', '내일 계획 보기']; }
  const pairs = {}; try { for (const x of summaryFor().confused) { const c = pairStage(x); if (c && !pairs[c]) pairs[c] = `${x.heard}·${x.as}`; } } catch { /* 짝 없이 */ }
  return { day: new Date().toDateString(), pairs, msgs: [{ id: 1, role: 'coach', text: first }], seq: 1, base, chips, busy: false };
}

/* ───── 그리기 ───── */
/** 줄 이름: 헷갈린 짝이 있는 단계의 듣기·입 모양 칸은 짝을 붙인다("3단계 ㅅ·ㅈ 듣기") */
function rowTitle(cellId) {
  const c = cellOf(cellId); const t = itemTitle(cellId);
  const pair = st?.pairs?.[c?.n];
  return pair && (c.c === 1 || c.c === 2) ? t.replace(`${c.n}단계 `, `${c.n}단계 ${pair} `) : t;
}

const valueHtml = (it, anim) => {
  const unit = countText(it.cellId, it.count);
  if (it.prev && it.prev !== it.count) return `<b class="nco-val is-chg${anim ? ' is-pop' : ''}"><span class="n-num">${it.prev}</span><span aria-hidden="true">→</span><span class="sr-only">에서</span><span class="n-num">${it.count}</span><span class="sr-only">${esc(unit.replace(/^\d+/, ''))}로</span></b>`;
  if (!it.prev) return `<b class="nco-val is-chg${anim ? ' is-pop' : ''}"><span class="nco-new">새로</span> <span class="n-num">${esc(unit)}</span></b>`;
  return `<b class="nco-val"><span class="n-num">${esc(unit)}</span></b>`;
};

function planCard(m, { side = false } = {}) {
  const p = m.plan; const anim = !side && m.fresh && !reducedMotion();
  const rows = p.items.map((it, i) => `<li class="nco-row"><span class="nco-row__n n-num">${i + 1}</span><span class="nco-row__t">${esc(rowTitle(it.cellId))}</span>${valueHtml(it, anim)}</li>`).join('');
  const changed = p.changed ? `<span class="nco-card__chg">바뀜 ${p.changed}</span>` : '';
  let acts = '';
  if (!side && m.state === 'open') {
    acts = `<div class="nco-acts"><button type="button" class="n-btn" data-act="keep" data-m="${m.id}">그대로</button><button type="button" class="n-btn is-main" data-act="apply" data-m="${m.id}">적용</button></div>`;
  } else if (!side && m.state === 'applied') {
    acts = `<p class="nco-done">${nIcon('check')}<span>적용했어요. 오늘 탭 코치 추천이 바뀌었어요.</span></p><a class="n-btn is-main nco-go" href="#/today">오늘 탭에서 시작</a>`;
  } else if (!side && m.state === 'kept') {
    acts = '<p class="nco-done is-kept"><span>그대로 두었어요. 계획은 바뀌지 않았어요.</span></p>';
  } else if (!side && m.state === 'rule') {
    acts = '<a class="n-btn is-main nco-go" href="#/today">오늘 탭에서 시작</a>';
  }
  const title = m.state === 'rule' ? '기록으로 정한 오늘 계획' : '오늘 계획';
  return `<section class="nco-card${side ? ' is-side' : ''}" aria-label="${esc(`${title} ${p.minutes}분`)}">
    <header class="nco-card__top"><h3 class="nco-card__h">${title} · <span class="n-num">${p.minutes}</span>분</h3>${changed}</header>
    <ol class="nco-rows">${rows}</ol>${acts}</section>`;
}

function msgHtml(m) {
  const cls = `nco-msg is-${m.role}${m.fresh && !reducedMotion() ? ' is-in' : ''}`;
  const bubble = m.text ? `<p class="nco-bub">${esc(m.text)}</p>` : '';
  const card = m.plan ? planCard(m) : '';
  const login = m.login ? '<a class="n-btn is-main nco-go" href="#/auth?next=%23%2Fcoach">로그인</a>' : '';
  return `<li class="${cls}" data-id="${m.id}">${bubble}${card}${login}</li>`;
}

function sidePlan() {
  const b = st.base;
  if (!b?.items?.length) return '<p class="nco-empty">아직 오늘 계획이 없어요. 코치에게 시간을 말해 주세요.</p>';
  const m = { plan: { items: b.items.map((x) => ({ ...x, prev: x.count })), minutes: b.minutes, changed: 0 }, state: '' };
  return planCard(m, { side: true });
}

const sidePanel = () => `<h2 class="nco-side__h">오늘 계획</h2><div class="nco-side__plan">${sidePlan()}</div><p class="nco-rule">${esc(RULE_LINE)}</p>`;

/** 처음 쓸 때 한 번: 무엇을 어디로 보내는지 · 30일 안 삭제 · 학습 안 씀 · 안 쓰면 안 보냄 → [안 쓸래요][동의하고 시작] */
function gateHtml() {
  const lines = CONSENT_LINES.map((l) => `<li class="nco-gate__li">${nIcon(LINE_ICON[l.icon] || 'check')}<span>${esc(l.text)}</span></li>`).join('');
  const err = st.gateErr ? `<p class="nco-gate__err" role="alert">${nIcon('alert')}<span>${esc(st.gateErr)}</span></p>` : '';
  return `<div class="nco-gate" id="nco-gate">
      <section class="nco-card nco-gate__card" aria-labelledby="nco-gate-h">
        <h2 class="nco-gate__h" id="nco-gate-h">코치와 이야기하기 전에</h2>
        <ul class="nco-gate__list">${lines}</ul>
        <p class="nco-gate__more"><a href="${esc(`${privacyUrl()}#abroad`)}" target="_blank" rel="noopener" data-external>개인정보 처리방침 제12조 보기</a></p>
        ${err}
        <div class="nco-acts"><button type="button" class="n-btn" data-act="decline">안 쓸래요</button><button type="button" class="n-btn is-main" data-act="agree"${st.gateBusy ? ' disabled' : ''}>동의하고 시작</button></div>
      </section>
    </div>`;
}

function html() {
  if (!st.agreed) {
    return `<div class="nco-main">
      <header class="nco-head"><a class="n-sq is-quit" href="#/today" data-nav-back aria-label="닫기">${nIcon('close')}</a><h1 class="nco-title">코치</h1></header>
      ${gateHtml()}
    </div>
    <aside class="nco-side" aria-label="오늘 계획">${sidePanel()}</aside>`;
  }
  const chips = st.chips.map((c, i) => `<button type="button" class="nco-chip${i === 2 ? ' is-pc' : ''}" data-chip="${esc(c)}"${st.busy ? ' disabled' : ''}>${esc(c)}</button>`).join('');
  return `<div class="nco-main">
      <header class="nco-head"><a class="n-sq is-quit" href="#/today" data-nav-back aria-label="닫기">${nIcon('close')}</a><h1 class="nco-title">코치</h1></header>
      <ol class="nco-log" id="nco-log" aria-live="polite" aria-label="코치와 나눈 대화"><li class="nco-msg is-note"><p class="nco-rule">${esc(RULE_LINE)}</p></li>${st.msgs.map(msgHtml).join('')}${st.busy ? '<li class="nco-msg is-coach is-wait"><p class="nco-bub">코치가 생각하고 있어요</p></li>' : ''}</ol>
      <div class="nco-foot">
        <div class="nco-chips" role="group" aria-label="빠른 질문">${chips}</div>
        <form class="nco-input" id="nco-form" autocomplete="off">
          <label class="sr-only" for="nco-text">코치에게 말하기</label>
          <input id="nco-text" class="nco-text" type="text" maxlength="${MAX_LEN}" placeholder="코치에게 말하기" enterkeyhint="send"${st.busy ? ' disabled' : ''} />
          <button type="submit" class="nco-send" aria-label="보내기"${st.busy ? ' disabled' : ''}>${SEND}</button>
        </form>
      </div>
    </div>
    <aside class="nco-side" aria-label="오늘 계획">${sidePanel()}</aside>`;
}

/* ───── 서버 ───── */
function historyFor() {
  return st.msgs.slice(-10).filter((m) => m.text).map((m) => {
    let text = m.text;
    if (m.plan) text += ` (계획 카드: ${m.plan.items.map((x) => `${x.cellId} ${countText(x.cellId, x.count)}`).join(', ')}${m.state === 'applied' ? ', 적용함' : m.state === 'kept' ? ', 그대로 둠' : ''})`;
    return { role: m.role === 'me' ? 'me' : 'coach', text: text.slice(0, 400) };
  });
}

function ruleCard() {
  const b = st.base; if (!b?.items?.length) return null;
  return { items: b.items.map((x) => ({ ...x, prev: x.count })), minutes: b.minutes, changed: 0 };
}

async function ask(text) {
  const history = historyFor();
  let summary = { cells: [], confused: [], days7: 0, cur: null }; try { summary = summaryFor(); } catch { /* 기록 못 읽음: 빈 요약 */ }
  const body = { message: text, history, summary, plan: (st.base?.items || []).map((x) => ({ cellId: x.cellId, count: x.count })) };
  try {
    const res = await apiPost('/coach/chat', body);
    if (res?.source === 'ai' && res.plan?.items?.length) {
      const items = res.plan.items.filter((x) => cellOf(x.cellId)).map((x) => ({ cellId: x.cellId, count: x.count, prev: x.prev, reason: x.reason || '' }));
      return { role: 'coach', text: res.reply, plan: { items, minutes: res.plan.minutes || minutesOf(items), changed: items.filter((x) => x.prev !== x.count).length }, state: 'open' };
    }
    if (res?.source === 'rule') { const p = ruleCard(); return { role: 'coach', text: res.reply, plan: p, state: p ? 'rule' : '' }; }
    return { role: 'coach', text: res?.reply || ERR_REPLY };
  } catch (err) {
    if (err?.status === 401 || err?.code === 'UNAUTHENTICATED' || err?.code === 'AUTH_REQUIRED') return { role: 'coach', text: LOGIN_REPLY, login: true };
    if (err?.status === 403 && err?.code === 'CONSENT_REQUIRED') return { consent: true }; // 동의 전·철회 뒤: 카드를 다시
    const p = ruleCard(); return { role: 'coach', text: ERR_REPLY, plan: p, state: p ? 'rule' : '' };
  }
}

/* ───── 화면 ───── */
export function render() {
  try { migrateReview(); applyLearning(); } catch { /* 기록 정리 실패해도 화면은 */ }
  if (!mem || mem.day !== new Date().toDateString()) mem = freshState();
  else { try { mem.base = currentPlan(); } catch { /* 그대로 */ } }
  st = mem;
  st.agreed = readLocal(uid()) === true; st.gateErr = ''; st.gateBusy = false;
  for (const m of st.msgs) m.fresh = false;
  return `<div class="n-page nco" id="nco">${html()}</div>`;
}

export function mount(root) {
  const host = root.querySelector('#nco');
  let alive = true;
  const draw = (focusInput = false) => {
    if (!alive) return;
    const log = host.querySelector('#nco-log');
    const typed = host.querySelector('#nco-text')?.value || '';
    host.innerHTML = html();
    const input = host.querySelector('#nco-text'); if (input) input.value = typed;
    const l2 = host.querySelector('#nco-log');
    if (l2) l2.scrollTop = l2.scrollHeight;
    if (focusInput && (log || st.agreed)) input?.focus({ preventScroll: true });
  };
  const send = async (raw) => {
    const text = String(raw || '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
    if (!text || st.busy) return;
    if (!(await requireLogin('#/coach'))) return;
    haptic('select');
    st.msgs.push({ id: ++st.seq, role: 'me', text, fresh: true });
    st.busy = true;
    const input = host.querySelector('#nco-text'); if (input) input.value = '';
    draw();
    const reply = await ask(text);
    for (const m of st.msgs) m.fresh = false;
    st.busy = false;
    if (reply.consent) { // 서버가 동의를 못 찾음(다른 기기에서 끔 등): 보낸 말은 입력창으로 돌려 두고 카드
      st.pending = text; st.msgs.pop(); writeLocal(uid(), false); st.agreed = false; draw();
      return;
    }
    st.msgs.push({ id: ++st.seq, ...reply, fresh: true });
    if (st.msgs.length > 40) st.msgs.splice(1, st.msgs.length - 40); // 첫 말은 남긴다
    draw(true);
  };
  const agree = async () => {
    if (st.gateBusy) return;
    if (!(await requireLogin('#/coach'))) return;
    st.gateBusy = true; st.gateErr = ''; draw();
    const ok = await setConsent(true);
    st.gateBusy = false;
    if (!ok) { st.gateErr = '동의를 기록하지 못했어요. 인터넷을 확인하고 다시 눌러 주세요.'; draw(); return; }
    haptic('success'); st.agreed = true; draw(true);
    if (st.pending) { const input = host.querySelector('#nco-text'); if (input) input.value = st.pending; st.pending = ''; }
  };
  const onClick = (e) => {
    const gate = e.target.closest('[data-act="agree"], [data-act="decline"]');
    if (gate) { if (gate.dataset.act === 'agree') agree(); else location.hash = '#/today'; return; }
    const chip = e.target.closest('[data-chip]');
    if (chip) { send(chip.dataset.chip); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const m = st.msgs.find((x) => String(x.id) === act.dataset.m);
    if (!m?.plan || m.state !== 'open') return;
    for (const x of st.msgs) x.fresh = false;
    if (act.dataset.act === 'apply') {
      const saved = applyPlan({ items: m.plan.items.map((x) => ({ cellId: x.cellId, count: x.count, reason: x.reason })) });
      if (saved) { m.state = 'applied'; st.base = { ...saved, from: 'coach' }; haptic('success'); } else { m.state = 'kept'; }
    } else {
      m.state = 'kept'; haptic('select');
    }
    draw();
    host.querySelector(`.nco-msg[data-id="${m.id}"] .nco-done, .nco-msg[data-id="${m.id}"] .nco-go`)?.focus?.({ preventScroll: true });
  };
  const onSubmit = (e) => { e.preventDefault(); send(host.querySelector('#nco-text')?.value); };
  host.addEventListener('click', onClick);
  host.addEventListener('submit', onSubmit);
  const log = host.querySelector('#nco-log'); if (log) log.scrollTop = log.scrollHeight;
  // 서버 기준으로 다시 맞춘다(다른 기기에서 동의·철회했을 수 있음). 로그인 안 했으면 묻지 않는다
  if (getCachedSession().authenticated) syncConsent().then((g) => { if (g !== null && alive && g !== st.agreed) { st.agreed = g; draw(); } });
  return () => { alive = false; host.removeEventListener('click', onClick); host.removeEventListener('submit', onSubmit); };
}
