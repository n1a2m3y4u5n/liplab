import { useState } from 'react';
import { AnimatePresence, m as motion } from 'motion/react';
import { CardsThree, CircleHalf, Hand, Monitor, Moon, Rows as RowsIcon, Sparkle, Sun, Vibrate } from '@phosphor-icons/react';
import { haptic } from '../../audio/engine';
import { SettingsPreview } from '../../components/me/SettingsPreview';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { Toggle } from '../../components/ui/Toggle';
import { EASE_OUT, useCalm } from '../../components/ui/useCalm';
import { cardActions, useCards } from '../../state/cards';
import { settingsStore, useSettings, type Settings as S } from '../../state/settings';
import m from './me.module.css';
import css from './Settings.module.css';

const SCALES: S['textScale'][] = [1, 1.125, 1.25, 1.5];
type PresetKey = 'base' | 'large' | 'simple';
const pct = (s: number) => Math.round(s * 100);
const PRESETS: { key: PresetKey; label: string; hint: string; v: Pick<S, 'textScale' | 'bigButtons' | 'simple'> }[] = [
  { key: 'base', label: '기본', hint: '글자 100%', v: { textScale: 1, bigButtons: false, simple: false } },
  { key: 'large', label: '큰 글씨 + 큰 버튼', hint: '글자 125% · 버튼 한 단계 크게', v: { textScale: 1.25, bigButtons: true, simple: false } },
  { key: 'simple', label: '필요한 것만 크게', hint: '필요한 것만 보기 · 큰 버튼 · 글자 113%', v: { textScale: 1.125, bigButtons: true, simple: true } },
];
const DEFAULTS: S = { theme: 'system', textScale: 1, motion: 'system', contrast: 'normal', haptics: true, bigButtons: false, simple: false };

const set = (patch: Partial<S>) => settingsStore.set(patch);

/** "지금 글자 크기는 기본보다 25% 커요" — the change in words, the size itself in the sample above. */
const scaleWords = (s: number) => (s === 1 ? '지금은 기본 글자 크기예요.' : `지금 글자 크기는 기본보다 ${pct(s) - 100}% 커요.`);

function PresetArt({ k }: { k: PresetKey }) {
  return <span className={css.presetArt} data-k={k} aria-hidden><i /><b /><b /></span>;
}

function MotionDemo({ calm }: { calm: boolean }) {
  const [side, setSide] = useState(false);
  return (
    <div className={css.demo}>
      <div className={css.demoTrack} aria-hidden>
        <AnimatePresence initial={false} mode="popLayout">
          {calm ? (
            <motion.span key={side ? 'r' : 'l'} className={css.demoKnob} data-side={side ? 'r' : 'l'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} />
          ) : (
            <motion.span key="knob" className={css.demoKnob} initial={false} animate={{ left: side ? 'calc(100% - 28px)' : '0px' }} transition={{ duration: 0.5, ease: EASE_OUT }} />
          )}
        </AnimatePresence>
      </div>
      <button type="button" className={m.linkBtn} onClick={() => setSide((s) => !s)}>
        움직임 미리 보기
      </button>
      <span className={m.note}>{calm ? '자리만 바뀌고, 미끄러지지 않아요.' : '부드럽게 미끄러져요.'}</span>
    </div>
  );
}

