// 사용 기록 동의 (작업 LOG): 처음 한 번 묻는 창, 문의하기에서 그만 보내는 길이 같이 쓰는 글과 동작.
// 고르기 전에는 usage-log.js 가 아무것도 모으지 않는다. 세 선택은 같은 무게로 보여 준다(보내기가 눈에 띄게 하지 않음).
import { nButton } from './nd.js';
import { toast } from './components.js';
import { usage, clearServerUsage } from './usage-log.js';
import { isExhibit } from './exhibit.js';
import { privacyUrl } from './legal-links.js';

export const USAGE_OPTIONS = [
  { value: 'full', label: '모두 보내기' },
  { value: 'errors', label: '오류만 보내기' },
  { value: 'off', label: '보내지 않기' },
];

// 글: docs/app/consent-flow.md 2-4 (LEGAL 수정안 그대로)
export const USAGE_POINTS = [
  '쓰는 곳: 립랩을 고치는 데만 써요. 광고에 쓰지 않아요.',
  '모으는 것: 본 화면과 머문 시간, 연습을 그만둔 곳, 문제마다 맞았는지·푼 시간·다시 들은 횟수, 오류, 기기 종류',
  '담지 않는 것: 목소리, 얼굴, 내가 쓴 글, 이름, 이메일, 청력 정보',
  '보관: 13개월 뒤 원본을 지우고 숫자 집계만 남겨요.',
  '보내지 않아도 립랩은 모두 쓸 수 있어요. 그만 보내려면 문의하기에서 언제든 끌 수 있어요.',
];

/** 동의 글 다섯 줄: '머리말:'은 굵게, 항목 사이 작은 간격(경계가 보이게) */
const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function pointsList() {
  return `<ul class="n-win__points">${USAGE_POINTS.map((p) => { const i = p.indexOf(': '); return i > 0 && i < 12 ? `<li><b>${escH(p.slice(0, i))}</b> ${escH(p.slice(i + 2))}</li>` : `<li>${escH(p)}</li>`; }).join('')}</ul>`;
}

/** 고른 값을 적용한다. off 면 서버에 있는 내 기록도 지운다 */
export async function applyUsageLevel(next, { quiet = false } = {}) {
  usage.setLevel(next);
  if (next === 'off') {
    const n = await clearServerUsage();
    if (!quiet) toast(n >= 0 ? '사용 기록을 보내지 않고, 서버에 있던 기록도 지웠어요' : '사용 기록을 보내지 않아요. 서버에 있는 기록은 인터넷이 되면 다시 지울게요', { icon: 'check-circle' });
  } else if (!quiet) toast(next === 'full' ? '사용 기록을 보내요' : '오류만 보내요', { icon: 'check-circle' });
}

const ASKED_KEY = 'liplab.usage.asked';
let shownThisLaunch = false;

/** 결과 아래 카드(FIXA, QAPROD: 창이 결과를 덮었다). 판 끝 화면의 단추 묶음 아래에 붙이고, 고르면 카드를 걷는다 */
function askCard(host) {
  const card = document.createElement('section');
  card.className = 'n-card nuc-card';
  card.setAttribute('aria-labelledby', 'nuc-h');
  card.innerHTML = `<h2 class="n-t-card" id="nuc-h">사용 기록을 보내도 될까요?</h2>${pointsList()}<p class="n-win__text"><a class="n-win__link" href="${privacyUrl()}#usage" target="_blank" rel="noopener">개인정보 처리방침 제8조 보기</a></p><div class="n-btns nuc-btns">${['off', 'errors', 'full'].map((v) => nButton({ label: USAGE_OPTIONS.find((o) => o.value === v).label, attrs: { 'data-usage': v } })).join('')}</div>`;
  card.addEventListener('click', (e) => {
    const b = e.target.closest('[data-usage]'); if (!b) return;
    const v = b.dataset.usage;
    applyUsageLevel(v, { quiet: v !== 'off' });
    if (v !== 'off') toast(v === 'full' ? '사용 기록을 보내요' : '오류만 보내요', { icon: 'check-circle' });
    card.remove();
  });
  host.appendChild(card);
  return card;
}

/** 묻는 곳: 첫 연습을 끝낸 완료 화면(앱을 켜자마자 막지 않게, 2026-12-15 사장님 결정).
 *  FIXA: 결과 위를 덮는 창 대신 결과·단추 아래 카드로 묻는다. 카드 자리를 못 찾으면 이번엔 묻지 않고 다음 완료 화면에서.
 *  아직 안 골랐으면 한 번 묻고, 닫기만 하면 3일 뒤 다음 완료 화면에서 다시 물어요. 고르기 전에는 아무것도 모으지 않는다(usage-log.js) */
export const ASK_PATHS = ['/practice/complete', '/practice/my-situation/done']; // 연습 완료 · 상황 대화 마침
export function maybeAskUsageConsent(path) {
  if (shownThisLaunch || !ASK_PATHS.includes(path) || usage.level() !== 'pending' || isExhibit()) return;
  try { if (Date.now() - Number(localStorage.getItem(ASKED_KEY) || 0) < 3 * 86400_000) return; } catch { /* 저장소 없음: 물어본다 */ }
  shownThisLaunch = true;
  setTimeout(() => {
    if (usage.level() !== 'pending' || !ASK_PATHS.some((p) => location.hash.startsWith(`#${p}`))) { shownThisLaunch = false; return; }
    const host = document.querySelector('#view .n-choose') || document.querySelector('#view .n-done__acts')?.parentElement;
    if (!host || host.querySelector('.nuc-card')) { shownThisLaunch = false; return; }
    try { localStorage.setItem(ASKED_KEY, String(Date.now())); } catch { /* 계속 */ }
    askCard(host);
  }, 600);
}
