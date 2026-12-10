// O3 · 오디오그램 입력(선택) — 건강정보 별도 동의 후 주파수별 숫자 옮겨 적기
import { button, segmented, toggleRow, notice, icon, toast } from '../components.js';
import { AUDIOGRAM_HZ, NOTICE } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, get, set } from './dc1-extra.js';
import { serverAllowed, setServerConsent, pullHearing, pushSoon, pushHearing } from '../hearing-sync.js';

const MIN = 0, MAX = 120, STEP = 5, START = 30;
const W = 320, H = 232, PL = 46, PR = 14, PT = 16, PB = 40;
const px = (i) => PL + 18 + (i * (W - PL - PR - 36)) / (AUDIOGRAM_HZ.length - 1);
const py = (db) => PT + ((db - MIN) / (MAX - MIN)) * (H - PT - PB);
const hzLabel = (h) => (h >= 1000 ? `${h / 1000}천` : `${h}`);

function chart(vals) {
  const grid = [0, 20, 40, 60, 80, 100, 120].map((d) => `<line class="grid" x1="${PL}" x2="${W - PR}" y1="${py(d)}" y2="${py(d)}"/><text x="${PL - 8}" y="${py(d) + 5}" text-anchor="end">${d}</text>`).join('');
  const xs = AUDIOGRAM_HZ.map((h, i) => `<line class="grid" x1="${px(i)}" x2="${px(i)}" y1="${PT}" y2="${H - PB}"/><text x="${px(i)}" y="${H - 14}" text-anchor="middle">${hzLabel(h)}</text>`).join('');
  const line = (ear, cls) => {
    const pts = AUDIOGRAM_HZ.map((h, i) => (vals[ear][h] == null ? null : [px(i), py(vals[ear][h])])).filter(Boolean);
    return pts.length > 1 ? `<polyline class="${cls}" points="${pts.map((p) => p.join(',')).join(' ')}"/>` : '';
  };
  const dots = (ear) => AUDIOGRAM_HZ.map((h, i) => {
    const v = vals[ear][h];
    if (v == null) return '';
    const x = px(i), y = py(v);
    return ear === 'right'
      ? `<circle class="pt-r" cx="${x}" cy="${y}" r="7"/>`
      : `<path class="pt-l" d="M${x - 6} ${y - 6}L${x + 6} ${y + 6}M${x + 6} ${y - 6}L${x - 6} ${y + 6}"/>`;
  }).join('');
  const any = AUDIOGRAM_HZ.some((h) => vals.right[h] != null || vals.left[h] != null);
  return `<div class="dc1-chart" role="img" aria-label="소리 높이별 숫자를 점으로 찍은 그림. 아래로 갈수록 큰 숫자예요.">
    <svg viewBox="0 0 ${W} ${H}">${grid}${xs}<line class="axis" x1="${PL}" x2="${PL}" y1="${PT}" y2="${H - PB}"/>
    ${line('right', 'ln-r')}${line('left', 'ln-l')}${dots('right')}${dots('left')}
    ${any ? '' : `<text class="dc1-chart__empty" x="${(PL + W - PR) / 2}" y="${H / 2 - 8}">숫자를 넣으면 점이 찍혀요</text>`}
    </svg></div>`;
}

function rows(vals, ear, on) {
  return AUDIOGRAM_HZ.map((h) => {
    const v = vals[ear][h];
    return `<div class="dc1-hz${on ? '' : ' is-off'}" data-hz="${h}">
      <span class="dc1-hz__name num">${h.toLocaleString('ko-KR')} 헤르츠</span>
      <span class="dc1-hz__val num${v == null ? ' is-empty' : ''}">${v == null ? '비어 있음' : `${v} 데시벨`}</span>
      <span class="dc1-hz__step">
        <button type="button" class="btn btn-icon" data-d="-1" aria-label="${h} 헤르츠 숫자 낮추기" ${on ? '' : 'disabled'}>${icon('caret-left')}</button>
        <button type="button" class="btn btn-icon" data-d="1" aria-label="${h} 헤르츠 숫자 높이기" ${on ? '' : 'disabled'}>${icon('caret-right')}</button>
      </span></div>`;
  }).join('');
}

