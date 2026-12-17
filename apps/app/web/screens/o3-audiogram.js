// O3 · 오디오그램 입력 (피그마 '처음 만나는 화면' 확정) #/onboarding/audiogram
// 종이 검사표와 같은 그래프에서 같은 자리를 누르고, 5 dB 씩은 − + 로 맞춘다. 오른쪽 귀는 ○, 왼쪽 귀는 ×.
// 세 단계에 들어가지 않는 선택 화면이다. 결과 화면이나 설정의 '내 듣기 정보'에서 들어오고, 끝나면 그리로 돌아간다.
// 건강정보 저장에 동의해야 저장된다. 저장 전에는 아무것도 남기지 않는다.
// 동의하고 저장하면 서버(암호화)에도 올린다(전시 모드 제외). 서버에 동의가 있으면 서버 값을 먼저 불러온다.
import { nButton, nPick, openAsk } from '../nd.js';
import { toast } from '../components.js';
import { AUDIOGRAM_HZ } from '../data.js';
import { haptic } from '../motion.js';
import { backTarget } from '../nav-back.js';
import { get, set } from './dc1-extra.js';
import { firstFrame, question, agreeRow } from './nd-first.js';
import { serverAllowed, setServerConsent, pullHearing, pushHearing } from '../hearing-sync.js';
import { healthConsentBody } from '../legal-links.js';

export const nd = true;

const MIN = 0; const MAX = 120; const STEP = 5; const START = 30;
const DB = [0, 20, 40, 60, 80, 100, 120];
// 크기마다 그래프 자리 (피그마 좌표). c0: 첫 높이, dx: 높이 사이, y0~y1: 0~120 dB, col: 고른 높이 칸
const SIZES = {
  pc: { w: 640, h: 600, l: 68, r: 620, c0: 114, dx: 92, y0: 64, y1: 562, hz: 47, unit: [38, 47], col: [92, 22, 556], dot: 11, big: 14, sw: 4 },
  tab: { w: 722, h: 560, l: 68, r: 702, c0: 121, dx: 105.7, y0: 64, y1: 522, hz: 47, unit: [38, 47], col: [105.7, 22, 516], dot: 11, big: 14, sw: 4 },
  phone: { w: 350, h: 326, l: 42, r: 342, c0: 67, dx: 50, y0: 42, y1: 304, hz: 31, unit: [23, 31], col: [50, 10, 308], dot: 8, big: 10, sw: 3 },
};
const MARK = { right: '○', left: '×' };

