// C4 · 함께 카드 (피그마 확정 · 카드 한 장 그대로) — '나와 대화하는 법'을 받는 사람이 보는 모습 그대로 보여 주고 고치고 보낸다
// 상황: 보기 · 고치기(휴대폰·태블릿은 줄마다 빼기, PC는 누른 줄이 그 자리에서 입력 칸) · 한 줄 고치는 중 · 말 더 넣기 · 링크 보내기 · 카메라 코드 · 받는 사람이 연 모습
// ?view=edit|more|line|code|open 으로 그 모습을 바로 열 수 있다
import { nButton, openAsk, esc } from '../nd.js';
import { toast } from '../components.js';
import { haptic } from '../motion.js';
import { togetherLines, moreLines, saveTogether, newLine, ownerName as cardOwner, ideaRow, bigField, splitForField, oneLine, followKeyboard } from './nd-cards.js';
import authClient from '../auth-client.js';
import { encodeCard } from './c5-card-view.js';

export const nd = true;

// 링크: 카드 내용을 주소 안에 넣는다(서버에 저장하지 않음). 받는 사람은 #/cards/view 에서 로그인 없이 연다.
/** 로그인한 사람 이름이 있으면 그 이름, 없으면 카드에 적힌 이름 */
const ownerName = () => { const u = authClient.getCachedSession?.()?.user; const n = (u?.displayName || '').trim(); return n && n !== '나' ? n : cardOwner(); };
const makeLink = (lines) => {
  const u = new URL(location.href); u.search = '';
  u.hash = `#/cards/view?d=${encodeCard({ n: ownerName(), l: lines.map((l) => l.text) })}`;
  return u.toString();
};
const title = () => `<span class="nc-br">${esc(ownerName())} 님과</span> <span class="nc-br">대화하는 법</span>`;

/** 카메라 코드 자리에 놓는 예시 그림. 진짜 코드가 아니라서 가운데에 '예시'라고 적는다 */
function codeArt() {
  const N = 25; let seed = 20261211; const on = [];
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const eye = (x, y, ox, oy) => { const a = x - ox; const b = y - oy; if (a < -1 || b < -1 || a > 7 || b > 7) return null; if (a < 0 || b < 0 || a > 6 || b > 6) return false; return a === 0 || b === 0 || a === 6 || b === 6 || (a > 1 && a < 5 && b > 1 && b < 5); };
  for (let y = 0; y < N; y += 1) for (let x = 0; x < N; x += 1) {
    const r = rnd() < 0.47; const e = eye(x, y, 0, 0) ?? eye(x, y, N - 7, 0) ?? eye(x, y, 0, N - 7);
    if (e ?? r) on.push(`M${x} ${y}h1v1h-1z`);
  }
  return `<div class="nc-code__art" role="img" aria-label="카메라 코드 예시 그림"><svg viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" aria-hidden="true"><path d="${on.join('')}"/></svg><span class="n-t-body-b">예시</span></div>`;
}

export function render() { return '<div class="nc-tg"></div>'; }

