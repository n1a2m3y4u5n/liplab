// P9-5 · 대화 연습 마침: 나눈 말이 한눈에(물결), 내가 한 말은 카드에 담기
import { nDone, nButton, nIcon, esc } from '../nd.js';
import { finishSession } from '../learn-store.js';
import { haptic } from '../motion.js';
import { store, newCardId } from './dc3-extra.js';
import { p9State, getActiveTurns, saveCurrentSituation, loadPlaceDialogue, hasDialogue } from './p9-data.js';
import { isExhibit } from '../exhibit.js';
import { findScene } from './p6-situation.js';
import { lengthKey } from './situation-data.js';
import { nkSaidWave } from './nd-talk-parts.js';
import { logRound } from '../curriculum.js';
import { talkReport } from '../round-report.js';
import { withRoundCard } from './nd-round-card.js';

export const nd = true;

const sceneOf = (ctx) => (ctx.query.get('from') === 'p6' ? findScene(ctx.query.get('place')) : null);
const size = (s) => Math.max(2, String(s || '').replace(/[^가-힣0-9A-Za-z]/g, '').length);
/** 주고받은 말끼리 한 줄로 묶는다 */
function pairs(turns) {
  const rows = [];
  turns.forEach((t) => {
    const last = rows[rows.length - 1];
    if (t.speaker === 'me' && last && !last.me) last.me = t;
    else if (t.speaker === 'me') rows.push({ me: t });
    else rows.push({ other: t });
  });
  return rows;
}
function art(turns) {
  const rows = pairs(turns).slice(0, 6);
  if (!rows.length) return '';
  const len = rows.map((r) => [r.other ? size(r.other.text) : 0, r.me ? size(r.me.text) : 0]);
  const most = Math.max(1, ...len.map(([a, b]) => a + b));
  const width = ([a, b]) => `width:${Math.round(((a + b) / most) * 100)}%`;
  const [a0, b0] = len[0] ?? [1, 1];
  return `<div class="nk-saids" role="img" aria-label="${esc(`${rows.length}번 주고받은 말의 소리 모양`)}">
    <div class="nk-saids__who n-t-sub-b" style="${width([a0, b0])}" aria-hidden="true">${a0 ? `<span style="flex:${a0} 1 0">${esc(rows[0].other.speakerName)}</span>` : ''}${b0 ? `<span style="flex:${b0} 1 0">나</span>` : ''}</div>
    ${rows.map((r, i) => `<div class="nk-saids__row" style="${width(len[i])}">${r.other ? nkSaidWave(r.other.text, false, len[i][0]) : ''}${r.me ? nkSaidWave(r.me.text, true, len[i][1]) : ''}</div>`).join('')}</div>`;
}
/** 끝 화면 제목: 칭찬은 실제 결과와 맞게(페르소나 평가 12-15: 다르게 들린 낱말이 6개인데 '끝까지 이야기했어요!').
 *  말한 차례가 모두 같게 들렸을 때만 '또렷하게', 다르게 들린 차례가 있으면 마친 것만 말한다 */
function titleOf(noisy) {
  const v = Object.values(p9State.heard || {});
  const spoke = v.filter((x) => x === 'same' || x === 'differ');
  if (spoke.length && spoke.every((x) => x === 'same')) return noisy ? '소음 속에서도 또렷하게 말했어요!' : '끝까지 또렷하게 말했어요!';
  if (spoke.some((x) => x === 'differ')) return noisy ? '소음 속 대화를 끝까지 마쳤어요' : '대화를 끝까지 마쳤어요';
  return noisy ? '소음 속 대화를 끝까지 했어요!' : '끝까지 이야기했어요!';
}
const kept = () => `<span class="nk-mine__in n-t-btn">${nIcon('check')}담았어요</span>`;
const has = (text) => store.cards.some((c) => c.text === text);