function chart(size, { vals, ear, at }) {
  const o = SIZES[size]; const x = (i) => o.c0 + o.dx * i; const y = (db) => o.y0 + ((db - MIN) / (MAX - MIN)) * (o.y1 - o.y0);
  const grid = DB.map((d) => `<path class="nf-chart__grid" d="M${o.l} ${y(d)}H${o.r}"/><text x="${o.l - 10}" y="${y(d) + 6}" text-anchor="end">${d}</text>`).join('')
    + AUDIOGRAM_HZ.map((h, i) => `<path class="nf-chart__grid" d="M${x(i)} ${o.y0}V${o.y1}"/><text class="${i === at ? 'is-on' : ''}" x="${x(i)}" y="${o.hz}" text-anchor="middle">${h}</text>`).join('');
  const draw = (e) => {
    const pts = AUDIOGRAM_HZ.map((h, i) => [i, vals[e][h]]).filter(([, v]) => v != null); const on = e === ear;
    const line = pts.length > 1 ? `<path class="nf-chart__line${on ? ' is-on' : ''}" stroke-width="${o.sw}" d="M${pts.map(([i, v]) => `${x(i)} ${y(v)}`).join('L')}"/>` : '';
    const marks = pts.map(([i, v]) => {
      const r = on && i === at ? o.big : o.dot; const cls = `nf-chart__mark${on ? ' is-on' : ''}`;
      return e === 'right' ? `<circle class="${cls} is-round" stroke-width="${on ? o.sw : 3}" cx="${x(i)}" cy="${y(v)}" r="${r - 1.5}"/>`
        : `<path class="${cls}" stroke-width="${o.sw + 1}" d="M${x(i) - r + 2} ${y(v) - r + 2}l${2 * r - 4} ${2 * r - 4}m0 ${4 - 2 * r}l${4 - 2 * r} ${2 * r - 4}"/>`;
    }).join('');
    return line + marks;
  };
  const other = ear === 'right' ? 'left' : 'right';
  const empty = !AUDIOGRAM_HZ.some((h) => vals.right[h] != null || vals.left[h] != null);
  // 아직 아무것도 없으면 어디를 누르는지 알려 준다
  const hx = x(at); const hy = y(50); const right = at < 3;
  const hint = empty ? `<circle class="nf-chart__hint" cx="${hx}" cy="${hy}" r="12.5"/><g transform="translate(${right ? hx + 24 : hx - 24} ${hy})"><rect class="nf-chart__say" x="${right ? 0 : -206}" y="-16" width="206" height="32" rx="8"/><text class="is-on" x="${right ? 12 : -12}" y="6" text-anchor="${right ? 'start' : 'end'}">검사표의 ${MARK[ear]} 자리를 눌러요</text></g>` : '';
  return `<svg class="nf-chart__svg is-${size}" data-size="${size}" viewBox="0 0 ${o.w} ${o.h}" aria-hidden="true" focusable="false">
    <rect class="nf-chart__card" x=".75" y=".75" width="${o.w - 1.5}" height="${o.h - 1.5}" rx="22"/>
    <rect class="nf-chart__col" x="${x(at) - o.col[0] / 2 + 1}" y="${o.col[1]}" width="${o.col[0] - 2}" height="${o.col[2]}" rx="12"/>
    ${grid}<text x="${o.unit[0]}" y="${o.unit[1]}" text-anchor="middle">Hz</text>${draw(other)}${draw(ear)}${hint}</svg>`;
}

export function render() {
  return firstFrame({
    cls: 'is-audio', label: '청력 검사표 숫자 옮겨 적기', back: '#/onboarding/result',
    body: `<div class="nf-audio"><div class="nf-audio__write">
        ${question({ title: '청력 검사표가 있나요?', text: '검사표와 똑같은 자리를 눌러 주세요.\n없어도 연습은 똑같이 할 수 있어요.' })}
        ${nPick({ id: 'o3-ear', cls: 'nf-ears', label: '어느 쪽 귀', value: 'right', options: [{ value: 'right', label: '○ 오른쪽 귀' }, { value: 'left', label: '× 왼쪽 귀' }] })}
        <div class="nf-tune"><button type="button" class="nf-tune__btn" id="o3-less" aria-label="5 데시벨 줄이기">−</button><p class="nf-tune__now" id="o3-now" aria-live="polite"></p><button type="button" class="nf-tune__btn" id="o3-more" aria-label="5 데시벨 늘리기">+</button></div>
        ${agreeRow({ id: 'o3-agree', text: '건강정보 저장에 동의해요', moreId: 'o3-about', moreLabel: '건강정보 저장 안내 보기', checked: get('hcConsent', false) === true })}
        <div class="nf-audio__btns">${nButton({ label: '검사표가 없어요', id: 'o3-none' })}${nButton({ label: '저장하기', kind: 'main', id: 'o3-save', disabled: true })}</div>
      </div>
      <div class="nf-chart" id="o3-graph"><div id="o3-svg"></div><div class="nf-chart__cols" role="group" aria-label="소리 높이 고르기">${AUDIOGRAM_HZ.map((h, i) => `<button type="button" class="nf-chart__pick" style="--i:${i}" data-at="${i}" aria-pressed="false" aria-label="${h} 헤르츠"></button>`).join('')}</div></div>
    </div>`,
  });
}

