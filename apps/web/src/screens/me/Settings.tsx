import { SettingsPreview } from '../../components/me/SettingsPreview';
import { ChoiceList } from '../../components/ui/ChoiceList';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { Toggle } from '../../components/ui/Toggle';
import { settingsStore, useSettings, type Settings as S } from '../../state/settings';
import m from './me.module.css';
import css from './Settings.module.css';

const SCALES: S['textScale'][] = [1, 1.125, 1.25, 1.5];
type PresetKey = 'base' | 'large' | 'simple';
const pct = (s: number) => Math.round(s * 100);
const PRESETS: { key: PresetKey; label: string; hint: string; v: Pick<S, 'textScale' | 'bigButtons' | 'simple'> }[] = [
  { key: 'base', label: '기본', hint: '글자 100%', v: { textScale: 1, bigButtons: false, simple: false } },
  { key: 'large', label: '큰 글씨 + 큰 버튼', hint: '글자 125%, 버튼 크게', v: { textScale: 1.25, bigButtons: true, simple: false } },
  { key: 'simple', label: '필요한 것만 크게', hint: '필요한 것만, 큰 버튼, 글자 113%', v: { textScale: 1.125, bigButtons: true, simple: true } },
];
/** what '처음 설정으로 되돌리기' restores (the app has one light look, decision 2026-12-09: no theme choice here) */
const DEFAULTS: Omit<S, 'theme'> = { textScale: 1, motion: 'system', contrast: 'normal', haptics: true, bigButtons: false, simple: false };

const set = (patch: Partial<S>) => settingsStore.set(patch);

function PresetArt({ k }: { k: PresetKey }) {
  return <span className={css.presetArt} data-k={k} aria-hidden><i /><b /><b /></span>;
}

export function Settings() {
  const s = useSettings((x) => x);
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const preset = PRESETS.find((p) => p.v.textScale === s.textScale && p.v.bigButtons === s.bigButtons && p.v.simple === s.simple)?.key ?? null;
  const changed = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).some((k) => s[k] !== DEFAULTS[k]);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="보기 설정" lead="바꾸면 바로 앱 전체에 적용돼요. 언제나 무료예요." />

      <div className={`${m.cols} ${m.colsWide}`}>
        <div className={m.stack}>
          <section className={m.section} aria-labelledby="size-title">
            <div className={m.sectionHead}>
              <h2 id="size-title">크기</h2>
              <span className={`${m.meta} mono`}>글자 {pct(s.textScale)}%</span>
            </div>
            <ChoiceList<PresetKey>
              name="preset"
              legend="한 번에 맞추기"
              columns={1}
              look="lines"
              value={preset}
              onChange={(k) => set(PRESETS.find((p) => p.key === k)!.v)}
              choices={PRESETS.map((p) => ({ value: p.key, label: p.label, hint: p.hint, art: <PresetArt k={p.key} /> }))}
            />
            <div className={`${m.panel} ${m.panelPad} ${css.sizePanel}`}>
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
            </div>
          </section>

          <section className={m.section} aria-labelledby="comfort-title">
            <div className={m.sectionHead}><h2 id="comfort-title">편하게 보기</h2></div>
            <div className={m.panel}>
              <Toggle checked={s.simple} onChange={(v) => set({ simple: v })} label="필요한 것만 보기" hint="화면마다 꼭 필요한 것만 크게 보여 줘요" />
              <Toggle checked={s.bigButtons} onChange={(v) => set({ bigButtons: v })} label="큰 버튼" hint="누르는 곳을 한 단계 크게 해요" />
              <Toggle checked={s.motion === 'reduced'} onChange={(v) => set({ motion: v ? 'reduced' : 'system' })} label="움직임 적게" hint="미끄러지는 움직임을 잔잔한 바뀜으로 바꿔요" />
              <Toggle checked={s.haptics} onChange={(v) => set({ haptics: v })} label="진동" hint={canVibrate ? '맞음·다시를 진동으로도 알려 줘요' : '휴대폰 앱에서 맞음·다시를 진동으로도 알려 줘요'} />
              <Toggle checked={s.contrast === 'high'} onChange={(v) => set({ contrast: v ? 'high' : 'normal' })} label="고대비" hint="선을 굵게, 흐린 글자를 진하게 해요" />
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