export function render(ctx) {
  const scene = sceneOf(ctx);
  const len = lengthKey(ctx.query.get('len') || p9State.length);
  const variant = Math.max(0, Number(ctx.query.get('v')) || 0);
  if (scene && (p9State.place !== scene.id || p9State.length !== len || p9State.variant !== variant || !p9State.customTurns)) loadPlaceDialogue(scene, '', len, variant); // 주소로 바로 들어왔을 때
  if (!hasDialogue(scene) && !isExhibit()) { setTimeout(() => location.replace('#/practice/my-situation')); return '<div></div>'; } // 만든 대화가 없으면 만들기 화면으로
  const turns = getActiveTurns();
  const mine = [...new Set(turns.filter((t) => t.speaker === 'me').map((t) => t.text))];
  const noisy = !!scene && ctx.query.get('noise') === '1'; // 시끄러운 곳 대화(3단계)
  const again = scene ? `#/practice/situation?place=${encodeURIComponent(scene.id)}&len=${len}&v=${variant}${noisy ? '&noise=1' : ''}` : '#/practice/my-situation/play';
  // 판 끝 분석(RESULT4): 도움 없이 들은 말·앱에 그대로 들린 내 말, 도움을 쓴 말·막힌 말, 다음엔 이 줄부터
  const rep = talkReport(turns, p9State.aids || {}, p9State.heard || {});
  const from = rep?.from > 1 ? { label: `${rep.from}번째 말부터 다시`, href: `${again}${again.includes('?') ? '&' : '?'}turn=${rep.from}` } : null;
  return withRoundCard(nDone({
    exit: '#/practice', title: titleOf(noisy), cls: 'nk-done', art: art(turns),
    sideTitle: '내가 한 말',
    side: `<div>${mine.map((text, i) => `<div class="nk-mine"><p class="n-t-card">${esc(text)}</p>${has(text) ? kept() : nButton({ label: '카드에 담기', attrs: { 'data-keep': i, 'aria-label': `‘${text}’ 카드에 담기` } })}</div>`).join('')}</div>`,
    actions: from ? [from, { label: '처음부터 다시', href: again }] : rep?.from === 1 ? [{ label: '처음부터 다시', href: again }, { label: '나가기', href: '#/practice' }] : [{ label: '한 번 더 하기', href: again }, { label: '나가기', href: '#/practice' }],
  }), rep, { place: 'side' });
}

export function mount(root, ctx) {
  if (!root.querySelector('.n-done')) return undefined; // 만든 대화가 없어 만들기 화면으로 보냈을 때
  if (!getActiveTurns().length) { location.replace('#/practice/stages?t=talk'); return undefined; } // 나눈 대화가 없으면(주소로 바로 들어옴) 목록으로
  // 이 화면은 어디서 왔는지 기억하지 않아서, X 는 적어 둔 주소로 바로 간다
  root.querySelector('.n-sq.is-quit')?.removeAttribute('data-nav-back');
  const scene = sceneOf(ctx);
  if (!scene && p9State.customTurns?.length && p9State.genMeta) saveCurrentSituation(); // 내가 만든 상황만 '전에 만든 상황'에 담는다(장소 대화는 담지 않는다)
  const fin = finishSession('talk');
  // 커리큘럼: 장소 대화를 끝까지 했으면 단계(짧은 대화 1 · 긴 대화 2)와 장소를 적는다(다음 장소 자동 고르기에 쓴다). 같은 끝 화면을 다시 열면(요약을 다시 받음) 다시 적지 않는다
  // 시끄러운 곳 대화(?noise=1)는 3단계
  if (scene && fin && !fin.logged) { fin.logged = true; logRound({ k: 'talk', s: ctx.query.get('noise') === '1' ? 3 : lengthKey(ctx.query.get('len') || p9State.length) === 'short' ? 1 : 2, x: scene.id }); }
  else if (!scene && fin && !fin.logged && p9State.customTurns?.length) { fin.logged = true; logRound({ k: 'talk', s: 1, x: 'mine' }); } // 내 상황 대화: 6단계 ④ 말해 보기 칸 기록(CURR6)
  const mine = [...new Set(getActiveTurns().filter((t) => t.speaker === 'me').map((t) => t.text))];
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-keep]'); if (!b) return;
    const text = mine[Number(b.dataset.keep)];
    if (!has(text)) store.cards.unshift({ id: newCardId(), cat: '내 상황', text });
    haptic('ok');
    b.insertAdjacentHTML('afterend', kept().replace('<span ', '<span role="status" tabindex="-1" ')); const done = b.nextElementSibling; b.remove(); done.focus({ preventScroll: true });
  });
}
