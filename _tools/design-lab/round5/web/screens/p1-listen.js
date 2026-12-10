// P1 · 듣기 문제 (단순화: 보기 설정 1개 + 소리 듣기 1개 + 보기 선택 → 1.5초 자동 진행)
import {
  playButton, waveform, waveControl, progress,
  optionGrid, getSavedSpeed, setSavedSpeed, getAutoplayEnabled,
  viewSettingsButton, openViewSettings, banner, button, icon, enhance, esc, jamoHtml,
} from '../components.js';
import { LISTEN_ITEMS as BASE_ITEMS } from '../data.js';
import { bubbles, waterWave, haptic, shake, staggerIn } from '../motion.js';
import { prefs } from './dc1-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { beginSession, logAttempt } from '../learn-store.js';

const TOTAL = 12;
// 시안 데이터는 5문제라 12문제 한 판으로 이어 붙이고, 번호는 1부터 매긴다(처음 온 사람이 4/12로 시작하지 않게).
const LISTEN_ITEMS = Array.from({ length: TOTAL }, (_, i) => ({ ...BASE_ITEMS[i % BASE_ITEMS.length], n: i + 1 }));

function renderQuestion(item, selected) {
  return `
    <div class="listen-body">
      <section class="listen-stage vis-stacked" data-stagger aria-label="소리 듣기">
        <h1 class="listen-q">방금 들린 소리는?</h1>

        <div class="listen-wave-card">
          ${waveform({
            kind: item.wave,
            onset: item.onset,
            mode: 'played',
            cursor: 0.66,
            drag: true,
            labels: true,
            height: 96,
            width: 320,
            id: 'listen-wave',
            label: '재생 위치와 첫소리·모음 구간이 표시된 연속 파형',
          })}

          <div class="wave-time">
            <span class="num" id="listen-time-cur">0:01</span>
            ${progress({ value: 0.66, max: 1, size: 'thin', label: '재생 진행', id: 'listen-time-bar' })}
            <span class="num">0:02</span>
          </div>

          <div class="listen-controls is-single">
            ${playButton({ label: '소리 듣기', id: 'btn-listen-play' })}
          </div>
        </div>
      </section>

      <section class="listen-answer" data-stagger aria-label="보기 고르기">
        ${optionGrid(item.options, { numbered: true, selected, label: '보기 선택' })}
        <div id="listen-feedback" class="feedback" role="status" aria-live="polite" hidden></div>
      </section>
    </div>
  `;
}

export function render() {
  const first = LISTEN_ITEMS[0];
  const p = prefs();
  const silentBanner = p.silent
    ? banner({
      icon: 'speaker-off',
      text: '무음 모드 · 파형으로 풀 수 있어요.',
      action: button({ label: '설정', variant: 'tertiary', href: '#/settings/accessibility' }),
    })
    : '';
  return `<div class="page listen-page">
    ${silentBanner}
    <div id="listen-slot">${renderQuestion(first, '')}</div>
  </div>`;
}

