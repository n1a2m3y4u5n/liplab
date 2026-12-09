import { m as motion } from 'motion/react';
import { SettingsPreview } from '../../components/me/SettingsPreview';
import { PageHead } from '../../components/ui/PageHead';
import { Segmented } from '../../components/ui/Segmented';
import { Toggle } from '../../components/ui/Toggle';
import { enter, useCalm } from '../../components/ui/useCalm';
import { settingsStore, useSettings, type Settings as S } from '../../state/settings';
import { profileStore, useProfile, type ListenRoute } from '../../state/profile';
import { NOISE_LINE, NOISE_PICKS, RATE_PICKS, VOICE_PICKS, sessionPrefs, soundPrefs, type RatePref } from '../../session/prefs';
import type { VoicePref } from '../../session/deck';
import type { NoisePref } from '../../session/heard';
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

/** 빠르기 칸: 연습 화면과 같은 이름과 배수 */
const RATES = RATE_PICKS.map((r) => ({
  value: r.value,
  label: r.value === 1 ? r.label : <span>{r.label} <span className="num">{r.times}</span>배</span>,
  aria: `${r.label} ${r.times}배`,
}));

/**
 * 기기로 바로 듣기(블루투스): 소리 체크의 '듣는 방법'(profile.check.route, Calibrate의 'ci-stream'·'ha-stream')과 같은 값을
 * 켜고 끈다. 인공와우(양이·바이모달 포함)면 인공와우, 보청기면 보청기 줄을 보인다. 기기 없음이면 줄이 없다.
 * 끄면 켜기 전의 듣는 방법으로 되돌린다(sessionPrefs `routeBefore`, 모르면 비워서 다음 소리 체크가 다시 묻는다).
 */
const STREAM: Record<'ci-stream' | 'ha-stream', { name: string; hint: string }> = {
  'ci-stream': { name: '인공와우로 바로 연결(블루투스)', hint: '소리 체크의 듣는 방법과 같아요. 기기의 잡음 줄이기가 말소리를 바꿀 수 있어 소음 속 숫자는 참고로만 봐요' },
  'ha-stream': { name: '보청기로 바로 연결(블루투스)', hint: '소리 체크의 듣는 방법과 같아요. 기기의 잡음 줄이기가 말소리를 바꿀 수 있어 소음 속 숫자는 참고로만 봐요' },
};
function streamFor(device: string | null, route: ListenRoute | null): 'ci-stream' | 'ha-stream' | null {
  if (route === 'ci-stream' || route === 'ha-stream') return route;
  if (device === 'none') return null;
  return device?.startsWith('ha') ? 'ha-stream' : 'ci-stream';
}
function setStream(stream: 'ci-stream' | 'ha-stream', on: boolean) {
  const now = profileStore.get().check.route;
  if (on) {
    if (now !== 'ci-stream' && now !== 'ha-stream') sessionPrefs.set({ routeBefore: now });
    profileStore.set((p) => ({ check: { ...p.check, route: stream } }));
  } else {
    profileStore.set((p) => ({ check: { ...p.check, route: sessionPrefs.get().routeBefore } }));
  }
}

/**
 * 보기 설정(결정 0020): 글자 크기(네 칸, 칸마다 실제 크기의 '가') → 미리 보기 → 편하게 보기(켜고 끄는 줄) → 소리.
 * 휴대폰은 이 순서 그대로 한 줄: 미리 보기를 스위치 위로 올려, 켜는 순간 바뀌는 것이 눈앞에 보이게 한다
 * (사용성 3차 채점 1번: 스위치 목록 아래 멀리 있어 바뀌는 것을 못 봤다). PC는 왼쪽 글자 크기·스위치, 오른쪽 미리 보기,
 * 그 아래 두 칸을 가로지르는 '소리'(인공와우 사용자 3차 채점 4번: 듣기 연습의 기본 목소리·잡음·빠르기와 바로 연결).
 */
export function Settings() {
  const calm = useCalm();
  const s = useSettings((x) => x);
  const numberKeys = sessionPrefs.use((p) => p.numberKeys);
  const sound = sessionPrefs.use((p) => p);
  const { voice, noise, rate } = soundPrefs(sound);
  const device = useProfile((p) => p.device);
  const route = useProfile((p) => p.check.route ?? null);
  const stream = streamFor(device, route);
  const canVibrate = typeof navigator !== 'undefined' && 'vibrate' in navigator;
  const changed = (Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]).some((k) => s[k] !== DEFAULTS[k]);

  return (
    <div className={m.page}>
      <PageHead back={{ to: '/me', label: '나' }} title="보기 설정" />
      <p className={m.lead}>바꾸면 바로 앱 전체에 적용돼요. 언제나 무료예요.</p>

      <div className={css.layout}>
        <motion.section className={`${m.section} ${css.size}`} aria-labelledby="size-title" {...enter(0, calm)}>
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

        <motion.section className={css.preview} aria-labelledby="preview-title" {...enter(1, calm)}>
          <h2 id="preview-title" className="visually-hidden">미리 보기</h2>
          <SettingsPreview />
        </motion.section>

        <motion.section className={`${m.section} ${css.comfort}`} aria-labelledby="comfort-title" {...enter(2, calm)}>
          <h2 id="comfort-title" className={m.h2}>편하게 보기</h2>
          <div className={m.switches}>
            <Toggle checked={s.simple} onChange={(v) => set({ simple: v })} label={<L name="꼭 필요한 것만 남기기" hint="화면마다 꼭 필요한 것만 남기고 크게 보여 줘요" />} />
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

        {/* 소리: 듣기 연습을 열 때의 목소리·잡음·빠르기. 연습 화면 재생판 칩에서 그 연습만 바꿀 수 있다 */}
        <motion.section className={`${m.section} ${css.sound}`} aria-labelledby="sound-title" {...enter(3, calm)}>
          <h2 id="sound-title" className={m.h2}>소리</h2>
          <p className={m.note}>듣기 연습을 이 소리로 시작해요. 연습 중에도 바꿔요.</p>
          <div className={css.soundGrid}>
            <div className={css.field}>
              <span className={m.label} aria-hidden>기본 목소리</span>
              <Segmented<VoicePref> label="기본 목소리" value={voice} options={VOICE_PICKS} onChange={(v) => sessionPrefs.set({ voice: v })} />
            </div>
            <div className={css.field}>
              <span className={m.label} aria-hidden>기본 잡음</span>
              <Segmented<NoisePref> label="기본 잡음" value={noise} options={NOISE_PICKS} onChange={(v) => sessionPrefs.set({ noise: v })} />
              <p className={css.line}>{NOISE_LINE[noise]}</p>
            </div>
            <div className={css.field}>
              <span className={m.label} aria-hidden>기본 빠르기</span>
              <Segmented<RatePref> label="기본 빠르기" value={rate} options={RATES} onChange={(v) => sessionPrefs.set({ rate: v })} />
            </div>
            {stream && (
              <div className={`${m.switches} ${css.stream}`}>
                <Toggle checked={route === stream} onChange={(v) => setStream(stream, v)} label={<L name={STREAM[stream].name} hint={STREAM[stream].hint} />} />
              </div>
            )}
          </div>
        </motion.section>
      </div>
    </div>
  );
}