export function mount(root, ctx) {
  const wrap = root.querySelector('.nc-tg'); const app = document.getElementById('app');
  const pcMq = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)');
  let view = ctx.query.get('view') || 'card'; let lines = togetherLines().map((l) => ({ ...l })); let line = null;
  let ends = [];
  const onEnd = (f) => ends.push(f);
  const dropEmpty = () => { lines = lines.map((l) => ({ ...l, text: oneLine(l.text) })).filter((l) => l.text); };
  const reload = () => { lines = togetherLines().map((l) => ({ ...l })); line = null; };
  const commit = () => { dropEmpty(); saveTogether(lines); reload(); };

  /* ── 카드 한 장 (보기 · 고치기) ── */
  const rows = () => {
    const edit = view === 'edit'; const pc = pcMq.matches;
    if (!lines.length) return '<li class="nc-tg__none n-t-body n-c-sub">카드에 넣은 줄이 없어요</li>';
    return lines.map((l, i) => {
      const n = `<span class="nc-tg__n n-num" aria-hidden="true">${i + 1}</span>`;
      if (!edit) return `<li class="nc-tg__row">${n}<span class="nc-tg__t">${esc(l.text)}</span></li>`;
      if (pc && l === line) return `<li class="nc-tg__row is-field">${n}<textarea class="nc-tg__in" rows="1" maxlength="80" aria-label="${i + 1}번째 줄">${esc(l.text)}</textarea></li>`;
      return `<li class="nc-tg__row"><button type="button" class="nc-tg__pick" data-line="${esc(l.id)}" aria-label="${i + 1}번째 줄 고치기, ${esc(l.text)}">${n}<span class="nc-tg__t">${esc(l.text)}</span></button><button type="button" class="nc-tg__out nc-mob" data-out="${esc(l.id)}" aria-label="${esc(l.text)} 빼기">빼기</button></li>`;
    }).join('');
  };
  const moreHtml = () => moreLines(lines).map((t) => ideaRow(t, '넣기', 'data-add')).join('');
  const closeBtn = (o = {}) => nButton({ label: '닫기', ...(view === 'card' ? { href: '#/cards', attrs: { 'data-nav-back': true } } : { attrs: { 'data-close-view': true } }), ...o });
  const cardView = () => {
    const edit = view === 'edit';
    return `<section class="nc-tg__card" aria-label="받는 사람이 볼 카드">
      <div class="nc-tg__body">
        <p class="n-t-sub n-c-sub">${edit ? '줄을 누르면 글을 고칠 수 있어요' : '받는 사람은 이렇게 봐요'}</p>
        <h1 class="n-t-title nc-tg__title">${title()}</h1>
        <ol class="nc-tg__rows" role="list">${rows()}</ol>
      </div>
      <div class="nc-tg__acts nc-pc">${closeBtn({ kind: 'white' })}${edit
    ? `${nButton({ label: '빼기', kind: 'white', disabled: !line, attrs: { 'data-out-now': true } })}${nButton({ label: '저장', kind: 'main', cls: 'nc-edit__save', attrs: { 'data-save-all': true } })}`
    : `${nButton({ label: '고치기', kind: 'white', attrs: { 'data-edit': true } })}${nButton({ label: '화면 가득 보여 주기', kind: 'white', attrs: { 'data-open': true } })}`}</div>
    </section>
    <section class="nc-tg__tools nc-mob">${edit
    ? `${nButton({ label: '저장', kind: 'main', block: true, attrs: { 'data-save-all': true } })}<div class="nc-tg__pair">${closeBtn()}${nButton({ label: '말 더 넣기', attrs: { 'data-more': true } })}</div>`
    : `<p class="n-t-sub n-c-sub nc-tg__note">받는 사람은 로그인하지 않고 볼 수 있어요.</p>${nButton({ label: '링크 보내기', kind: 'main', block: true, disabled: !lines.length, attrs: { 'data-link': true } })}<div class="nc-tg__pair">${closeBtn()}${nButton({ label: '고치기', attrs: { 'data-edit': true } })}${nButton({ label: '카메라 코드', disabled: !lines.length, attrs: { 'data-code': true } })}</div>`}</section>
    <section class="nc-tg__side nc-pc" aria-label="더 넣고 보내기">
      <h2 class="n-t-card">더 넣을 수 있는 말</h2>
      <div class="nc-list">${moreHtml()}${nButton({ label: '한 줄 더 쓰기', block: true, attrs: { 'data-write': true } })}</div>
      <div class="nc-tg__send"><p class="n-t-sub n-c-sub">받는 사람은 로그인하지 않고 볼 수 있어요.</p>${nButton({ label: '링크 보내기', kind: edit ? 'plain' : 'main', block: true, disabled: !lines.length, attrs: { 'data-link': true } })}${nButton({ label: '카메라 코드 보여 주기', block: true, disabled: !lines.length, attrs: { 'data-code': true } })}</div>
    </section>`;
  };

  /* ── 휴대폰·태블릿: 말 더 넣기 · 한 줄 고치는 중 ── */
  const moreView = () => `<section class="nc-tg__more">
      <h1 class="n-t-title">말 더 넣기</h1><p class="n-t-body n-c-sub">누르면 카드에 바로 들어가요.</p>
      <div class="nc-list">${moreHtml()}</div>
    </section>
    <section class="nc-tg__tools is-one"><div class="nc-tg__pair">${closeBtn()}${nButton({ label: '한 줄 더 쓰기', attrs: { 'data-write': true } })}</div></section>`;
  const lineView = () => `<form class="nc-edit__left" novalidate>
      <h1 class="sr-only">${line?.text ? '한 줄 고치기' : '한 줄 더 쓰기'}</h1>
      <div class="nc-edit__top"><label class="nc-field is-line" data-box><span class="sr-only">받는 사람이 볼 말</span><textarea id="nc-line" rows="1" maxlength="80">${esc(line?.text ?? '')}</textarea></label>${nButton({ label: '저장', kind: 'main', attrs: { 'data-save-line': true } })}</div>
      <div class="nc-edit__where"><div class="nc-edit__acts">${closeBtn()}${nButton({ label: '빼기', disabled: !line || !lines.includes(line), attrs: { 'data-out-line': true } })}</div></div>
    </form>`;

  /* ── 화면 가득: 카메라 코드 · 받는 사람이 연 모습 ── */
  const codeView = () => `<div class="nc-code">
      <div class="nc-code__say"><h1 class="nc-code__title">${'<span class="nc-br">휴대폰 카메라로</span> <span class="nc-br">비춰 주세요</span>'}</h1><p class="n-t-body n-c-sub nc-pc">카메라로 비추면 이 카드가 열려요.</p></div>
      <div class="nc-code__box">${codeArt()}</div>
      <div class="nc-code__acts">${closeBtn({ kind: 'white' })}</div>
    </div>`;
  const openView = () => `<div class="nc-open">
      <div class="nc-open__head"><h1 class="nc-open__title">${title()}</h1></div>
      <ol class="nc-open__rows" role="list">${lines.map((l, i) => `<li><span class="n-num" aria-hidden="true">${i + 1}</span><span>${esc(l.text)}</span></li>`).join('')}</ol>
      <div class="nc-open__foot"><img src="../brand/lockup-ko.svg" alt="립랩">${closeBtn({ kind: 'white' })}</div>
    </div>`;

  const VIEWS = { card: cardView, edit: cardView, more: moreView, line: lineView, code: codeView, open: openView };
  const draw = (focus) => {
    ends.forEach((f) => f()); ends = [];
    if (pcMq.matches && (view === 'more' || view === 'line')) view = 'edit';
    if (!VIEWS[view]) view = 'card';
    if (view === 'edit' && pcMq.matches && !lines.includes(line)) line = lines[0] ?? null;
    if (view === 'line' && !line) line = lines[0] ?? newLine();
    app.dataset.layout = view === 'code' || view === 'open' ? 'full' : 'sub';
    wrap.dataset.view = view; wrap.innerHTML = VIEWS[view]();
    const inline = wrap.querySelector('.nc-tg__in');
    if (inline) {
      const grow = () => { inline.style.height = '0px'; inline.style.height = `${inline.scrollHeight}px`; };
      inline.addEventListener('input', () => { line.text = inline.value; grow(); });
      inline.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveAll(); } });
      grow(); inline.focus({ preventScroll: false }); inline.setSelectionRange(inline.value.length, inline.value.length);
    }
    const ta = wrap.querySelector('#nc-line');
    if (ta) {
      const box = wrap.querySelector('[data-box]');
      if (line.text) ta.value = splitForField(box, line.text, '--n-fs-title');
      const f = bigField(box, ta, { size: '--n-fs-title' }); f.fit();
      ta.addEventListener('input', () => { if (oneLine(ta.value)) { box.classList.remove('is-error'); ta.removeAttribute('aria-invalid'); } });
      ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
      const stop = followKeyboard(wrap, f.fit); onEnd(() => { stop(); f.end(); });
    }
    if (focus) wrap.querySelector(focus)?.focus({ preventScroll: true });
  };
  const show = (v, focus) => { view = v; draw(focus); window.scrollTo(0, 0); };
  const saveAll = () => { commit(); toast('저장했어요'); haptic('ok'); show('card', '[data-edit]'); };

  /* ── 보내기 ── */
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } };
  const copyLink = async () => { toast((await copy(makeLink(lines))) ? '링크를 복사했어요. 붙여 넣어서 보내세요' : '복사하지 못했어요'); };
  const share = async () => {
    const name = `${ownerName()} 님과 대화하는 법`; const url = makeLink(lines);
    if (navigator.share) { try { await navigator.share({ title: name, url }); } catch { /* 보내지 않고 닫음 */ } return; }
    toast((await copy(url)) ? '링크를 복사했어요. 붙여 넣어서 보내세요' : '복사하지 못했어요');
  };
  const link = () => openAsk({
    title: '링크를 만들었어요', text: '받는 사람은 로그인하지 않고 봐요.',
    actions: pcMq.matches ? [{ label: '닫기' }, { label: '복사하기', onClick: copyLink }] : [{ label: '복사하기', onClick: copyLink }, { label: '앱으로 보내기', onClick: share }],
  });

  wrap.addEventListener('submit', (e) => { e.preventDefault(); });
  wrap.addEventListener('click', (e) => {
    const hit = (s) => e.target.closest(s);
    const pick = hit('[data-line]'); const out = hit('[data-out]'); const add = hit('[data-add]');
    if (pick) { line = lines.find((l) => String(l.id) === pick.dataset.line); if (pcMq.matches) { dropEmpty(); line = lines.find((l) => l.id === line.id); draw(); } else show('line'); haptic('select'); } else if (out) { lines = lines.filter((l) => String(l.id) !== out.dataset.out); haptic('select'); draw('[data-out]'); } else if (hit('[data-out-now]')) { const i = lines.indexOf(line); lines = lines.filter((l) => l !== line); line = lines[Math.min(i, lines.length - 1)] ?? null; haptic('select'); draw(); } else if (add) {
      const l = newLine(add.dataset.add); lines.push(l);
      // 누르면 카드에 바로 들어간다: 저장된 카드에도 넣어 둔다
      saveTogether([...togetherLines(), l]); haptic('ok');
      if (view === 'edit') line = lines.at(-1);
      draw(view === 'more' ? '[data-add]' : '');
      if (view === 'more') toast('카드에 넣었어요');
    } else if (hit('[data-write]')) { line = newLine(); if (pcMq.matches) { lines = lines.filter((l) => oneLine(l.text)); lines.push(line); show('edit'); } else show('line'); } else if (hit('[data-save-all]')) saveAll();
    else if (hit('[data-save-line]')) {
      const ta = wrap.querySelector('#nc-line'); const v = oneLine(ta.value);
      if (!v) { wrap.querySelector('[data-box]').classList.add('is-error'); ta.setAttribute('aria-invalid', 'true'); ta.focus(); haptic('err'); return; }
      line.text = v; if (!lines.includes(line)) lines.push(line);
      commit(); toast('저장했어요'); haptic('ok'); show('edit');
    } else if (hit('[data-out-line]')) { lines = lines.filter((l) => l !== line); line = null; show('edit'); } else if (hit('[data-edit]')) { line = null; show('edit'); } else if (hit('[data-more]')) show('more', 'h1'); else if (hit('[data-link]')) link(); else if (hit('[data-code]')) { if (view === 'edit') commit(); show('code', '[data-close-view]'); } else if (hit('[data-open]')) show('open', '[data-close-view]'); else if (hit('[data-close-view]')) back();
  });
  const back = () => {
    if (view === 'line' || view === 'more') { line = null; show('edit'); } else { reload(); show('card'); }
  };
  const onKey = (e) => { if (e.key !== 'Escape') return; if (view === 'card') (window.liplabBack ? window.liplabBack() : ctx.back()); else back(); };
  document.addEventListener('keydown', onKey);
  const onSize = () => draw(); pcMq.addEventListener('change', onSize);
  draw();
  return () => { ends.forEach((f) => f()); document.removeEventListener('keydown', onKey); pcMq.removeEventListener('change', onSize); };
}