export function mount(root, ctx) {
  const saved = get('audiogram', null);
  const vals = { right: { ...saved?.right }, left: { ...saved?.left } };
  let ear = 'right'; let at = 0;
  const $ = (id) => root.querySelector(`#${id}`);
  const agree = $('o3-agree'); const save = $('o3-save');
  // 설정에서 들어왔으면 설정으로, 아니면 결과 화면으로
  const from = backTarget('#/onboarding/audiogram');
  const home = from.startsWith('#/settings') ? from : '#/onboarding/result';

  const any = () => AUDIOGRAM_HZ.some((h) => vals.right[h] != null || vals.left[h] != null);
  function paint() {
    const hz = AUDIOGRAM_HZ[at]; const v = vals[ear][hz];
    $('o3-svg').innerHTML = Object.keys(SIZES).map((s) => chart(s, { vals, ear, at })).join('');
    $('o3-now').innerHTML = `<span class="n-t-sub n-c-sub">${hz} Hz</span><span class="n-t-card">${v == null ? '빈칸' : `${v} dB`}</span>`;
    $('o3-less').disabled = v == null; $('o3-more').disabled = v === MAX;
    root.querySelectorAll('.nf-chart__pick').forEach((b, i) => b.setAttribute('aria-pressed', String(i === at)));
    save.disabled = !(agree.checked && any());
  }
  const put = (v) => { const hz = AUDIOGRAM_HZ[at]; if (v == null) delete vals[ear][hz]; else vals[ear][hz] = v; haptic('select'); paint(); };

  $('o3-ear').addEventListener('n-pick', (e) => { ear = e.detail.value; paint(); });
  $('o3-less').addEventListener('click', () => { const v = vals[ear][AUDIOGRAM_HZ[at]]; if (v != null) put(v <= MIN ? null : v - STEP); }); // 0에서 한 번 더 누르면 빈칸
  $('o3-more').addEventListener('click', () => { const v = vals[ear][AUDIOGRAM_HZ[at]]; put(v == null ? START : Math.min(MAX, v + STEP)); });
  $('o3-graph').addEventListener('click', (e) => {
    const b = e.target.closest('[data-at]');
    if (b) { at = Number(b.dataset.at); haptic('select'); paint(); return; }
    const svg = e.target.closest('.nf-chart__svg'); if (!svg) return;
    const o = SIZES[svg.dataset.size]; const r = svg.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * o.w; const y = ((e.clientY - r.top) / r.height) * o.h;
    at = Math.max(0, Math.min(AUDIOGRAM_HZ.length - 1, Math.round((x - o.c0) / o.dx)));
    const db = Math.round((((y - o.y0) / (o.y1 - o.y0)) * (MAX - MIN) + MIN) / STEP) * STEP;
    const v = Math.max(MIN, Math.min(MAX, db));
    put(vals[ear][AUDIOGRAM_HZ[at]] === v ? null : v); // 같은 자리를 다시 누르면 지운다
  });
  let alive = true;
  pullHearing().then((r) => {
    if (!alive || !r.used) return;
    const v = get('audiogram', null);
    if (v) { Object.assign(vals.right, v.right); Object.assign(vals.left, v.left); }
    agree.checked = true; paint();
  });
  agree.addEventListener('change', () => { haptic('select'); paint(); });
  $('o3-about').addEventListener('click', () => openAsk({
    title: '건강정보 저장 안내', body: serverAllowed() ? healthConsentBody() : '', text: serverAllowed() ? '동의는 설정의 ‘내 듣기 정보’에서 언제든 끄고 지울 수 있어요.' :'검사표 숫자는 이 기기에만 저장해요. 동의는 설정의 ‘내 듣기 정보’에서 언제든 끌 수 있어요.', actions: [{ label: '알겠어요' }],
  }));
  $('o3-none').addEventListener('click', () => ctx.go(home));
  save.addEventListener('click', () => {
    set('hcConsent', true); set('audiogram', vals);
    if (serverAllowed()) setServerConsent(true).then(() => pushHearing());
    haptic('ok'); toast('저장했어요', { icon: 'check-circle' }); ctx.go(home);
  });
  paint();
  return () => { alive = false; };
}