export function Settings() {
  const s = useSettings((x) => x);
  const showLight = useCards((c) => c.showLight);
  const calm = useCalm();
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const [buzzed, setBuzzed] = useState(false);
  const preset = PRESETS.find((p) => p.v.textScale === s.textScale && p.v.bigButtons === s.bigButtons && p.v.simple === s.simple)?.key ?? null;
  const changed = (Object.keys(DEFAULTS) as (keyof S)[]).some((k) => s[k] !== DEFAULTS[k]);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="보기 설정" lead="바꾸는 즉시 앱 전체에 적용돼요. 접근성 설정은 언제나 무료예요." />

      <div className={`${m.cols} ${m.colsWide}`}>
        <div className={m.stack}>
          <section className={m.section} aria-labelledby="preset-title">
            <div className={m.sectionHead}>
              <h2 id="preset-title">한 번에 맞추기</h2>
              <span className={m.meta}>{preset ? '세 가지를 함께 바꿔요' : '직접 고른 설정이에요'}</span>
            </div>
            <ChoiceList<PresetKey>
              name="preset"
              legend="한 번에 맞추기"
              columns={3}
              value={preset}
              onChange={(k) => set(PRESETS.find((p) => p.key === k)!.v)}
              choices={PRESETS.map((p) => ({ value: p.key, label: p.label, hint: p.hint, art: <PresetArt k={p.key} /> }))}
            />
          </section>

          <section className={m.section} aria-labelledby="size-title">
            <div className={m.sectionHead}>
              <h2 id="size-title">글자 크기</h2>
              <span className={`${m.meta} mono`}>{pct(s.textScale)}%</span>
            </div>
            <div className={`${m.panel} ${m.panelPad}`}>
              <div className={css.scale}>
                <div className={css.scaleRule} aria-hidden>
                  {Array.from({ length: 21 }, (_, i) => <i key={i} data-major={i % 5 === 0 || undefined} />)}
                </div>
                <Segmented<S['textScale']>
                  label="글자 크기"
                  value={s.textScale}
                  onChange={(v) => set({ textScale: v })}
                  size="lg"
                  options={SCALES.map((v, i) => ({
                    value: v,
                    aria: `글자 ${pct(v)}%`,
                    label: (
                      <span className={css.stop} style={{ ['--k' as string]: 0.85 + i * 0.32 }}>
                        <span className={css.ga} aria-hidden>가</span>
                        <span className={`${css.pct} mono`}>{pct(v)}%</span>
                      </span>
                    ),
                  }))}
                />
              </div>
              <p className={css.sample}>천천히 한 번 더 말씀해 주세요</p>
              <p className={m.note}>{scaleWords(s.textScale)} 브라우저 확대(200%)와 함께 써도 깨지지 않아요.</p>
            </div>
          </section>

          <section className={m.section} aria-labelledby="comfort-title">
            <div className={m.sectionHead}><h2 id="comfort-title">편하게 보기</h2></div>
            <div className={m.panel}>
              <Toggle checked={s.simple} onChange={(v) => set({ simple: v })} icon={<RowsIcon size={22} />} label="필요한 것만 보기" hint="화면마다 꼭 필요한 것만 남기고 크게 보여 줘요" />
              <Toggle checked={s.bigButtons} onChange={(v) => set({ bigButtons: v })} icon={<Hand size={22} />} label="큰 버튼" hint="누르는 곳을 한 단계 크게 해요" />
              <Toggle checked={s.motion === 'reduced'} onChange={(v) => set({ motion: v ? 'reduced' : 'system' })} icon={<Sparkle size={22} />} label="움직임 적게" hint="미끄러지고 커지는 움직임을 잔잔한 바뀜으로 바꿔요. 알려 주는 색·모양·글은 그대로예요">
                <MotionDemo calm={calm} />
              </Toggle>
              <Toggle checked={s.haptics} onChange={(v) => set({ haptics: v })} icon={<Vibrate size={22} />} label="진동" hint="맞음·다시·누름을 진동으로도 알려 줘요">
                <div className={css.demo}>
                  <button type="button" className={m.linkBtn} disabled={!s.haptics || !canVibrate} onClick={() => { haptic('success'); setBuzzed(true); }}>
                    진동 시험해 보기
                  </button>
                  <span className={m.note} aria-live="polite">
                    {!canVibrate ? '이 브라우저는 진동을 낼 수 없어요. 휴대폰 앱에서는 진동이 와요.' : buzzed ? '‘맞음’ 진동을 보냈어요.' : ''}
                  </span>
                </div>
              </Toggle>
            </div>
          </section>

          <section className={m.section} aria-labelledby="look-title">
            <div className={m.sectionHead}><h2 id="look-title">화면</h2></div>
            <div className={m.panel}>
              <div className={css.themeRow}>
                <span className={css.themeIcon} aria-hidden><Sun size={22} /></span>
                <div className={css.themeText}>
                  <b id="theme-label">테마</b>
                  <small>{s.theme === 'system' ? '기기 설정을 따라가요' : s.theme === 'dark' ? '어두운 곳에서 눈이 편해요' : '밝은 종이색이에요'}</small>
                </div>
                <div className={css.themeSeg}>
                  <Segmented<S['theme']>
                    label="테마"
                    value={s.theme}
                    onChange={(v) => set({ theme: v })}
                    options={[
                      { value: 'system', label: '기기', icon: <Monitor size={18} aria-hidden /> },
                      { value: 'light', label: '밝게', icon: <Sun size={18} aria-hidden /> },
                      { value: 'dark', label: '어둡게', icon: <Moon size={18} aria-hidden /> },
                    ]}
                  />
                </div>
              </div>
              <Toggle checked={showLight} onChange={cardActions.setShowLight} icon={<CardsThree size={22} />} label="카드를 보여 줄 때는 늘 밝게" hint="어두운 테마에서도 상대에게 보여 주는 카드는 흰 종이처럼 보여요" />
              <Toggle checked={s.contrast === 'high'} onChange={(v) => set({ contrast: v ? 'high' : 'normal' })} icon={<CircleHalf size={22} />} label="고대비" hint="선을 굵게, 흐린 글자를 진하게 바꿔요" />
            </div>
          </section>

          {changed && (
            <button type="button" className={m.linkBtn} onClick={() => set(DEFAULTS)}>처음 설정으로 되돌리기</button>
          )}

          <section className={`${m.section} ${css.previewPhone}`} aria-labelledby="preview-title">
            <div className={m.sectionHead}><h2 id="preview-title">미리 보기</h2></div>
            <SettingsPreview />
          </section>
        </div>

        <aside className={`${m.sticky} ${css.previewWide}`} aria-label="미리 보기">
          <SettingsPreview />
        </aside>
      </div>
    </div>
  );
}
