// R4 · 병원 제출 보고서 — 최근 4주 연습·헷갈린 짝·조건별 기록을 한 장으로 (인쇄·저장·기기 공유 시트)
import { appHeader, banner, button, notice, toggleRow, openSheet, icon, toast, esc } from '../components.js';
import { USER, PHONEMES, NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { TOP_CONFUSED } from './dc3-extra.js';
import { applyLearning } from '../learn-store.js';

function sheet(o) {
  const practicing = PHONEMES.filter((p) => p.state === 'practicing').map((p) => p.label).join(' ');
  return `<article class="dc3-paper" id="r4-paper" aria-label="병원 제출 보고서 미리보기">
    <header class="dc3-paper__head">
      <div><p class="dc3-paper__app">립랩 연습 기록 (시안 예시)</p><h2 class="dc3-paper__t">최근 4주 연습 보고서</h2></div>
      ${o.name ? `<p class="dc3-paper__who">${esc(USER.name)}님</p>` : ''}
    </header>
    <section class="dc3-paper__sec" aria-label="연습 요약">
      <h3>이번 주 연습 요약</h3>
      <dl class="dc3-paper__kpi">
        <div><dt>연습한 날</dt><dd><strong class="num">${USER.weekDays}</strong>일</dd></div>
        <div><dt>연습 시간</dt><dd><strong class="num">${USER.weekMinutes}</strong>분</dd></div>
        <div><dt>익숙해진 소리</dt><dd><strong class="num">${USER.familiar}</strong>/20</dd></div>
      </dl>
    </section>
    ${o.weak ? `<section class="dc3-paper__sec" aria-label="헷갈린 짝">
      <h3>헷갈린 짝 상위 3</h3>
      <ul>${TOP_CONFUSED.map((c) => `<li><strong>${esc(c.pair)}</strong> · 정답 <span class="num">${c.acc}%</span></li>`).join('')}</ul>
      <p>연습 중인 소리: ${esc(practicing)}</p>
    </section>` : ''}
    ${o.cond ? `<section class="dc3-paper__sec" aria-label="조건별 기록">
      <h3>조건별 기록</h3>
      <ul>
        <li>속도: 느린 속도 <span class="num">11/12</span> · 보통 속도 <span class="num">9/12</span></li>
        <li>소음: 조용한 곳 <span class="num">10/12</span> · 소음 단계 <span class="num">6/12</span></li>
        <li>목소리(기계 생성): 자주 들은 목소리 <span class="num">10/12</span> · 처음 듣는 목소리 <span class="num">8/12</span></li>
      </ul>
    </section>` : ''}
    <footer class="dc3-paper__foot">참고 자료예요. 청력검사가 아니며 립랩은 진단·치료하지 않아요.</footer>
  </article>`;
}

export function render() {
  applyLearning();
  return `<div class="page">
    ${appHeader({ title: '병원에 보여 줄 보고서', back: '#/records', settings: false })}
    <div class="dc3-r4">
      <aside class="dc3-r4__opts" data-stagger>
        <h2 class="t-section">넣을 내용</h2>
        <div class="list is-card">
          ${toggleRow({ label: '헷갈린 짝', checked: true, name: 'weak' })}
          ${toggleRow({ label: '조건별 기록', checked: true, name: 'cond' })}
          ${toggleRow({ label: '이름 넣기', checked: true, name: 'name' })}
        </div>
        <div class="dc3-r4__acts">
          ${button({ label: '인쇄하기', variant: 'primary', icon: 'printer', block: true, id: 'r4-print' })}
          ${button({ label: '문서 파일로 저장', variant: 'secondary', icon: 'download', block: true, id: 'r4-pdf' })}
          ${button({ label: '기기로 공유하기', variant: 'secondary', icon: 'share', block: true, id: 'r4-share' })}
        </div>
        <p class="t-meta">${icon('lock', { size: 'xs' })} 이 기기에서만 만들어져요. 서버로 보내지 않아요.</p>
      </aside>
      <div class="dc3-r4__sheet" data-stagger id="r4-host">${sheet({ weak: true, cond: true, name: true })}</div>
    </div>
    <p class="demo-note">시안 예시 값이에요. 연습 기록이 쌓이면 내 값으로 바뀌어요.</p>
  </div>`;
}

export function mount(root) {
  staggerIn(root);
  const host = root.querySelector('#r4-host');
  const opt = { weak: true, cond: true, name: true };
  root.querySelectorAll('.switch input').forEach((i) => i.addEventListener('change', () => {
    opt[i.name] = i.checked;
    host.innerHTML = sheet(opt);
    haptic('select');
  }));
  root.querySelector('#r4-print').addEventListener('click', () => { toast('인쇄 창을 열어요', { icon: 'printer' }); setTimeout(() => window.print(), 300); });
  root.querySelector('#r4-pdf').addEventListener('click', () => { haptic('ok'); toast('문서 파일로 저장했어요', { icon: 'check-circle' }); });
  root.querySelector('#r4-share').addEventListener('click', () => {
    haptic('select');
    openSheet({
      title: '보고서 공유하기',
      body: `<div class="dc3-share-sheet">
        <p class="t-meta">최근 4주 연습 보고서 (PDF 1장)</p>
        <div class="list is-card">
          <button type="button" class="row dc3-share-opt" data-share-opt="파일 보내기"><span class="row__left">${icon('file', { size: 'sm' })}<span class="row__title">파일로 보내기</span></span>${icon('caret-right', { size: 'sm' })}</button>
          <button type="button" class="row dc3-share-opt" data-share-opt="가족·치료사에게 보내기"><span class="row__left">${icon('share', { size: 'sm' })}<span class="row__title">가족·선생님에게 보내기</span></span>${icon('caret-right', { size: 'sm' })}</button>
          <button type="button" class="row dc3-share-opt" data-share-opt="기기에 저장"><span class="row__left">${icon('download', { size: 'sm' })}<span class="row__title">내 기기에 저장하기</span></span>${icon('caret-right', { size: 'sm' })}</button>
        </div>
      </div>`,
      actions: [{ label: '닫기', variant: 'secondary' }],
    });
    document.querySelectorAll('[data-share-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toast(`${btn.dataset.shareOpt} 시트를 열었어요`, { icon: 'share' });
      });
    });
  });
}
