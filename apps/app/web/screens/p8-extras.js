// P8 · 연습 완료 화면 아래쪽의 작은 카드 둘 (작업 NOTI): ① 처음 연습을 마친 직후 알림 허용 묻기 ② 어느 정도 쓴 사람에게만 리뷰 요청.
// 한 번에 카드는 하나만. 알림 묻기가 먼저고, 리뷰는 그 카드가 없을 때만.
import { nButton, esc } from '../nd.js';
import { haptic } from '../motion.js';
import { shouldAsk, markAsked, enable } from '../notify.js';
import { canAsk, markShown, requestNative, reviewKind } from '../review.js';

const card = ({ title, body = '', buttons }) => `<section class="nfin-card" aria-label="${esc(title)}"><h2 class="n-t-card">${esc(title)}</h2>${body ? `<p class="n-t-body">${esc(body)}</p>` : ''}<div class="nfin-card__btns">${buttons}</div></section>`;

/** summary: result() 가 돌려준 회차({oks, kind, empty, example}). 쓸 게 없으면 undefined */
export function mountExtras(root, summary) {
  const box = root.querySelector('#nfin-extra');
  if (!box || !summary || summary.empty || summary.example) return undefined;
  const oks = summary.oks || [];
  if (!oks.length) return undefined;
  let alive = true; let timer = 0;

  (async () => {
    // ① 처음 성공한 순간: 알림 허용 묻기(거절하면 7일 동안 다시 묻지 않는다)
    if (oks.some(Boolean) && await shouldAsk()) {
      if (!alive) return;
      markAsked('shown');
      box.innerHTML = card({
        title: '연습한 시간쯤 알려 드릴까요?',
        buttons: `${nButton({ label: '알림 받기', kind: 'main', id: 'nfin-yes' })}${nButton({ label: '나중에', id: 'nfin-no' })}`,
      });
      box.querySelector('#nfin-yes').addEventListener('click', async () => {
        haptic('select');
        const r = await enable();
        markAsked(r.ok ? 'granted' : 'declined');
        box.innerHTML = card({ title: r.ok ? '알림을 켰어요. 설정에서 언제든 끌 수 있어요.' : '알림이 꺼져 있어요. 설정에서 켤 수 있어요.', buttons: '' });
      });
      box.querySelector('#nfin-no').addEventListener('click', () => { haptic('select'); markAsked('declined'); box.innerHTML = ''; });
      return;
    }
    // ② 리뷰: 조건을 다 채웠고 방금 잘 마쳤을 때만
    const finished = { count: oks.length, wrong: oks.filter((x) => !x).length };
    if (!canAsk(finished).ok) return;
    if (reviewKind() === 'native') {
      timer = window.setTimeout(() => { if (alive) requestNative(); }, 1400); // 결과를 잠깐 본 다음 구글 창이 뜬다
    } else {
      markShown();
      box.innerHTML = card({
        title: '립랩이 도움이 됐나요?',
        buttons: `${nButton({ label: '의견 남기기', kind: 'main', href: '#/help/contact?category=suggestion&from=/practice/complete' })}${nButton({ label: '닫기', id: 'nfin-close' })}`,
      });
      box.querySelector('#nfin-close').addEventListener('click', () => { haptic('select'); box.innerHTML = ''; });
    }
  })();
  return () => { alive = false; clearTimeout(timer); };
}