export function render() {
  useCss();
  return `<div class="page dc1-page">
    <div class="dc1-split dc1-split--57">
      <section class="dc1-col" data-stagger>
        <div class="dc1-panel">
          <h1 class="dc1-title">청력 검사표 숫자 옮겨 적기</h1>
          <p class="dc1-plain">병원에서 받은 검사표가 있으면 숫자를 그대로 적어 주세요. 없어도 괜찮아요. 건너뛰어도 연습은 똑같이 시작해요.</p>
          ${toggleRow({ label: serverAllowed() ? '청력 정보를 립랩 서버에 저장해도 좋아요' : '건강정보를 이 기기에만 저장해도 좋아요', checked: !!get('hcConsent', false), name: 'consent' })}
          <p class="t-meta">${serverAllowed() ? '청력 정보를 립랩 서버에 암호화해 저장해요. 동의하지 않으면 이 기기에만 남아요. 설정의 ‘계정·내 데이터’에서 언제든 서버에서 지울 수 있어요.' : '동의는 설정의 ‘계정·내 데이터’에서 언제든 거둘 수 있어요.'}</p>
        </div>
        <div class="dc1-panel">
          <div class="dc1-legend">
            <span><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="6" fill="var(--c-surface)" stroke="var(--c-accent)" stroke-width="2.4"/></svg>오른쪽 귀</span>
            <span><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4L16 16M16 4L4 16" stroke="var(--c-accent-2)" stroke-width="2.6" stroke-linecap="round"/></svg>왼쪽 귀</span>
          </div>
          <div id="o3-chart"></div>
          <p class="t-meta">가로는 소리 높이(헤르츠), 세로는 소리 크기(데시벨)예요.</p>
        </div>
      </section>
      <section class="dc1-col" data-stagger>
        <div class="dc1-panel">
          ${segmented({ label: '어느 쪽 귀', value: 'right', id: 'o3-ear', block: true, options: [{ value: 'right', label: '오른쪽 귀' }, { value: 'left', label: '왼쪽 귀' }] })}
          <p class="t-meta">소리 높이(헤르츠)별로 들리는 가장 작은 소리 크기(데시벨)를 적어요.</p>
          <div class="dc1-hz-rows" id="o3-rows"></div>
        </div>
        <div class="dc1-actions">
          ${button({ label: '저장하고 소리 체크로', variant: 'primary', id: 'o3-save', iconRight: 'arrow-right' })}
          ${button({ label: '나중에 할게요', variant: 'secondary', href: '#/onboarding/result' })}
        </div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const vals = get('audiogram', null) || { right: {}, left: {} };
  let ear = 'right';
  let consent = !!get('hcConsent', false);
  const chartEl = root.querySelector('#o3-chart');
  const rowsEl = root.querySelector('#o3-rows');
  const draw = () => { chartEl.innerHTML = chart(vals); rowsEl.innerHTML = rows(vals, ear, consent); };
  draw();
  pullHearing().then((r) => { if (!r.used) return; const v = get('audiogram', null); if (v) { vals.right = v.right; vals.left = v.left; } consent = true; const cb = root.querySelector('input[name="consent"]'); if (cb) cb.checked = true; draw(); });
  root.querySelector('#o3-ear').addEventListener('seg:change', (e) => { ear = e.detail.value; haptic('select'); draw(); });
  root.querySelector('input[name="consent"]').addEventListener('change', (e) => {
    consent = e.target.checked; set('hcConsent', consent); haptic('select'); draw();
    if (consent) {
      toast(serverAllowed() ? '립랩 서버에 암호화해 저장해요' : '이 기기에만 저장해요', { icon: 'lock' });
      if (serverAllowed()) setServerConsent(true).then(() => pushHearing());
    } else if (serverAllowed()) setServerConsent(false);
  });
  rowsEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-d]');
    if (!b || !consent) return;
    const h = Number(b.closest('[data-hz]').dataset.hz);
    const dir = b.dataset.d;
    const cur = vals[ear][h];
    vals[ear][h] = cur == null ? START : Math.max(MIN, Math.min(MAX, cur + Number(dir) * STEP));
    set('audiogram', vals);
    pushSoon();
    haptic('select');
    draw();
    root.querySelector(`[data-hz="${h}"] [data-d="${dir}"]`)?.focus();
  });
  root.querySelector('#o3-save').addEventListener('click', () => {
    if (!consent) { toast('숫자를 적으려면 위에서 동의를 켜 주세요', { icon: 'info' }); return; }
    toast('저장했어요', { icon: 'check-circle' });
    setTimeout(() => ctx.go('#/onboarding/sound-check'), 450);
  });
  staggerIn(root);
}
