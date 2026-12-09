import { clipRef, voicesFor } from '../audio/clips';
import { load } from '../audio/engine';
import { activeRms } from '../audio/mix';
import { NOMINAL, setLevel } from '../listen/dsp';
import { hash, rng, shuffle } from '../listen/rand';
import { babble, BABBLE, inBabble, telephone } from '../listen/rooms';
import type { SessionLog, Voice } from '../state/practice';
import type { WithUnsure } from './unsure';

/**
 * 듣기 연습에서 무엇과 함께 듣는지(인공와우 사용자 3차 채점 4번: '내가 실제로 힘든 건 회의실과 카페의 웅성거림').
 *
 * 학습자가 고르는 잡음(`NoisePref`):
 * - 자동(기본): 지금처럼 계획(session/plan `noise`)이 정한다. 잡음 단계의 본 연습·복습 문항에만 기기에서 만든 ‘쉬’
 *   잡음(말소리 모양 잡음)을 적응형 크기로 깐다.
 * - 조용: 예전 '잡음 끄기'. 잡음 없이 듣고, 잡음 크기 추적은 움직이지 않는다.
 * - 웅성거림: ‘쉬’ 대신 사람 웅성거림(listen/rooms `babble`·`inBabble`). 잡음이 깔리는 문항(item.noisy)에만. 바탕은 이
 *   연습 덱의 다른 음절 녹음을, 지금 문항과 다른 목소리 셋 이상으로 섞어 만든다(지어낸 소리 없음). 모자라면 ‘쉬’로 되돌린다.
 * - 전화: 모든 문항을 전화 음질로(listen/rooms `telephone`: 300~3400Hz, 압축, 8비트 μ-law). 잡음은 깔지 않는다.
 *
 * 기록(결과 기록과 적응형 추적을 어긋나지 않게):
 * - 연습 기록의 `snr`(trial.snr)은 ‘쉬’ 잡음 추적 전용이다. session/plan `snrTrack`이 다음 연습의 시작 크기를 이 값으로
 *   다시 세우므로, 다른 잡음에서 들은 결과가 섞이면 ‘쉬’ 문턱이 틀어진다. 그래서 웅성거림·전화로 들은 문항은 `snr`을
 *   남기지 않고, 연습 중 ‘쉬’ 추적(snrRef)도 움직이지 않는다.
 * - 웅성거림은 이 연습 안에서만 따로 추적한다(‘쉬’의 지금 크기에서 시작해 같은 규칙으로 움직인다).
 * - 대신 세션 곁에 이 기기에만 남는 표(`heard`)로 어느 문항을 웅성거림(그 크기)·전화로 들었는지 남긴다('모르겠어요'의
 *   `unsure`, 쉬어 가기의 `pausedAt`과 같은 방식, sync `toWire`가 보내지 않는다).
 */
export type NoisePref = 'auto' | 'quiet' | 'babble' | 'phone';
export const NOISE_PREFS: readonly NoisePref[] = ['auto', 'quiet', 'babble', 'phone'];
/** 한 문항이 실제로 무엇과 함께 들리는지 */
export type Room = 'quiet' | 'ssn' | 'babble' | 'phone';

export function roomFor(pref: NoisePref, planNoise: boolean, noisy: boolean): Room {
  if (pref === 'phone') return 'phone';
  if (!planNoise || !noisy || pref === 'quiet') return 'quiet';
  return pref === 'babble' ? 'babble' : 'ssn';
}

/** 고른 잡음이 지금 문항에서 뜻대로 되지 않을 때, 무엇을 하는지 한 줄(없으면 null) */
export function roomNote(pref: NoisePref, planNoise: boolean, noisy: boolean): string | null {
  if (pref === 'phone') return planNoise ? '전화 음질로 들어요. 잡음 크기는 그대로 둬요' : '모든 문항을 전화 음질로 들어요';
  if (pref === 'quiet') return planNoise ? '잡음 없이 들어요. 잡음 크기는 그대로 둬요' : null;
  if (pref === 'babble') return !planNoise ? '웅성거림은 잡음 속 연습에서만 깔려요' : !noisy ? '웅성거림은 본 연습·복습 문항에 깔려요' : null;
  return null;
}
export const BABBLE_SHORT = '웅성거림을 만들 녹음이 모자라 ‘쉬’ 잡음으로 들어요';

// ---- 세션 곁 기록(이 기기에만) ---------------------------------------------------------------------------------------

/** `at`: 그 답의 시각(trials·unsure의 `at`과 같다). `snr`: 웅성거림 크기(말소리 − 웅성거림, 데시벨) */
export type HeardTag = { at: number; room: 'babble' | 'phone'; snr?: number };
export type WithHeard = WithUnsure & { heard?: HeardTag[] };

/** 한 연습에서 웅성거림·전화로 들은 답(이 기기에만, 서버에서 되살린 기록에는 없다) */
export const heardOf = (s: SessionLog): HeardTag[] => {
  const h = (s as WithHeard).heard;
  return Array.isArray(h) ? h.filter((x) => x && typeof x.at === 'number' && (x.room === 'babble' || x.room === 'phone')) : [];
};

// ---- 웅성거림 바탕 ---------------------------------------------------------------------------------------------------

export const ALL_VOICES: readonly Voice[] = ['f1', 'm1', 'f2', 'm2', 'm3'];
/** 바탕을 만들 최소 조건: 지금 문항과 다른 목소리 셋 이상, 목소리마다 다른 음절 둘 이상 */
export const BED = { minVoices: 3, minSyllables: 2, perTalker: 6, streams: BABBLE.talkers } as const;

export type Talk = { text: string; voice: Voice };

