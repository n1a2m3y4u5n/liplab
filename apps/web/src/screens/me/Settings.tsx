import { m as motion } from 'motion/react';
import { SettingsPreview } from '../../components/me/SettingsPreview';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { settingsStore, useSettings, type Settings as S } from '../../state/settings';
import { sessionPrefs } from '../../session/prefs';
import m from './me.module.css';
import css from './Settings.module.css';

const SCALES: S['textScale'][] = [1, 1.125, 1.25, 1.5];
const pct = (s: number) => Math.round(s * 100);
/** what '처음 설정으로 되돌리기' restores (the app has one light look, decision 2026-12-09: no theme choice here) */
const DEFAULTS: Omit<S, 'theme'> = { textScale: 1, motion: 'system', contrast: 'normal', haptics: true, bigButtons: false, simple: false };

const set = (patch: Partial<S>) => settingsStore.set(patch);

/**
 * 켜고 끄는 줄은 이름 한 줄 + 오른쪽 켬/끔(결정 0020-4: 굵은 이름 뒤에 회색 설명을 잇지 않는다, 2026-12-09).
 * 무엇이 바뀌는지는 오른쪽 미리 보기가 보여 주고, 설명은 화면 읽기 프로그램에만 이어 읽힌다.
 */
const L = ({ name, hint }: { name: string; hint: string }) => <>{name}<span className="visually-hidden">: {hint}</span></>;

/**
 * 보기 설정(결정 0020): 왼쪽 = 글자 크기(네 칸, 칸마다 실제 크기의 '가') + 편하게 보기(켜고 끄는 줄 다섯),
 * 오른쪽 = 연습 문항과 같은 모양의 미리 보기(보라 회색 면). 바꾸면 바로 앱 전체에 적용된다.
 */
export function Settings() {
  const calm = useCalm();
  const s = useSettings((x) => x);
  const numberKeys = sessionPrefs.use((p) => p.numberKeys);
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const changed = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).some((k) => s[k] !== DEFAULTS[k]);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="보기 설정" />
      <p className={m.lead}>바꾸면 바로 앱 전체에 적용돼요. 언제나 무료예요.</p>

      <div className={m.grid}>
        <div className={m.col}>
          <motion.section className={m.section} aria-labelledby="size-title" {...enter(0, calm)}>
            <div className={m.head}>
              <h2 id="size-title" className={m.h2}>글자 크기</h2>
              <span className={m.headVal}>지금 <b className="num">{pct(s.textScale)}%</b></span>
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
          </motion.section>

          <motion.section className={m.section} aria-labelledby="comfort-title" {...enter(1, calm)}>
            <h2 id="comfort-title" className={m.h2}>편하게 보기</h2>
            <div className={m.switches}>
              <Toggle checked={s.simple} onChange={(v) => set({ simple: v })} label={<L name="필요한 것만 보기" hint="화면마다 꼭 필요한 것만 남기고 크게 보여 줘요" />} />
              <Toggle checked={s.bigButtons} onChange={(v) => set({ bigButtons: v })} label={<L name="큰 단추" hint="누르는 곳을 한 단계 크게 해요" />} />
              <Toggle checked={s.motion === 'reduced'} onChange={(v) => set({ motion: v ? 'reduced' : 'system' })} label={<L name="움직임 적게" hint="미끄러지는 움직임을 잔잔한 바뀜으로 바꿔요" />} />
              <Toggle checked={s.haptics} onChange={(v) => set({ haptics: v })} label={<L name="진동으로도 알리기" hint={canVibrate ? '맞았을 때와 다시 할 때 진동으로도 알려 줘요' : '휴대폰 앱에서 맞았을 때와 다시 할 때 진동으로도 알려 줘요'} />} />
              <Toggle checked={s.contrast === 'high'} onChange={(v) => set({ contrast: v ? 'high' : 'normal' })} label={<L name="글씨·선 진하게" hint="선을 굵게, 흐린 글자를 진하게 해요" />} />
              {/* 연습 화면의 숫자 키 단축(1·2·3)을 여기서도 끈다(접근성 2차 채점: WCAG 2.1.4, 음성 입력·스위치 사용자) */}
              <Toggle checked={numberKeys} onChange={(v) => sessionPrefs.set({ numberKeys: v })} label={<L name="숫자 키로 답 고르기" hint="듣기 연습에서 1·2·3 키로 보기를 골라요. 음성 입력을 쓰면 끄세요" />} />
            </div>
            {changed && (
              <div className={m.actions}>
                <button type="button" className={m.btn} onClick={() => set(DEFAULTS)}>처음 설정으로 되돌리기</button>
              </div>
            )}
          </motion.section>
        </div>

        <motion.section className={`${m.col} ${css.preview}`} aria-labelledby="preview-title" {...enter(2, calm)}>
          <h2 id="preview-title" className="visually-hidden">미리 보기</h2>
          <SettingsPreview />
        </motion.section>
      </div>
    </div>
  );
}
