// 처음 만나는 화면 · 같이 쓰는 틀 (로그인 쪽 au-*.js / 시작 질문 쪽 o1~o5)
// 모양은 nd-first.css(nf-), 공통 부품은 ../nd.js(n-). 그림은 nd-first-art.js, 파도 장면은 nd-voyage.js.
import { nIcon, nProgress, esc, at } from '../nd.js';
import { USER } from '../data.js';
import authClient from '../auth-client.js';
import { haptic } from '../motion.js';
import { get, set } from './dc1-extra.js';
import { voyageHtml } from './nd-voyage.js';
import { picture } from './nd-first-art.js';
import { doka } from '../mascot.js';
import { termsUrl, privacyUrl, contactUrl, NEW_TAB } from '../legal-links.js';

/** 휴대폰에서만 줄을 바꾸는 글. ['고르는 크기', '를 …'] 처럼 나눠 준다 */
const lines = (t) => (Array.isArray(t) ? t.map(esc).join(' <br class="nf-br">') : esc(t));
const GATE_LINE = '보고 듣고 말하는 연습';
export const logo = '<img class="nf-logo" src="./brand/lockup-ko.svg" alt="립랩" width="99" height="40" />';

/** 내 계정 이름. 아직 없으면(소셜 가입 직후 '나' 등) 빈 글자 — 호출하는 쪽이 '님' 없이 쓴다 */
export function userName() {
  const name = (authClient.getCachedSession().user?.displayName || '').trim();
  return name && name !== '나' ? name : (USER.name || '');
}

/* ───────── 로그인 쪽 ───────── */
/** 화면을 옮겨 다녀도 적은 이메일이 남아 있게(이 탭 안에서만, 저장하지 않는다) */
export const draft = { email: '' };
const COPY = '<p class="nf-wave__copy">입모양이 보이기 <br class="nf-br-pc">시작하는 순간까지</p>';
/** band: 태블릿 띠 높이 'tall' 480 | 'mid' 400 | 'short' 320. start 는 로그인 첫 화면(휴대폰 띠도 높다) */
/** hideTitle: 제목은 화면 읽기에만(로그인 첫 화면은 로고 아래 바로 단추) */
export function authFrame({ band = 'tall', start = false, back, title, hideTitle = false, text = '', body, id }) {
  if (start) {
    // 로그인 첫 화면: 위아래 두 덩어리. 위(화면 높이 약 55%)는 가운데에 로고·한 줄 소개·2D 도카, 아래는 화면 아래쪽에 단추 묶음.
    return `<div class="nf-auth nf-gate"${at({ id })}><section class="nf-gate__hero">
      <img class="nf-gate__logo" src="./brand/lockup-ko.svg" alt="립랩" width="180" height="73" />
      <h1 class="sr-only">${esc(title)}</h1>
      <p class="nf-gate__line">${esc(GATE_LINE)}</p>
      <span class="nf-gate__doka" aria-hidden="true">${doka({ pose: 'happy', size: 132, blink: false, label: '' })}</span>
    </section><section class="nf-gate__bottom"><div class="nf-auth__body">${body}</div></section></div>`;
  }
  return `<div class="nf-auth is-${band}${start ? ' is-start' : ''}"${at({ id })}>${voyageHtml({ copy: COPY })}<section class="nf-auth__side"><div class="nf-auth__body">
    <div class="nf-auth__top">${back ? `<div class="nf-auth__bar"><a class="nf-link is-back"${at({ href: back.href, id: back.id })}>${nIcon('back')}<span>${esc(back.label)}</span></a>${logo}</div>` : logo}
    <h1 class="${hideTitle ? 'sr-only' : 'n-t-title'}">${esc(title)}</h1>${text ? `<p class="n-t-body n-c-sub nf-pre">${esc(text)}</p>` : ''}</div>
    ${body}
  </div></section></div>`;
}
export const note = (msg, { role = 'status' } = {}) => `<p class="nf-note n-t-sub" role="${role}">${nIcon('alert')}<span>${esc(msg)}</span></p>`;
export const serverDownNote = () => note(authClient.SERVER_DOWN_MSG);
export const orLine = (text) => `<p class="nf-or n-t-sub n-c-sub"><span>${esc(text)}</span></p>`;
export const links = (list, label) => `<nav class="nf-links" aria-label="${esc(label)}">${list.map((l) => `<a class="nf-link"${at({ href: l.href, id: l.id, ...(l.ext ? NEW_TAB : {}) })}>${esc(l.label)}${l.ext ? '<span class="sr-only"> (새 탭)</span>' : ''}</a>`).join('')}</nav>`;
/** 이 기기에서 이메일 계정으로 로그인한 적이 있는지. 로그인 화면에서 이메일 단추를 뺐기 때문에 그런 사람에게만 작은 링크를 남긴다. */
const EMAIL_KEY = 'liplab.auth.email.v1'; // auth-client.js setSignedIn 도 같은 열쇠로 적는다
export function rememberEmailLogin() { try { localStorage.setItem(EMAIL_KEY, '1'); } catch { /* 저장소 없음 */ } }
export function usedEmailLogin() { try { return localStorage.getItem(EMAIL_KEY) === '1'; } catch { return false; } }
/** 이 기기에서 마지막으로 로그인을 시작한 회사(카카오·네이버·구글). 로그인 화면에서 '최근 사용' 표시에 쓴다. 첫 방문엔 없다. */
const LAST_KEY = 'liplab.auth.last.v1';
export function rememberLastProvider(id) { try { if (['kakao', 'naver', 'google'].includes(id)) localStorage.setItem(LAST_KEY, id); } catch { /* 저장소 없음 */ } }
export function lastProvider() { try { const v = localStorage.getItem(LAST_KEY); return ['kakao', 'naver', 'google'].includes(v) ? v : ''; } catch { return ''; } }
// 로그인 전 문의는 앱 껍데기 없는 서버 페이지(/contact)를 새 탭으로. 로그인 뒤 문의는 앱 안 #/help/contact 그대로.
export const contactLink = (_from) => ({ label: '문의하기', href: contactUrl('account'), ext: true });

