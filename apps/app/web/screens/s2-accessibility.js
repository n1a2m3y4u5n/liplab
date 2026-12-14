// S2 · 보기·접근성 (피그마 '설정' 확정 화면): 왼쪽 보기, 오른쪽 소리와 진동
import { prefs, setPref } from './dc1-extra.js';
import { getSavedSpeed, setSavedSpeed } from '../components.js';
import { haptic } from '../motion.js';
import { nsHead, nsSizes, nsSwitchRow, nsCells, bindPrefs } from './nd-settings.js';

export const nd = true;

const SPEEDS = [{ value: '0.5', label: '0.5배' }, { value: '0.75', label: '0.75배' }, { value: '1', label: '보통' }, { value: '1.25', label: '1.25배' }];
const sideWord = (v) => (v < 0 ? `왼쪽으로 ${-v}칸` : v > 0 ? `오른쪽으로 ${v}칸` : '가운데');

export function render() {
  const p = prefs(); const bal = Number(p.balance) || 0;
  const row = (k, label) => nsSwitchRow({ label, on: !!p[k], attrs: { 'data-ns-pref': k } });
  return `<div class="n-page ns-page">
    ${nsHead({ title: '보기·접근성' })}
    <div class="ns-two">
      <section class="ns-group" aria-labelledby="s2-view"><h2 class="n-t-card" id="s2-view">보기</h2>${nsSizes()}<div class="ns-rows">${row('bigbtn', '단추 크게')}${row('calm', '움직임 줄이기')}</div></section>
      <div class="ns-col">
        <section class="ns-group is-tight" aria-labelledby="s2-sound"><h2 class="n-t-card" id="s2-sound">소리와 진동</h2><div class="ns-rows">${row('vib', '진동')}${row('autoplay', '문제가 나오면 바로 들려주기')}${row('silent', '소리 없이 화면으로만')}</div></section>
        <section class="ns-group"><h3 class="n-t-body-b">소리 빠르기</h3>${nsCells({ options: SPEEDS, value: String(getSavedSpeed(p.slow ? '0.75' : '1')), label: '소리 빠르기', id: 's2-speed', n: 4 })}</section>
        <section class="ns-balance"><h3 class="n-t-body-b" id="s2-bal-name">왼쪽·오른쪽 소리</h3><input class="ns-range" type="range" id="s2-bal" min="-3" max="3" step="1" value="${bal}" aria-labelledby="s2-bal-name" aria-valuetext="${sideWord(bal)}"/><p class="ns-balance__names" id="s2-bal-words" aria-hidden="true">${['왼쪽', '가운데', '오른쪽'].map((w, i) => `<span${i === Math.sign(bal) + 1 ? ' class="is-now"' : ''}>${w}</span>`).join('')}</p></section>
      </div>
    </div>
  </div>`;
}

export function mount(root) {
  const off = bindPrefs(root);
  root.querySelector('#s2-speed').addEventListener('n-pick', (e) => {
    const v = e.detail.value;
    setPref('slow', v === '0.75'); setSavedSpeed(v); haptic('select');
  });
  const range = root.querySelector('#s2-bal');
  range.addEventListener('input', () => {
    const v = Number(range.value);
    range.setAttribute('aria-valuetext', sideWord(v));
    root.querySelectorAll('#s2-bal-words > span').forEach((s, i) => s.classList.toggle('is-now', i === Math.sign(v) + 1));
  });
  range.addEventListener('change', () => { setPref('balance', Number(range.value)); haptic('select'); });
  return off;
}
