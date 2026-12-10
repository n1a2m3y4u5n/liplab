// G4 · 도카 꾸미기 — 60개 아이템 미니 2D 일러스트 옷장, 입혀 보기, 저장, 잠긴 아이템 받는 방법 1줄
import { appHeader, icon, esc } from '../components.js';
import { bubbles, haptic, staggerIn } from '../motion.js';
import { DOKA_ITEMS } from './play-gm2-data.js';
import {
  ensureGm2Css, clearStaleToasts, getDokaUnlockedSet, getDokaOutfit, saveDokaOutfit,
  renderDokaFull, renderDokaItemThumb,
} from './play-gm2-common.js';

const SLOTS = ['모자', '옷', '장식', '소품', '배경'];

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page gm2-page--sub">
    ${appHeader({ title: '도카 꾸미기', back: '#/play', settings: false })}
    <div id="gm2-doka-root"></div>
  </div>`;
}

export function mount(root) {
  clearStaleToasts();
  let activeSlot = SLOTS[0];
  let unlocked = getDokaUnlockedSet();
  let draftOutfit = getDokaOutfit();
  let savedOutfit = { ...draftOutfit };
  let pose = 'base';
  let savedFeedback = false;
  let infoLine = '받은 아이템을 눌러 입혀 보고, 저장하기를 누르면 반영돼요.';

  const isDirty = () => SLOTS.some((s) => (draftOutfit[s] || '') !== (savedOutfit[s] || ''));

  const draw = () => {
    unlocked = getDokaUnlockedSet();
    const slotItems = DOKA_ITEMS.filter((x) => x.slot === activeSlot);
    const equippedId = draftOutfit[activeSlot] || '';
    const equippedItem = equippedId ? DOKA_ITEMS.find((x) => x.id === equippedId) : null;
    const dirty = isDirty();

    root.querySelector('#gm2-doka-root').innerHTML = `
      <div class="gm2-doka-layout">
        <section class="gm2-doka-preview v4-wash" data-type="listen" aria-label="내 2D 도카 미리보기">
          <div class="gm2-stage-top" style="width:100%">
            <span class="gm2-tag" data-type="listen">${equippedItem ? `${esc(activeSlot)} · ${esc(equippedItem.name)}` : `${esc(activeSlot)} · 착용 안 함`}</span>
            <span class="gm2-best-pill num">${unlocked.size} / ${DOKA_ITEMS.length}개 보유</span>
          </div>
          <div id="gm2-doka-stage">${renderDokaFull({ outfit: draftOutfit, pose, size: 214, label: '꾸민 2D 도카' })}</div>
          <div class="gm2-doka-actions">
            <button type="button" class="btn btn-primary" id="gm2-doka-save" data-ripple>
              ${icon('check', { size: 'sm' })}
              <span>${dirty ? '이 모습 저장하기' : '저장 완료'}</span>
            </button>
            <button type="button" class="btn btn-secondary" id="gm2-doka-clear" data-ripple>
              <span>${esc(activeSlot)} 벗기</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="도카 옷장 60개">
          <div class="gm2-slot-tabs" role="tablist" aria-label="옷장 부위 고르기">
            ${SLOTS.map((slot) => `
              <button type="button" class="gm2-slot-tab" role="tab" data-slot="${slot}" aria-pressed="${slot === activeSlot}" aria-selected="${slot === activeSlot}" data-ripple>
                ${slot}
              </button>
            `).join('')}
          </div>

          <div class="gm2-wardrobe-scroll" role="group" aria-label="${esc(activeSlot)} 아이템 12개">
            ${slotItems.map((it) => {
              const has = unlocked.has(it.id);
              const on = equippedId === it.id;
              return `<button type="button" class="gm2-wardrobe-item${has ? '' : ' is-locked'}" data-item-id="${it.id}" aria-pressed="${on}" data-ripple>
                ${renderDokaItemThumb(it)}
                <span class="gm2-wardrobe-item__info">
                  <span class="gm2-wardrobe-item__top">
                    <span class="gm2-wardrobe-item__season">${esc(it.season)}</span>
                    ${has ? (on ? icon('check-circle', { size: 'xs', fill: true }) : '') : icon('lock', { size: 'xs' })}
                  </span>
                  <span class="gm2-wardrobe-item__name">${esc(it.name)}</span>
                </span>
              </button>`;
            }).join('')}
          </div>

          <div class="gm2-unlock-line${savedFeedback ? ' is-saved' : ''}" id="gm2-doka-info" role="status" aria-live="polite">
            ${icon(savedFeedback ? 'check-circle' : 'info', { size: 'sm', fill: savedFeedback })}
            <span>${esc(infoLine)}</span>
          </div>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSlot = btn.dataset.slot;
        pose = 'base';
        savedFeedback = false;
        infoLine = `${activeSlot} 아이템 12개 중 원하는 것을 골라 입혀 보세요.`;
        haptic('select');
        draw();
      });
    });

    root.querySelectorAll('[data-item-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const it = DOKA_ITEMS.find((x) => x.id === btn.dataset.itemId);
        if (!it) return;
        savedFeedback = false;
        haptic('select');
        if (!unlocked.has(it.id)) {
          infoLine = `받는 방법 · ${it.name}: ${it.unlockLine}`;
          pose = 'think';
          draw();
          return;
        }
        draftOutfit[it.slot] = draftOutfit[it.slot] === it.id ? '' : it.id;
        pose = draftOutfit[it.slot] ? 'happy' : 'base';
        infoLine = draftOutfit[it.slot]
          ? `${it.name}을 입혀 봤어요. 마음에 들면 저장하기를 눌러 주세요.`
          : `${it.name}을 벗겼어요.`;
        draw();
      });
    });

    root.querySelector('#gm2-doka-save')?.addEventListener('click', (e) => {
      saveDokaOutfit(draftOutfit);
      savedOutfit = { ...draftOutfit };
      pose = 'cheer';
      savedFeedback = true;
      infoLine = '도카 모습을 저장했어요! 스무고개와 결과 화면에도 반영돼요.';
      haptic('ok');
      bubbles(e.currentTarget, { count: 8 });
      draw();
    });

    root.querySelector('#gm2-doka-clear')?.addEventListener('click', () => {
      draftOutfit[activeSlot] = '';
      pose = 'base';
      savedFeedback = false;
      infoLine = `${activeSlot} 착용을 비웠어요. 저장하기를 누르면 반영돼요.`;
      haptic('select');
      draw();
    });
  };

  draw();
  staggerIn(root);
}