export const emailField = ({ id, value = draft.email } = {}) => `<div class="n-field"><label class="n-field__label" for="${id}">이메일</label><input class="n-input"${at({ id, name: 'email', type: 'email', inputmode: 'email', autocomplete: 'email', placeholder: '예: name@example.com', value, required: true })}></div>`;
export const passwordField = ({ id, label = '비밀번호', autocomplete = 'current-password' }) => `<div class="n-field"><label class="n-field__label" for="${id}">${esc(label)}</label><span class="nf-pw"><input class="n-input"${at({ id, name: 'password', type: 'password', autocomplete, required: true })}><button type="button" class="nf-link is-strong" data-nf-see="${id}" aria-pressed="false" aria-label="비밀번호 보기">보기</button></span></div>`;
export const submitButton = (label) => `<button type="submit" class="n-btn is-main is-block" id="au-submit"><span>${esc(label)}</span></button>`;
/** 동의 칸. more 는 '보기'를 눌렀을 때(주소 또는 단추 id) */
export const agreeRow = ({ id, text, href, ext = false, moreId, checked = false, moreLabel = '내용 보기' }) => `<div class="nf-agree"><label class="nf-agree__label n-t-sub"><input class="nf-agree__input" type="checkbox"${at({ id, checked })}><span class="nf-agree__box" aria-hidden="true">${nIcon('check')}</span><span>${esc(text)}</span></label>${href ? `<a class="nf-link is-strong"${at({ href, 'aria-label': ext ? `${moreLabel} (새 탭)` : moreLabel, ...(ext ? NEW_TAB : {}) })}>보기</a>` : `<button type="button" class="nf-link is-strong"${at({ id: moreId, 'aria-label': moreLabel })}>보기</button>`}</div>`;

export const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
export const EMAIL_BAD = '이메일 주소를 정확히 입력해 주세요.';
/** 칸 바로 아래에 고칠 점을 적는다. msg 가 비면 지운다 */
export function setError(input, msg, focus = true) {
  const box = input.closest('.n-field, .nf-agree'); const hid = `${input.id}-help`;
  document.getElementById(hid)?.remove();
  box.classList.toggle('is-error', !!msg);
  if (!msg) { input.removeAttribute('aria-invalid'); input.removeAttribute('aria-describedby'); return; }
  const p = document.createElement('p');
  p.className = 'n-field__help'; p.id = hid; p.setAttribute('role', 'alert');
  p.innerHTML = `${nIcon('alert')}<span>${esc(msg)}</span>`;
  if (box.classList.contains('nf-agree')) box.after(p); else box.append(p);
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', hid);
  if (focus) input.focus();
}
/** 비밀번호 보기 단추와, 다시 적으면 고칠 점이 지워지는 것 */
export function bindFields(root) {
  root.querySelectorAll('[data-nf-see]').forEach((b) => b.addEventListener('click', () => {
    const input = root.querySelector(`#${b.dataset.nfSee}`); const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.textContent = show ? '가리기' : '보기';
    b.setAttribute('aria-pressed', String(show)); b.setAttribute('aria-label', show ? '비밀번호 가리기' : '비밀번호 보기');
    haptic('select');
  }));
  root.querySelectorAll('input').forEach((input) => input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
    if (input.hasAttribute('aria-invalid')) setError(input, '');
    if (input.type === 'email') draft.email = input.value.trim();
  }));
}

