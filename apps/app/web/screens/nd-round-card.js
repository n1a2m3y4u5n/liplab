// 판 끝 분석 카드(RESULT4 12-17) — p8 판 끝 분석이 없던 연습·놀이 끝 화면에 넣는 공통 카드.
// 모양은 RESULT3 '어떤 소리가 어려웠나'(nd-result2.css 의 .nr-cls)와 같다: 제목 → 줄(이름·막대·맞힘/전체) → (대화는 막힌 줄 목록) → 한 줄 풀이.
// p8-complete.js 는 다른 작업(FIXB)도 만질 수 있어 이 카드는 따로 둔다. 계산은 ../round-report.js.
// 놓는 곳: PC 가로는 왼쪽 판(art 아래, where='stage'), 휴대폰·태블릿은 오른쪽(아래) 판 맨 위(where='side'). 같은 카드를 두 곳에 두고 화면 폭으로 하나만 보인다.
import { esc, nIcon } from '../nd.js';
import { haptic } from '../motion.js';
import { stop as stopTts, preload } from '../tts-play.js';
import { playSteps, sayStep } from './p7-review.js';

/** 분석 카드 한 장. rep: round-report 의 결과(null 이면 '') */
export function roundCard(rep, where = 'side') {
  if (!rep || !rep.rows?.length) return '';
  const rows = rep.rows.map((r, i) => {
    const n = r.val ? `<b>${esc(r.val)}</b>` : `<b>${r.ok}</b> / ${r.n}`;
    const say = r.val ? `${r.name} ${r.val}` : `${r.name} ${r.n}${rep.unit || '개'} 중 ${r.ok}${rep.unit || '개'}`;
    return `<li class="nr-cls__row${r.weak ? ' is-weak' : ''}" style="--i:${i}"><span class="nr-cls__name n-t-body-b">${esc(r.name)}${r.jamo ? ` <span class="nr-cls__jamo">${esc(r.jamo)}</span>` : ''}</span><span class="nr-cls__bar" role="img" aria-label="${esc(`${say}${r.weak ? ', 어려웠던 쪽' : ''}`)}"><i style="--p:${(r.p ?? r.ok / r.n).toFixed(3)}"></i></span><span class="nr-cls__n n-t-body-b n-num">${n}</span></li>`;
  }).join('');
  const lines = rep.lines?.length ? `<ul class="rr-lines" aria-label="도움을 쓴 말과 막힌 말">${rep.lines.slice(0, 4).map((l) => `<li class="rr-line"><span class="rr-line__t n-t-body-b">${l.i + 1}. ${esc(l.text)}</span><span class="rr-chip n-t-sub-b${l.me ? ' is-me' : ''}">${esc(l.chip)}</span></li>`).join('')}</ul>` : '';
  return `<section class="nr-cls rr-card nr-cls--${where}" aria-label="${esc(rep.title)}"><h2 class="n-t-card">${esc(rep.title)}</h2><ul class="nr-cls__rows">${rows}</ul>${lines}${rep.tip ? `<p class="nr-cls__tip n-t-body-b">${esc(rep.tip)}</p>` : ''}</section>`;
}
/** 카드 두 장(PC 왼쪽 판용·휴대폰 위쪽용) */
export const roundCards = (rep) => ({ stage: roundCard(rep, 'stage'), side: roundCard(rep, 'side') });

/** 다시 듣기 단추(목록 줄 끝). words: 차례로 들려줄 말(정답 → 고른 것) */
export const rrPlay = (label, words) => `<button type="button" class="n-playbtn rr-play" aria-label="${esc(label)}" data-rr-say="${esc(JSON.stringify(words))}">${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}</button>`;

/** 다시 듣기 단추를 살린다. 치우는 함수를 돌려준다 */
export function bindRoundCard(root) {
  if (!root) return () => {};
  const all = [...root.querySelectorAll('[data-rr-say]')].flatMap((b) => { try { return JSON.parse(b.dataset.rrSay); } catch { return []; } });
  if (all.length) preload([...new Set(all)]);
  let halt = null; let now = null;
  const stop = () => { halt?.(); halt = null; now = null; };
  const onClick = (e) => {
    const btn = e.target.closest?.('[data-rr-say]'); if (!btn) return;
    const same = now === btn; stop(); haptic('select'); if (same) return;
    let words = []; try { words = JSON.parse(btn.dataset.rrSay); } catch { return; }
    now = btn; const label = btn.getAttribute('aria-label');
    btn.classList.add('is-playing'); btn.setAttribute('aria-label', '멈추기');
    halt = playSteps(words.map(sayStep), { onEnd: () => { btn.classList.remove('is-playing'); btn.setAttribute('aria-label', label); if (now === btn) now = null; } });
  };
  root.addEventListener('click', onClick);
  return () => { stop(); stopTts(); root.removeEventListener('click', onClick); };
}

/** 끝 화면 html 에 카드 넣기: art 뒤(왼쪽 판)와 오른쪽 판 맨 앞. nDone 이 만든 글을 그대로 받아 고친다 */
export function withRoundCard(html, rep) {
  if (!rep || !rep.rows?.length) return html;
  const c = roundCards(rep);
  const i = html.indexOf('<section class="n-choose">'); const j = i > 0 ? html.lastIndexOf('</div></section>', i) : -1; // 왼쪽 판(.n-done__sum) 끝
  const out = j > 0 ? `${html.slice(0, j)}${c.stage}${html.slice(j)}` : html;
  return out.replace('class="n-focus n-done', 'class="n-focus n-done has-rr').replace('<div class="n-done__side">', `<div class="n-done__side">${c.side}`);
}
