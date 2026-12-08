import type { PickItem, SoundStep } from './bank';

/**
 * L0 생활 소리: the item bank. Every sound is made on the device (listen/synth.ts, '기계로 만든 소리'), so this unit
 * needs no recordings and opens in every build. Pure data here; the generators load lazily with the practice screen.
 *
 * Levels are relative to the app's own sounds (the active level every generated sound and clip is set to), never
 * to the ear: the same item is louder or quieter with the device volume, so 있음·없음 is practice, not a hearing test.
 */
export type SoundId = 'doorbell' | 'phone' | 'microwave' | 'alarm' | 'kettle' | 'boil' | 'knock' | 'horn';
export type LingId = 'a' | 'i' | 'u' | 'm' | 'sh' | 's';

/** What to make. `gainDb` is relative to the nominal level; `window` places the sound inside a fixed stretch (있음·없음). */
export type SynthSpec =
  | { type: 'sound'; sound: SoundId; seed: number; gainDb?: number; window?: number }
  | { type: 'beeps'; n: number; hz: number; long?: boolean; seed: number }
  | { type: 'knocks'; n: number; seed: number }
  | { type: 'ling'; ling: LingId; voice: 'low' | 'high'; seed: number }
  | { type: 'silence'; seconds: number };

type SoundDef = { key: string; group: 'ring' | 'beep' | 'noise'; cue: string };

/** Per sound: its answer key (pick.ts PICK), the family it is most confused within, and what to listen for. */
export const SOUND_DEFS: Record<SoundId, SoundDef> = {
  doorbell: { key: '초인종', group: 'ring', cue: '맑은 음 두 개가 높은 데서 낮은 데로 내려가요.' },
  phone: { key: '전화벨', group: 'ring', cue: '높은 소리가 빠르게 떨리면서 두 번 울려요.' },
  microwave: { key: '레인지', group: 'ring', cue: '맑은 음 하나가 한 번 울리고 길게 사라져요.' },
  alarm: { key: '알람', group: 'beep', cue: '짧고 높은 삐 소리가 네 번씩 묶여서 나와요.' },
  kettle: { key: '주전자', group: 'beep', cue: '높은 소리 하나가 점점 커지면서 끊기지 않고 이어져요.' },
  boil: { key: '물끓음', group: 'noise', cue: '작은 방울 소리가 고르지 않게 계속 나요.' },
  knock: { key: '노크', group: 'noise', cue: '낮고 짧은 소리가 같은 간격으로 세 번 나요.' },
  horn: { key: '경적', group: 'noise', cue: '굵고 큰 소리가 두 번 끊어서 나요.' },
};
export const SOUND_IDS = Object.keys(SOUND_DEFS) as SoundId[];
export const soundOfKey = (key: string): SoundId | undefined => SOUND_IDS.find((s) => SOUND_DEFS[s].key === key);

/** 있음·없음: how much quieter than the app's usual level, in words. */
export const QUIET: Record<number, string> = { [-20]: '작게', [-30]: '아주 작게' };
export const DETECT_WINDOW = 3.2;

const COUNT_KEYS = ['한번', '두번', '세번', '네번'];
const LENGTH_KEYS = ['짧게', '길게'];

const item = (step: SoundStep, id: string, ask: string, spec: SynthSpec, answer: string, more: Partial<PickItem>): PickItem => ({
  kind: 'pick', id, step, topic: '', ask, src: { kind: 'synth', spec }, answer, pool: [answer], show: 2, ...more,
});

function detect(): PickItem[] {
  const ask = '소리가 있었나요?';
  const base = { pool: ['있음', '없음'], show: 2, ordered: true };
  const out: PickItem[] = [];
  // four everyday sounds at two quiet levels, each at its own moment inside the same 3.2 s window
  (['doorbell', 'knock', 'alarm', 'boil'] as const).forEach((sound, k) => {
    for (const gainDb of [-20, -30]) {
      out.push(item('detect', `d-${sound}${-gainDb}`, ask, { type: 'sound', sound, seed: 11 + k * 2 + (gainDb === -30 ? 1 : 0), gainDb, window: DETECT_WINDOW }, '있음', { ...base, said: QUIET[gainDb] }));
    }
  });
  // and as many quiet windows as a third of the deck: nothing at all is played in them
  for (let k = 1; k <= 4; k++) out.push(item('detect', `d-none${k}`, ask, { type: 'silence', seconds: DETECT_WINDOW }, '없음', base));
  return out;
}

function identify(): PickItem[] {
  return SOUND_IDS.flatMap((sound) =>
    [1, 2].map((v) => {
      const def = SOUND_DEFS[sound];
      const near = SOUND_IDS.filter((x) => x !== sound && SOUND_DEFS[x].group === def.group).map((x) => SOUND_DEFS[x].key);
      return item('identify', `i-${sound}${v}`, '무슨 소리였나요?', { type: 'sound', sound, seed: v }, def.key, {
        pool: SOUND_IDS.map((x) => SOUND_DEFS[x].key),
        near,
        show: 3,
      });
    }),
  );
}

function count(): PickItem[] {
  const beeps = [1, 2, 3, 4].map((n) => item('count', `c-beep${n}`, '삐 소리가 몇 번 났나요?', { type: 'beeps', n, hz: 1000, seed: n }, COUNT_KEYS[n - 1]!, { pool: COUNT_KEYS, show: 4, ordered: true }));
  const knocks = [1, 2, 3, 4].map((n) => item('count', `c-knock${n}`, '문을 몇 번 두드렸나요?', { type: 'knocks', n, seed: 20 + n }, COUNT_KEYS[n - 1]!, { pool: COUNT_KEYS, show: 4, ordered: true }));
  const lengths = ([[600, false], [600, true], [1200, false], [1200, true]] as const).map(([hz, long]) =>
    item('count', `c-${long ? 'long' : 'short'}${hz}`, '길게 울렸나요, 짧게 울렸나요?', { type: 'beeps', n: 1, hz, long, seed: hz }, long ? '길게' : '짧게', { pool: LENGTH_KEYS, show: 2, ordered: true }),
  );
  return [...beeps, ...knocks, ...lengths];
}

export const SOUND_ITEMS: PickItem[] = [...detect(), ...identify(), ...count()];
