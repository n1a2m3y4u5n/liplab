// S2 · 보기·접근성 설정 — 글자 크기, 큰 버튼, 무음 시각 전용, 4단 기본 속도, 자동 재생, 좌우 균형, 움직임 줄이기, 진동
import { appHeader, segmented, toggleRow, speedButtons, getSavedSpeed, setSavedSpeed, toast } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, prefs, setPref, applyPrefs, PREF_LABEL } from './dc1-extra.js';

const SIZES = [['100', '기본'], ['125', '크게'], ['150', '더 크게'], ['200', '가장 크게']];
const SCALE = { 100: 1, 125: 1.25, 150: 1.5, 200: 2 };
const BAL = (v) => (v === 0 ? '가운데' : v < 0 ? `왼쪽 ${-v}` : `오른쪽 ${v}`);

export function render() {
  useCss();
  const p = prefs();
  const speedVal = getSavedSpeed(p.slow ? '0.75' : '1');
  const sw = (k) => toggleRow({ label: PREF_LABEL[k], checked: !!p[k], name: k });
  return `<div class="page dc1-page">
    ${appHeader({ title: '보기·접근성', back: '#/settings', settings: false })}
    <div class="dc1-split dc1-split--66">
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="글자 크기">
          <h2>글자 크기</h2>
          ${segmented({ label: '글자 크기', value: p.size, id: 's2-size', block: true, options: SIZES.map(([value, label]) => ({ value, label })) })}
          <div class="dc1-size-preview" id="s2-prev" style="font-size:calc(20px * ${SCALE[p.size]})">천천히 말씀해 주세요</div>
        </section>
        <section class="dc1-panel" aria-label="좌우 소리 균형">
          <h2>좌우 소리 균형</h2>
          <div class="dc1-range">
            <p class="dc1-range__now" id="s2-bal-now" aria-live="polite">${BAL(p.balance)}</p>
            <input type="range" id="s2-bal" min="-3" max="3" step="1" value="${p.balance}" aria-label="좌우 소리 균형">
            <div class="dc1-range__ends"><span>왼쪽</span><span>오른쪽</span></div>
          </div>
        </section>
      </div>
      <div class="dc1-col" data-stagger>
        <section class="dc1-panel" aria-label="보기">
          <h2>보기와 누르기</h2>
          <div class="dc1-switches">${sw('bigbtn')}${sw('calm')}${sw('vib')}</div>
        </section>
        <section class="dc1-panel" aria-label="소리와 속도">
          <h2>소리와 속도</h2>
          <div style="margin-bottom:10px">${speedButtons({ value: speedVal, id: 's2-speed', label: '기본 속도', block: true })}</div>
          <div class="dc1-switches">${sw('autoplay')}${sw('silent')}</div>
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  applyPrefs();
  const prev = root.querySelector('#s2-prev');
  root.querySelector('#s2-size').addEventListener('seg:change', (e) => {
    setPref('size', e.detail.value);
    prev.style.fontSize = `calc(20px * ${SCALE[e.detail.value]})`;
    haptic('select');
  });
  root.querySelector('#s2-speed')?.addEventListener('speed:change', (e) => {
    setSavedSpeed(e.detail.value);
    setPref('slow', e.detail.value === '0.75');
    haptic('select');
  });
  root.querySelectorAll('.switch input').forEach((inp) => inp.addEventListener('change', () => {
    setPref(inp.name, inp.checked);
    haptic('select');
    toast(`${PREF_LABEL[inp.name]} ${inp.checked ? '켜짐' : '꺼짐'}`, { icon: inp.checked ? 'check-circle' : 'info' });
  }));
  const bal = root.querySelector('#s2-bal');
  bal.addEventListener('input', () => { const v = Number(bal.value); setPref('balance', v); root.querySelector('#s2-bal-now').textContent = BAL(v); });
  staggerIn(root);
}
