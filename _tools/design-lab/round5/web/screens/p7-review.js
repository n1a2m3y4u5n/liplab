// P7 · 복습 세션 (간격 반복 FSRS 헷갈린 소리 쌍 집중 재시험 + 복습 없음 빈 상태)
import {
  button, playButton, waveform, waveControl, wavePair, progress,
  optionGrid, speedButtons, getSavedSpeed, notice, banner, icon, openSheet, enhance, esc,
} from '../components.js';
import { NOTICE } from '../data.js';
import { bubbles, haptic, shake, staggerIn } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS, REVIEW_ITEMS } from './practice-extra.js';
import { prefs } from './dc1-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';

function renderEmptyReview() {
  return `
    <div class="p7-empty-wrap" data-stagger>
      <div class="empty" role="region" aria-label="복습 완료 안내">
        ${illust('app-empty-review')}
        <p class="empty__title">오늘 복습할 짝을 모두 마쳤어요</p>
        <p class="empty__text">헷갈렸던 소리는 잊을 때쯤 내일 다시 준비해 드려요.</p>
        ${button({ label: '오늘 연습으로 돌아가기', variant: 'primary', href: '#/today' })}
      </div>
    </div>
  `;
}

function renderQuestion(item, selected) {
  return `
    <div class="listen-body">
      <section class="listen-stage" data-stagger aria-label="복습 소리 듣기">
        <div>
          <p class="p7-pair-head">헷갈린 짝 복습 · ${esc(item.pair[0])}과 ${esc(item.pair[1])} (${esc(item.kind)})</p>
          <h1 class="listen-q" style="margin-top:4px">방금 들린 소리는 어느 글자인가요?</h1>
        </div>

        <div class="listen-wave-card">
          ${waveform({
            kind: item.wave,
            onset: item.onset,
            mode: 'played',
            cursor: 0.58,
            drag: true,
            labels: true,
            height: 96,
            width: 320,
            id: 'rev-wave',
            label: '복습 소리 연속 파형',
          })}

          <div class="wave-time">
            <span class="num" id="rev-time-cur">0:01</span>
            ${progress({ value: 0.58, max: 1, size: 'thin', label: '재생 진행', id: 'rev-time-bar' })}
            <span class="num">0:02</span>
          </div>

          <div class="listen-controls">
            ${button({ label: '다시 듣기', variant: 'secondary', icon: 'replay', id: 'btn-rev-replay' })}
            ${playButton({ label: '소리 듣기', id: 'btn-rev-play' })}
            ${button({ label: '비교 듣기', variant: 'secondary', icon: 'waveform', id: 'btn-rev-compare' })}
          </div>
        </div>
      </section>

      <section class="listen-answer${item.options.length === 2 ? ' is-pair' : ''}" data-stagger aria-label="복습 보기 선택">
        ${optionGrid(item.options, { numbered: true, selected, label: '복습 보기 선택' })}
        <div id="rev-feedback" class="feedback" role="status" aria-live="polite" hidden></div>
        ${button({ label: '정답 확인', variant: 'primary', id: 'btn-rev-submit', disabled: !selected })}
      </section>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  const isEmpty = ctx.query.get('empty') === '1';
  const first = REVIEW_ITEMS[0];
  const p = prefs();
  preload(REVIEW_ITEMS.flatMap((x) => [x.answer, ...(x.pair || [])]));
  const silentBanner = !isEmpty && p.silent
    ? banner({
      icon: 'speaker-off',
      text: '소리 없이 화면으로만 복습 중이에요. 파형과 비교 보기로 풀 수 있어요.',
      action: button({ label: '설정', variant: 'tertiary', href: '#/settings/accessibility' }),
    })
    : '';
  return `<div class="page listen-page">
    ${silentBanner}
    <div id="rev-slot">${isEmpty ? renderEmptyReview() : renderQuestion(first, '')}</div>
    <footer class="listen-foot">
      <p class="listen-keyhint">띄어쓰기 키로 다시 듣기 · 숫자 1~${first.options.length} 키로 보기 선택</p>
    </footer>
  </div>`;
}

export function mount(root, ctx) {
  const isEmpty = ctx.query.get('empty') === '1';
  if (isEmpty) {
    ctx.setFocusProgress(6, 6);
    staggerIn(root);
    return;
  }

  const p = prefs();
  preload(REVIEW_ITEMS.flatMap((x) => [x.answer, ...(x.pair || [])]));
  let idx = 0;
  let speed = getSavedSpeed(p.slow ? '0.75' : '1');
  let selected = '';
  let judged = false;
  let cleanSlot = null;

  const extra = ctx.setFocusExtra(speedButtons({
    label: '재생 속도',
    value: speed,
    id: 'rev-speed',
    compact: true,
  }));

  const onSpeed = (e) => {
    speed = e.detail.value;
    haptic('select');
  };
  extra?.addEventListener('speed:change', onSpeed);

  const fmtTime = (t) => `0:0${Math.min(2, Math.round(t * 2))}`;

  function bindCurrent() {
    const item = REVIEW_ITEMS[idx];
    ctx.setFocusProgress(item.n, item.total);

    const waveEl = root.querySelector('#rev-wave');
    const wave = waveControl(waveEl);
    const timeCur = root.querySelector('#rev-time-cur');
    const timeBar = root.querySelector('#rev-time-bar');
    const playBtn = root.querySelector('#btn-rev-play');
    const replayBtn = root.querySelector('#btn-rev-replay');
    const cmpBtn = root.querySelector('#btn-rev-compare');
    const submitBtn = root.querySelector('#btn-rev-submit');
    const fb = root.querySelector('#rev-feedback');
    const tiles = [...root.querySelectorAll('.opt')];

    const playNow = () => {
      if (!wave) return;
      playBtn?.classList.add('is-playing');
      const rate = Number(speed) || 1;
      let startedWave = false;
      const runWave = (durSec) => {
        if (startedWave) return;
        startedWave = true;
        const ms = durSec > 0 ? Math.max(400, Math.round((durSec * 1000) / rate)) : Math.round(1200 / rate);
        wave.play(ms, 0);
      };
      say(item.answer, {
        rate,
        onDuration: runWave,
        onEnd: () => playBtn?.classList.remove('is-playing'),
      });
      if (!startedWave) runWave(0);
    };

    waveEl?.addEventListener('wave:move', (e) => {
      const t = e.detail.t;
      if (timeCur) timeCur.textContent = fmtTime(t);
      if (timeBar) timeBar.style.setProperty('--p', t);
    });
    waveEl?.addEventListener('wave:end', () => {
      playBtn?.classList.remove('is-playing');
    });

    playBtn?.addEventListener('click', playNow);
    replayBtn?.addEventListener('click', playNow);

    cmpBtn?.addEventListener('click', () => {
      openSheet({
        title: `${item.pair[0]} · ${item.pair[1]} 비교 듣기`,
        body: `
          <p class="t-body">${esc(item.tip)}</p>
          <div class="today-waves">
            ${item.compare.map((c, i) => wavePair({ syll: c.syll, kind: c.kind, onset: c.onset, tone: c.tone, delay: i * 80 })).join('')}
          </div>
        `,
        actions: [{ label: '계속 복습하기', variant: 'primary' }],
        onMount(scrim) {
          scrim.querySelectorAll('.wave-pair').forEach((wp) => {
            wp.style.cursor = 'pointer';
            wp.addEventListener('click', () => {
              const syll = wp.querySelector('.wave-pair__syll')?.textContent?.trim();
              if (syll) say(syll, { rate: Number(speed) || 1 });
            });
          });
        },
      });
    });

    const selectTile = (tile) => {
      if (judged || !tile) return;
      selected = tile.dataset.opt;
      tiles.forEach((t) => {
        const on = t === tile;
        t.classList.toggle('is-selected', on);
        t.setAttribute('aria-pressed', String(on));
      });
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-disabled');
      }
      haptic('select');
    };

    tiles.forEach((t) => t.addEventListener('click', () => selectTile(t)));

    const judgeOrNext = () => {
      if (!judged) {
        if (!selected) return;
        judged = true;
        const ok = selected === item.answer;
        tiles.forEach((t) => {
          t.disabled = true;
          t.classList.remove('is-selected');
          const v = t.dataset.opt;
          if (ok && v === item.answer) {
            t.classList.add('is-correct');
            bubbles(t, { count: 7 });
          } else if (!ok && v === selected) {
            t.classList.add('is-wrong');
            const m = t.querySelector('.opt__mark');
            if (m) m.innerHTML = icon('x', { size: 'xs' });
            shake(t);
          } else if (!ok && v === item.answer) {
            t.classList.add('is-reveal');
          }
        });
        haptic(ok ? 'ok' : 'err');
        if (fb) {
          fb.hidden = false;
          fb.className = `feedback ${ok ? 'is-ok' : 'is-err'}`;
          fb.innerHTML = `${icon(ok ? 'check-circle' : 'x-circle', { size: 'sm', fill: true })}<span>${esc(ok ? `잘 구별했어요! ${item.tip}` : `들린 소리는 '${item.answer}'예요. ${item.tip}`)}</span>`;
        }
        if (submitBtn) {
          const span = submitBtn.querySelector('span');
          if (span) span.textContent = idx < REVIEW_ITEMS.length - 1 ? '다음 복습' : '복습 마치기';
        }
      } else {
        if (idx < REVIEW_ITEMS.length - 1) {
          idx += 1;
          judged = false;
          selected = '';
          const slot = root.querySelector('#rev-slot');
          if (cleanSlot) { cleanSlot(); cleanSlot = null; }
          slot.innerHTML = renderQuestion(REVIEW_ITEMS[idx], selected);
          cleanSlot = enhance(slot);
          bindCurrent();
          staggerIn(slot);
        } else {
          ctx.go('#/practice/complete?from=review');
        }
      }
    };

    submitBtn?.addEventListener('click', judgeOrNext);

    root._revKey = (e) => {
      if (document.querySelector('#overlay-root .scrim')) return;
      if (e.code === 'Space') { e.preventDefault(); playNow(); }
      else if (e.key >= '1' && e.key <= String(tiles.length)) { selectTile(tiles[Number(e.key) - 1]); }
      else if (e.key === 'Enter' && !submitBtn?.disabled) { e.preventDefault(); judgeOrNext(); }
    };
  }

  bindCurrent();
  staggerIn(root);

  const onKey = (e) => root._revKey?.(e);
  document.addEventListener('keydown', onKey);

  return () => {
    stopTts();
    document.removeEventListener('keydown', onKey);
    extra?.removeEventListener('speed:change', onSpeed);
    if (cleanSlot) cleanSlot();
  };
}
