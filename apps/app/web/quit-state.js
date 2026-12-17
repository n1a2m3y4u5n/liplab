// '그만할까요?' 를 물을지 가리는 한 곳(BACKBTN): 왼쪽 위 X 와 기기 뒤로가 같은 규칙을 쓴다.
//   한 문제라도 했으면(답을 눌렀거나·기록이 남았거나·진행 막대가 2 이상이거나·녹음 중이면) 묻고, 시작 전·끝 화면·단계 고르기는 바로 나간다.
// 이 파일은 아무것도 가져오지 않는다(nd.js·learn-store.js 가 불러도 고리가 안 생긴다).
const pathOf = (hash) => (hash || '').replace(/^#/, '').split('?')[0] || '/today';
let at = '';
let hit = false;

/** 한 문제를 했다고 알린다(화면이 바뀌면 저절로 지워진다) */
export function noteProgress() { at = typeof location !== 'undefined' ? pathOf(location.hash) : ''; hit = true; }

const inBrowser = typeof window !== 'undefined' && typeof document !== 'undefined'; // 노드 시험에서도 불러올 수 있게
/** 새 화면을 그리기 시작할 때(app.js renderRoute) 지운다. 기기 뒤로를 '그만할까요?'로 막아 되돌릴 때는 다시 그리지 않으니 남는다 */
export function resetProgress() { hit = false; }
// 답 칸·고르는 칸을 누르면 한 것으로 본다(놀이·연습 화면이 각자 부르지 않아도 되게). 캡처 단계라 화면 코드보다 먼저 받는다
if (inBrowser) {
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('#view .n-answer, #view .np2-hit, #view .np2-bldg, #view [data-choice], #view [data-q]')) noteProgress();
  }, true);
}

/** 지금 화면에서 나가면 한 일이 사라지는가 */
export function hasProgress(path) {
  if (!inBrowser) return false;
  const view = document.querySelector('#view');
  if (!view) return false;
  if (view.querySelector('.n-done')) return false; // 끝 화면
  if (view.querySelector('.is-recording')) return true;
  const bar = view.querySelector('.n-progress[aria-valuenow]');
  if (bar && Number(bar.getAttribute('aria-valuenow')) >= 2) return true;
  return hit && at === (path || pathOf(location.hash));
}