/* ───────── 시작 질문 쪽 ───────── */
/** skip: 오른쪽 위 글자 단추 {label, href} */
export function firstFrame({ skip, body, cls = '', label }) {
  return `<div class="nf-first${cls ? ` ${cls}` : ''}"><header class="nf-first__top">${logo}${skip ? `<a class="nf-link is-strong"${at({ href: skip.href, id: skip.id })}>${esc(skip.label)}</a>` : ''}</header><section class="nf-first__body"${at({ 'aria-label': label })}>${body}</section></div>`;
}
/** 물음: 세 단계 진행 · 제목 · 설명. title 과 text 는 줄 나눔(휴대폰)이 있으면 배열로 */
export const question = ({ step, title, text }) => `<div class="nf-ask">${step ? `<div class="nf-ask__step">${nProgress({ value: step, max: 3, label: '세 단계 진행' })}</div>` : ''}<h1 class="n-t-title" id="nf-title" tabindex="-1">${lines(title)}</h1><p class="n-t-body n-c-sub nf-pre">${lines(text)}</p></div>`;
/** 그림으로 고르는 칸 */
export const pictureCells = ({ options, value, label }) => `<div class="nf-cells" role="group" aria-label="${esc(label)}">${options.map((o) => `<button type="button" class="nf-cell" data-value="${esc(o.value)}" aria-pressed="${o.value === value}">${picture(o.pic)}<span class="nf-cell__name n-t-card"><span class="nf-cell__mark" aria-hidden="true">${nIcon('check')}</span>${esc(o.label)}</span></button>`).join('')}</div>`;
/** 하나만 고른다. onPick(value) */
export function bindCells(root, onPick) {
  const box = root.querySelector('.nf-cells');
  box?.addEventListener('click', (e) => {
    const b = e.target.closest('.nf-cell'); if (!b) return;
    box.querySelectorAll('.nf-cell').forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    haptic('select'); onPick(b.dataset.value);
  });
}
export const NOT_EXAM = '<p class="nf-foot__note n-t-sub">청력검사가 아니에요. <br class="nf-br-small">연습 시작점을 찾는 체크예요.</p>';

/* ───────── 시작점 ───────── */
export const START_POINTS = ['눈으로 먼저', '소리 알아차리기', '소리 구별', '낱말·문장', '실생활 듣기'];
const DEFAULT_POINT = 3;
/** 소리 체크에서 나온 시작점. 아직 안 했으면 '낱말·문장'(설정의 '내 듣기 정보'와 같은 값) */
/** 소리 체크를 했는지(건너뛰었으면 false = 기본 시작점) */
export const hasStartPoint = () => { const v = get('startPoint', null); return Number.isInteger(v) && v >= 0 && v < START_POINTS.length; };
export const startPoint = () => { const v = Number(get('startPoint', DEFAULT_POINT)); return v >= 0 && v < START_POINTS.length ? v : DEFAULT_POINT; };
/** heard/sounds: 들렸는지 답하기, right/words: 낱말 고르기. 짧은 체크는 '낱말·문장'까지만 정한다 */
export function saveStartPoint({ heard, sounds, right, words, full }) {
  const h = sounds ? heard / sounds : 1; const w = words ? right / words : 1;
  const point = h < 0.5 ? 0 : h < 1 ? 1 : w < 0.5 ? 2 : w < 1 || !full ? 3 : 4;
  set('startPoint', point);
  return point;
}

/** 첫 연습 네 가지(정도 질문의 답) */
export const PRACTICES = [
  { value: 'listen', label: '듣기', pic: 'listen', href: '#/practice/listen' },
  { value: 'lips', label: '입 모양 보기', pic: 'lips', href: '#/practice/lipread' },
  { value: 'speak', label: '말하기', pic: 'speak', href: '#/practice/speak' },
  { value: 'talk', label: '대화하기', pic: 'talk', href: '#/practice/situation?place=hospital' },
];