/**
 * 웅성거림 한 사람 몫(녹음 묶음)들. 음절은 덱에 나오는 음절 가운데 지금 문항의 보기가 아닌 것(바탕에서 보기 소리가 들려
 * 답을 헷갈리게 하지 않게), 목소리는 지금 문항의 목소리가 아닌 것. 조건이 안 되면 null(‘쉬’로 되돌린다).
 */
export function babbleTalkers(
  deck: readonly { answer: string; options: readonly string[] }[],
  item: { options: readonly string[]; voice: Voice },
  voicesOf: (text: string) => readonly Voice[],
  seed: number,
): Talk[][] | null {
  const r = rng(seed);
  const pool = [...new Set(deck.flatMap((d) => [d.answer, ...d.options]))].filter((t) => !item.options.includes(t));
  const byVoice = ALL_VOICES.filter((v) => v !== item.voice)
    .map((v) => ({ v, texts: pool.filter((t) => voicesOf(t).includes(v)) }))
    .filter((x) => x.texts.length >= BED.minSyllables);
  if (byVoice.length < BED.minVoices) return null;
  // 목소리마다 한 사람씩, 모자라면 같은 목소리가 다른 순서로 한 번 더(BABBLE.talkers명까지)
  const out: Talk[][] = [];
  for (let k = 0; k < Math.max(BED.streams, byVoice.length); k++) {
    const { v, texts } = byVoice[k % byVoice.length]!;
    out.push(shuffle(texts, r).slice(0, BED.perTalker).map((text) => ({ text, voice: v })));
  }
  return out;
}

/** 한 사람이 음절을 이어 말하듯: 녹음을 60~160ms 쉼을 두고 잇는다 */
export function joinTalk(parts: readonly Float32Array[], sr: number, r: () => number): Float32Array {
  const gaps = parts.map(() => Math.round((0.06 + r() * 0.1) * sr));
  const out = new Float32Array(parts.reduce((n, p, i) => n + p.length + gaps[i]!, 0));
  let at = 0;
  parts.forEach((p, i) => {
    out.set(p, at);
    at += p.length + gaps[i]!;
  });
  return out;
}

/** 사람 몫마다 이은 소리로 고리 모양 웅성거림을 만든다(listen/rooms `babble`, RMS 0.1). 사람이 셋 미만이면 null */
export function bedFrom(talkers: readonly (readonly Float32Array[])[], sr: number, seed: number): Float32Array | null {
  const r = rng(seed ^ 0x9e3779b9);
  const lines = talkers.map((parts) => joinTalk(parts.filter((p) => p.length > 0), sr, r)).filter((x) => x.length > 0);
  if (lines.length < BED.minVoices) return null;
  return babble(lines, sr, BABBLE.seconds, seed);
}

// ---- 소리 바꾸기(말소리는 원래 녹음 크기로 되돌린다) -------------------------------------------------------------------

/** 처리한 소리(말소리 크기 NOMINAL)를 원래 녹음의 크기로 되돌리고 봉우리를 0.98 아래로 */
function backTo(out: Float32Array, x: Float32Array, sr: number, speechNow: number): Float32Array {
  const g = (activeRms(x, sr) || NOMINAL) / (speechNow || NOMINAL);
  let p = 0;
  for (let i = 0; i < out.length; i++) p = Math.max(p, Math.abs(out[i]! * g));
  const k = p > 0.98 ? (g * 0.98) / p : g;
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}

/** 전화 음질(잡음 없이). 크기는 원래 녹음과 같게 */
export function phoneLine(x: Float32Array, sr: number): Float32Array {
  const out = telephone(x, sr);
  return backTo(out, x, sr, activeRms(out, sr));
}

/**
 * 웅성거림 속 말소리(`snr` 데시벨), 막대 높이(env)와 웅성거림 바닥(floor). inBabble은 말소리를 NOMINAL로 맞춘 뒤 섞으므로,
 * 섞은 소리 전체에 그 맞춤의 반대 배율을 곱해 원래 녹음 크기로 되돌린다(‘쉬’ 잡음 문항과 같은 크기, 0 데시벨 아래에서
 * 말소리를 줄여 전체 크기를 지키는 것도 ‘쉬’와 같다).
 */
export function inCrowd(x: Float32Array, bed: Float32Array, sr: number, snr: number, seed: number, bins = 36) {
  const m = inBabble(x, bed, sr, snr, seed, bins);
  return { out: backTo(m.out, x, sr, activeRms(setLevel(Float32Array.from(x), sr), sr)), env: m.env, floor: m.floor };
}

// ---- 녹음 불러오기(연습 화면) ---------------------------------------------------------------------------------------

const beds = new Map<string, Promise<Float32Array | null>>();

/**
 * 지금 문항의 웅성거림 바탕(문항의 목소리·보기 묶음마다 한 번 만들어 둔다). 녹음은 audio/engine이 한 번만 받는다.
 * 사람이 모자라거나 녹음을 못 받으면 null.
 */
export function crowdFor(deck: readonly { answer: string; options: readonly string[] }[], item: { options: readonly string[]; voice: Voice }, sr: number): Promise<Float32Array | null> {
  const key = `${sr}|${item.voice}|${[...item.options].sort().join('/')}`;
  let p = beds.get(key);
  if (!p) {
    const seed = hash(key);
    const talk = babbleTalkers(deck, item, (t) => voicesFor(t), seed);
    p = !talk
      ? Promise.resolve(null)
      : Promise.all(talk.map((line) => Promise.all(line.map(async ({ text, voice }) => {
          const ref = clipRef(text, voice);
          return ref ? (await load(ref.url).catch(() => null))?.getChannelData(0) ?? null : null;
        })))).then((got) => bedFrom(got.map((line) => line.filter((x) => x !== null)), sr, seed));
    beds.set(key, p);
    p.catch(() => beds.delete(key));
  }
  return p;
}
