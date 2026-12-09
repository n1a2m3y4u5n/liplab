import { SettingsPreview } from '../../components/me/SettingsPreview';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { Toggle } from '../../components/ui/Toggle';
import { settingsStore, useSettings, type Settings as S } from '../../state/settings';
import m from './me.module.css';
import css from './Settings.module.css';

const SCALES: S['textScale'][] = [1, 1.125, 1.25, 1.5];
const pct = (s: number) => Math.round(s * 100);
/** what '처음 설정으로 되돌리기' restores (the app has one light look, decision 2026-12-09: no theme choice here) */
const DEFAULTS: Omit<S, 'theme'> = { textScale: 1, motion: 'system', contrast: 'normal', haptics: true, bigButtons: false, simple: false };

const set = (patch: Partial<S>) => settingsStore.set(patch);

/**
 * 보기 설정(결정 0017): 글자 크기는 고르는 길 하나(네 칸, 칸마다 실제 크기의 '가'). 한 번에 맞추기 묶음과 장식 눈금자는 걷었다.
 * 켜고 끄는 것은 '편하게 보기' 한 목록. 바꾼 결과는 연습 문항과 같은 모양의 미리 보기에서 바로 본다.
 */
export function Settings() {
  const s = useSettings((x) => x);
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const changed = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).some((k) => s[k] !== DEFAULTS[k]);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="보기 설정" lead="바꾸면 바로 앱 전체에 적용돼요. 언제나 무료예요." />

      <div className={`${m.cols} ${m.colsWide}`}>
        <div className={m.stack}>
          <section className={m.section} aria-labelledby="size-title">
            <div className={m.sectionHead}>
              <h2 id="size-title">글자 크기</h2>
              <span className={m.meta}>지금 <span className="num">{pct(s.textScale)}%</span></span>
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
                    <span className={`${css.pct} num`}>{pct(v)}%</span>
                  </span>
                ),
              }))}
            />
          </section>

          <section className={m.section} aria-labelledby="comfort-title">
            <div className={m.sectionHead}><h2 id="comfort-title">편하게 보기</h2></div>
            <div className={m.panel}>
              <Toggle checked={s.simple} onChange={(v) => set({ simple: v })} label="필요한 것만 보기" hint="화면마다 꼭 필요한 것만 남기고 크게 보여 줘요" />
              <Toggle checked={s.bigButtons} onChange={(v) => set({ bigButtons: v })} label="큰 버튼" hint="누르는 곳을 한 단계 크게 해요" />
              <Toggle checked={s.motion === 'reduced'} onChange={(v) => set({ motion: v ? 'reduced' : 'system' })} label="움직임 적게" hint="미끄러지는 움직임을 잔잔한 바뀜으로 바꿔요" />
              <Toggle checked={s.haptics} onChange={(v) => set({ haptics: v })} label="진동" hint={canVibrate ? '맞았을 때와 다시 할 때 진동으로도 알려 줘요' : '휴대폰 앱에서 맞았을 때와 다시 할 때 진동으로도 알려 줘요'} />
              <Toggle checked={s.contrast === 'high'} onChange={(v) => set({ contrast: v ? 'high' : 'normal' })} label="고대비" hint="선을 굵게, 흐린 글자를 진하게 해요" />
            </div>
            {changed && (
              <button type="button" className={m.linkBtn} onClick={() => set(DEFAULTS)}>처음 설정으로 되돌리기</button>
            )}
          </section>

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