export function mount(root, ctx) {
  beginSession('listen');
  const p = prefs();
  preload(LISTEN_ITEMS.map((x) => x.answer));
  let idx = 0;
  const qSpeed = ctx.query.get('speed');
  let speed = (qSpeed === '0.5' || qSpeed === '0.75' || qSpeed === '1' || qSpeed === '1.25')
    ? qSpeed
    : getSavedSpeed(p.slow ? '0.75' : '1');
  if (qSpeed) setSavedSpeed(speed);
  let selected = '';
  let judged = false;
  let cleanSlot = null;
  let autoTimer = 0;

  const extra = ctx.setFocusExtra(viewSettingsButton({ id: 'btn-listen-vset' }));

  const openVset = () => {
    const item = LISTEN_ITEMS[idx];
    openViewSettings({
      title: '보기 설정',
      speed,
      onSpeed(v) {
        speed = v;
        haptic('select');
      },
      extraHtml: `
        <div class="vset-hint-box">
          <strong class="vset-label">입모양 힌트 · ${esc(item.options[0])} / ${esc(item.options[1])}</strong>
          <p class="t-body">${esc(item.tip)}</p>
        </div>
        ${button({ label: '입모양 비교 보기', variant: 'secondary', icon: 'lips', block: true, href: '#/practice/lipread/compare' })}
      `,
    });
  };
  extra?.querySelector('#btn-listen-vset')?.addEventListener('click', openVset);

  const fmtTime = (t) => `0:0${Math.min(2, Math.round(t * 2))}`;

  const advanceNext = () => {
    clearTimeout(autoTimer);
    autoTimer = 0;
    if (idx < LISTEN_ITEMS.length - 1) {
      idx += 1;
      judged = false;
      selected = '';
      const slot = root.querySelector('#listen-slot');
      if (!slot) return;
      if (cleanSlot) { cleanSlot(); cleanSlot = null; }
      slot.innerHTML = renderQuestion(LISTEN_ITEMS[idx], selected);
      cleanSlot = enhance(slot);
      bindCurrent();
      staggerIn(slot);
    } else {
      ctx.go('#/practice/complete');
    }
  };

  function bindCurrent() {
    const item = LISTEN_ITEMS[idx];
    ctx.setFocusProgress(item.n, TOTAL);

    const waveEl = root.querySelector('#listen-wave');
    const wave = waveControl(waveEl);
    const timeCur = root.querySelector('#listen-time-cur');
    const timeBar = root.querySelector('#listen-time-bar');
    const playBtn = root.querySelector('#btn-listen-play');
    const fb = root.querySelector('#listen-feedback');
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
    if (getAutoplayEnabled()) {
      setTimeout(playNow, 220);
    }

    const pickAndJudge = (tile) => {
      if (judged || !tile) return;
      selected = tile.dataset.opt;
      judged = true;
      const ok = selected === item.answer;
      logAttempt({ kind: 'listen', item: item.answer, chosen: selected, ok, options: item.options, extra: { speed: Number(speed) || 1 } });
      tiles.forEach((t) => {
        t.disabled = true;
        t.classList.remove('is-selected');
        const v = t.dataset.opt;
        if (ok && v === item.answer) {
          t.classList.add('is-correct');
          bubbles(t, { count: 10 });
        } else if (!ok && v === selected) {
          t.classList.add('is-wrong');
          const m = t.querySelector('.opt__mark');
          if (m) m.innerHTML = icon('x', { size: 'xs' });
          waterWave(t);
          shake(t);
        } else if (!ok && v === item.answer) {
          t.classList.add('is-reveal');
        }
      });
      haptic(ok ? 'ok' : 'err');
      if (fb) {
        fb.hidden = false;
        fb.className = `feedback ${ok ? 'is-ok' : 'is-err'}`;
        fb.innerHTML = `${icon(ok ? 'check-circle' : 'x-circle', { size: 'sm', fill: true })}<span>${jamoHtml(ok ? `맞았어요! ${item.tip}` : `정답은 '${item.answer}'예요.`)}</span>`;
      }
      autoTimer = window.setTimeout(advanceNext, 1500);
    };

    tiles.forEach((t) => t.addEventListener('click', () => pickAndJudge(t)));

    root._listenKey = (e) => {
      if (document.querySelector('#overlay-root .scrim')) return;
      if (e.code === 'Space') { e.preventDefault(); playNow(); }
      else if (e.key >= '1' && e.key <= '4') { pickAndJudge(tiles[Number(e.key) - 1]); }
      else if (e.key === 'Enter' && judged) { e.preventDefault(); advanceNext(); }
    };
  }

  bindCurrent();
  staggerIn(root);

  const onKey = (e) => root._listenKey?.(e);
  document.addEventListener('keydown', onKey);

  return () => {
    stopTts();
    clearTimeout(autoTimer);
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
