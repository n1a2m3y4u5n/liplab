// P9-5 · 대화 연습 마침: 나눈 말이 한눈에(물결), 내가 한 말은 카드에 담기
import { nDone, nButton, nIcon, esc } from '../nd.js';
import { finishSession } from '../learn-store.js';
import { haptic } from '../motion.js';
import { store, newCardId } from './dc3-extra.js';
import { p9State, getActiveTurns, saveCurrentSituation, loadPlaceDialogue, hasDialogue } from './p9-data.js';
import { isExhibit } from '../exhibit.js';
import { findScene } from './p6-situation.js';
import { nkSaidWave } from './nd-talk-parts.js';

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
  const len = rows.map((r) => [r.other ? size(r.other.text) : 0, r.me ? size(r.me.text) : 0]);
  const most = Math.max(1, ...len.map(([a, b]) => a + b));
  const width = ([a, b]) => `width:${Math.round(((a + b) / most) * 100)}%`;
  const [a0, b0] = len[0] ?? [1, 1];
  return `<div class="nk-saids" role="img" aria-label="${esc(`${rows.length}번 주고받은 말의 소리 모양`)}">
    <div class="nk-saids__who n-t-sub-b" style="${width([a0, b0])}" aria-hidden="true">${a0 ? `<span style="flex:${a0} 1 0">${esc(rows[0].other.speakerName)}</span>` : ''}${b0 ? `<span style="flex:${b0} 1 0">나</span>` : ''}</div>
    ${rows.map((r, i) => `<div class="nk-saids__row" style="${width(len[i])}">${r.other ? nkSaidWave(r.other.text, false, len[i][0]) : ''}${r.me ? nkSaidWave(r.me.text, true, len[i][1]) : ''}</div>`).join('')}</div>`;
}
const kept = () => `<span class="nk-mine__in n-t-btn">${nIcon('check')}담았어요</span>`;
const has = (text) => store.cards.some((c) => c.text === text);

export function render(ctx) {
  const scene = sceneOf(ctx);
  if (scene && p9State.place !== scene.id) loadPlaceDialogue(scene, ''); // 주소로 바로 들어왔을 때
  if (!hasDialogue(scene) && !isExhibit()) { setTimeout(() => location.replace('#/practice/my-situation')); return '<div></div>'; } // 만든 대화가 없으면 만들기 화면으로
  const turns = getActiveTurns();
  const mine = [...new Set(turns.filter((t) => t.speaker === 'me').map((t) => t.text))];
  const again = scene ? `#/practice/situation?place=${encodeURIComponent(scene.id)}` : '#/practice/my-situation/play';
  return nDone({
    exit: '#/practice', title: '끝까지 이야기했어요!', cls: 'nk-done', art: art(turns),
    sideTitle: '내가 한 말',
    side: `<div>${mine.map((text, i) => `<div class="nk-mine"><p class="n-t-card">${esc(text)}</p>${has(text) ? kept() : nButton({ label: '카드에 담기', attrs: { 'data-keep': i } })}</div>`).join('')}</div>`,
    actions: [{ label: '한 번 더 하기', href: again }, { label: '나가기', href: '#/practice' }],
  });
}

export function mount(root, ctx) {
  if (!root.querySelector('.n-done')) return undefined; // 만든 대화가 없어 만들기 화면으로 보냈을 때
  // 이 화면은 어디서 왔는지 기억하지 않아서, X 는 적어 둔 주소로 바로 간다
  root.querySelector('.n-sq.is-quit')?.removeAttribute('data-nav-back');
  const scene = sceneOf(ctx);
  if (!scene && p9State.blanks?.say) {
    const b = p9State.blanks;
    const prompt = p9State.prompt; p9State.prompt = p9State.genMeta?.title || `${b.where}에서 ${b.say}`;
    const list = saveCurrentSituation(); p9State.prompt = prompt;
    // 다시 열면 빈칸이 그대로 채워지게 적은 말도 같이 둔다 (기기 안에만)
    list[0] = { ...list[0], blanks: { ...b }, turns: p9State.turns };
    try { localStorage.setItem('liplab.p9.saved.v1', JSON.stringify(list)); } catch { /* 저장 못 해도 계속 */ }
  }
  finishSession('talk');
  const mine = [...new Set(getActiveTurns().filter((t) => t.speaker === 'me').map((t) => t.text))];
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-keep]'); if (!b) return;
    const text = mine[Number(b.dataset.keep)];
    if (!has(text)) store.cards.unshift({ id: newCardId(), cat: '내 상황', text });
    haptic('ok');
    b.insertAdjacentHTML('afterend', kept().replace('<span ', '<span role="status" tabindex="-1" ')); const done = b.nextElementSibling; b.remove(); done.focus({ preventScroll: true });
  });
}
