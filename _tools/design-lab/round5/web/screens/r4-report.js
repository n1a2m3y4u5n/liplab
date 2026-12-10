// R4 · 병원 제출 보고서 — 최근 4주 연습·헷갈린 짝·조건별 기록을 한 장으로 (인쇄·저장·기기 공유 시트)
import { appHeader, banner, button, notice, toggleRow, openSheet, icon, toast, esc } from '../components.js';
import { USER, PHONEMES, NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { TOP_CONFUSED } from './dc3-extra.js';
import { applyLearning, conditionGroups, learnSummary } from '../learn-store.js';
import authClient from '../auth-client.js';

const BASE_COND = [
  { group: '속도', rows: [{ name: '느린 속도', ok: 11, of: 12 }, { name: '보통 속도', ok: 9, of: 12 }] },
  { group: '소음', rows: [{ name: '조용한 곳', ok: 10, of: 12 }, { name: '소음 단계', ok: 6, of: 12 }] },
  { group: '목소리(기계 생성)', rows: [{ name: '자주 들은 목소리', ok: 10, of: 12 }, { name: '처음 듣는 목소리', ok: 8, of: 12 }] },
];
const who = () => { const u = authClient.getCachedSession().user; const n = (u?.displayName || '').trim(); return n && n !== '나' ? n : USER.name; };
const fmtRow = (g) => `${g.group}: ${g.rows.map((r) => `${r.name} ${r.ok}/${r.of}`).join(' · ')}`;

function sheet(o) {
  const practicing = PHONEMES.filter((p) => p.state === 'practicing').map((p) => p.label).join(' ');
  return `<article class="dc3-paper" id="r4-paper" aria-label="병원 제출 보고서 미리보기">
    <header class="dc3-paper__head">
      <div><p class="dc3-paper__app">립랩 연습 기록${learnSummary().sessions ? '' : ' (예시)'}</p><h2 class="dc3-paper__t">최근 4주 연습 보고서</h2></div>
      ${o.name ? `<p class="dc3-paper__who">${esc(who())}님</p>` : ''}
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
      <ul>${conditionGroups(BASE_COND).groups.map((g) => `<li>${esc(g.group)}: ${g.rows.map((r) => `${esc(r.name)} <span class="num">${r.ok}/${r.of}</span>`).join(' · ')}</li>`).join('')}</ul>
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
    ${learnSummary().sessions ? '' : '<p class="demo-note">시안 예시 값이에요. 연습 기록이 쌓이면 내 값으로 바뀌어요.</p>'}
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
  const reportFile = () => {
    const paper = root.querySelector('#r4-paper');
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>립랩 연습 보고서</title>
<style>body{font-family:'Pretendard Variable',system-ui,sans-serif;margin:24px auto;max-width:720px;padding:0 16px;color:#111;line-height:1.6}h2{margin:0 0 4px}h3{margin:20px 0 6px;border-bottom:1px solid #ccc;padding-bottom:4px}dl{display:flex;gap:24px;margin:8px 0}dt{font-size:14px;color:#555}dd{margin:0;font-size:20px}ul{padding-left:20px}footer{margin-top:24px;font-size:14px;color:#555}</style></head><body>${paper ? paper.innerHTML : ''}</body></html>`;
    return new File([html], `liplab-report-${new Date().toISOString().slice(0, 10)}.html`, { type: 'text/html' });
  };
  const reportText = () => {
    const c = conditionGroups(BASE_COND).groups.map(fmtRow).join('\n');
    return `립랩 최근 4주 연습 보고서\n${who()}님\n연습한 날 ${USER.weekDays}일 · 연습 시간 ${USER.weekMinutes}분 · 익숙해진 소리 ${USER.familiar}/20\n헷갈린 짝: ${TOP_CONFUSED.map((x) => `${x.pair} ${x.acc}%`).join(', ')}\n${c}\n참고 자료예요. 청력검사가 아니며 립랩은 진단·치료하지 않아요.`;
  };
  const download = () => {
    const f = reportFile();
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
  const copyText = async () => {
    try { await navigator.clipboard.writeText(reportText()); return true; } catch { return false; }
  };
  root.querySelector('#r4-pdf').addEventListener('click', () => { haptic('ok'); download(); toast('보고서 파일을 내려받았어요', { icon: 'check-circle' }); });
  root.querySelector('#r4-share').addEventListener('click', () => {
    haptic('select');
    openSheet({
      title: '보고서 공유하기',
      body: `<div class="dc3-share-sheet">
        <p class="t-meta">최근 4주 연습 보고서 (문서 파일 1개)</p>
        <div class="list is-card">
          <button type="button" class="row dc3-share-opt" data-share-opt="file"><span class="row__left">${icon('file', { size: 'sm' })}<span class="row__title">파일로 보내기</span></span></button>
          <button type="button" class="row dc3-share-opt" data-share-opt="text"><span class="row__left">${icon('share', { size: 'sm' })}<span class="row__title">글로 복사해서 보내기</span></span></button>
          <button type="button" class="row dc3-share-opt" data-share-opt="save"><span class="row__left">${icon('download', { size: 'sm' })}<span class="row__title">내 기기에 저장</span></span></button>
        </div>
      </div>`,
      actions: [{ label: '닫기', variant: 'secondary' }],
    });
    document.querySelectorAll('[data-share-opt]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const k = btn.dataset.shareOpt;
        if (k === 'save') { download(); toast('보고서 파일을 내려받았어요', { icon: 'check-circle' }); return; }
        if (k === 'file') {
          const f = reportFile();
          if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: '립랩 연습 보고서' }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
          download();
          toast('이 기기는 바로 보내기를 지원하지 않아 파일로 저장했어요', { icon: 'info' });
          return;
        }
        if (navigator.share) { try { await navigator.share({ title: '립랩 연습 보고서', text: reportText() }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
        toast((await copyText()) ? '보고서 글을 복사했어요. 붙여 넣어서 보내세요' : '복사하지 못했어요. 파일로 저장해 보세요', { icon: 'info' });
      });
    });
  });
}
