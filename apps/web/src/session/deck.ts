import { hasClip, voicesFor, type ClipVoice as Voice } from '../audio/clips';
import { hearingPrior, type HearingModel } from '../hearing/audibility';
import { coreChooser, familyIn, LEARNER_DEFAULT, type CoreTune, type ItemPrior } from '../listen/learner';
import { phonemeMastery, targetPhoneme, type SessionLog } from '../state/practice';
import { LADDER, WARM_START, type Plan, type PlanItem, type Segment } from './plan';

/** Deck building lives apart from the plan so the clip index only loads with the session screen. */
export { clipUrl, voicesFor } from '../audio/clips';

/** mulberry32 — the same day and history give the same deck, so a reload doesn't reshuffle mid-practice. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 학습자가 고른 목소리(인공와우 사용자 3차 채점 4번): 번갈아(기본, 녹음된 목소리를 고르게 돌림)·여성만·남성만.
 * 덱을 만들 때 정한다. 재생할 때 바꾸면 결과 기록(outcome.voice)이 실제로 들은 목소리와 어긋난다.
 */
export type VoicePref = 'mix' | 'f' | 'm';
export const VOICE_PREFS: readonly VoicePref[] = ['mix', 'f', 'm'];
export const voiceFits = (v: Voice, pref: VoicePref) => pref === 'mix' || v.startsWith(pref);
/** `vs` 가운데 선호에 맞는 목소리. 하나도 없으면(그 음절에 그 성별 녹음이 없으면) 있는 목소리 전부로 되돌린다 */
export function preferred(vs: readonly Voice[], pref: VoicePref): Voice[] {
  const fit = vs.filter((v) => voiceFits(v, pref));
  return fit.length ? fit : [...vs];
}

/**
 * 놓친 문항을 소리만으로 다시 들을 때의 목소리(02-learning-design §4.4 '다른 목소리로'). 고른 성별 안에서 처음 들은
 * 목소리(`heard`)와 다른 것을 먼저 찾고, 그 성별 녹음이 하나뿐이면 같은 목소리로, 그 성별 녹음이 없을 때만 다른 성별로 간다.
 * `proposed`는 연습 진행(useSession)이 고른 다른 목소리: 선호에 맞고 처음 들은 목소리와 다르면 그대로 쓴다.
 */
export function retestVoice(answer: string, pref: VoicePref, proposed: Voice, heard: Voice | undefined): Voice {
  const vs = voicesFor(answer);
  if (proposed !== heard && voiceFits(proposed, pref) && vs.includes(proposed)) return proposed;
  return vs.find((v) => v !== heard && voiceFits(v, pref)) ?? vs.find((v) => voiceFits(v, pref)) ?? vs.find((v) => v !== heard) ?? proposed;
}

/**
 * `model`: choose the core items with the learner model (listen/learner) instead of at random (default
 * `LEARNER_DEFAULT.core`); `prior`: the model's per-item hook (default: the plan's audiogram, `ladderHearingPrior`);
 * `tune`: the simulator's ablations only. `voice`: 학습자가 고른 목소리(기본 번갈아). 목소리 고르기는 난수를 쓰지 않아서,
 * 같은 시드면 선호만 바꿔도 문항·보기·순서는 그대로이고 목소리만 바뀐다(연습 중에 바꿀 때 남은 문항을 이렇게 다시 만든다).
 */
export type DeckOpts = { model?: boolean; prior?: ItemPrior; tune?: Partial<CoreTune>; voice?: VoicePref };

/**
 * The audiogram as the learner model's starting prior: which ladder items are harder or easier to tell apart by ear
 * for this listener than the ladder's average (hearing/audibility `hearingPrior`, ±1 logit at most). Centred on the
 * whole ladder, so it never says how good the learner is overall (that comes from their own answers); it does say
 * that, for a high-frequency loss, ㅅ·ㅈ·ㅊ will start harder than the vowels. Option sets outside the ladder get 0.
 * Undefined without a model (no audiogram, a cochlear implant, too few points), and then nothing changes.
 */
export function ladderHearingPrior(m: HearingModel | null | undefined): ItemPrior | undefined {
  if (!m) return undefined;
  const hp = hearingPrior(m, LADDER.flatMap((s) => s.sets));
  return (answer, options) => (familyIn(LADDER, options) === 'other' ? 0 : hp(answer, options));
}

/**
 * 보기 수 올리기(02-learning-design §4.1 '보기 수 2 → 3 → 4'): a two-option core card whose sounds are both familiar
 * is played as the step's three-option set that holds it (사/자 → 사/자/차), so a known pair is checked with a lower
 * guessing floor (1/3, not 1/2). Only sets the step already has (every syllable recorded); review pairs stay pairs.
 */
export function widerSet(set: readonly string[], stepSets: readonly (readonly string[])[], familiar: ReadonlySet<string>): string[] | null {
  if (set.length !== 2) return null;
  if (!set.every((a) => familiar.has(targetPhoneme(a, [...set]) ?? ''))) return null;
  const wide = stepSets.find((w) => w.length === 3 && set.every((a) => w.includes(a)));
  return wide ? [...wide] : null;
}

/** 보기 from개에서 맞힐 확률을 보기 to개로 옮긴다: 아는 몫 k는 그대로 두고 찍어 맞힐 바닥 g만 바꾼다(P = g + (1 − g)·k) */
export const refloor = (p: number, from: number, to: number) => {
  const g0 = 1 / from;
  const g1 = 1 / to;
  const k = Math.min(1, Math.max(0, (p - g0) / (1 - g0)));
  return g1 + (1 - g1) * k;
};

/**
 * What the history implies for the day (step, due review pairs, noise) already lives in `plan`. With the learner model
 * on, the history also decides which of the step's items the core plays (near the target band, no long hard runs).
 */
export function buildDeck(plan: Plan, history: SessionLog[], seed: number, o: DeckOpts = {}): PlanItem[] {
  const r = rng(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const step = plan.step;
  // 몸풀기·마무리: 이미 아는 대비, 없으면 가장 큰 대비(plan.warm, session/plan warmSets). 아직 익히지 않은 앞 단계는
  // 쓰지 않는다(언어재활사 2차 채점: 몸풀기가 익히지 않은 수/소였다)
  const easy = (plan.warm ?? WARM_START).filter((set) => set.every(hasClip));
  const warmPool = easy.length ? easy : WARM_START;
  const mastery = phonemeMastery(history);
  const known = new Set(Object.entries(mastery).filter(([, m]) => m.state === 'familiar').map(([id]) => id));
  // due FSRS pairs (plan.reviewPairs), most urgent first; only pairs both of whose syllables were recorded
  const reviewSets = plan.reviewPairs.filter(([a, b]) => hasClip(a) && hasClip(b)).slice(0, 4).map((p) => [...p]);
  // review slots without a recorded pair fall back to the core, so they are the chooser's too
  const slots = plan.counts.core + (reviewSets.length ? 0 : plan.counts.review);
  const model = (o.model ?? LEARNER_DEFAULT.core)
    ? coreChooser({ sets: step.sets, ladder: LADDER, history, familiar: plan.familiar, slots, snr: plan.noise?.start, prior: o.prior ?? ladderHearingPrior(plan.hearingModel), tune: o.tune })
    : null;
  const voiceUse = new Map<Voice, number>();

  const out: PlanItem[] = [];
  let last = '';
  const push = (seg: Segment, sets: string[][], contrast: string) => {
    const chosen = seg === 'core' && model ? model.next(last, r) : null;
    const drawn = chosen?.set ?? pick(sets);
    const set = (seg === 'core' && widerSet(drawn, step.sets, known)) || drawn;
    let answer = chosen?.answer ?? pick(set);
    if (answer === last && set.length > 1) answer = set[(set.indexOf(answer) + 1) % set.length]!;
    last = answer;
    // rotate talkers so mastery sees at least two voices; only voices that recorded this syllable. An upkeep card
    // (the model checking a familiar sound) takes the talker that sound was heard in least, when it recorded it.
    // 여성만·남성만을 고르면 그 성별 안에서 돌리고, 그 음절에 그 성별 녹음이 없을 때만 있는 목소리로 되돌린다.
    const vs = preferred(voicesFor(answer), o.voice ?? 'mix');
    const held = chosen?.check && answer === chosen.answer ? chosen.voices?.find((v) => vs.includes(v as Voice)) : undefined;
    const voice = (held as Voice | undefined) ?? [...vs].sort((a, b) => (voiceUse.get(a) ?? 0) - (voiceUse.get(b) ?? 0))[0] ?? 'f1';
    voiceUse.set(voice, (voiceUse.get(voice) ?? 0) + 1);
    const options = [...set].sort(() => r() - 0.5);
    // 모델의 P는 뽑은 묶음 기준이다. 보기를 늘리면 같은 '안다' 몫이 더 낮은 찍기 바닥 위에 선다
    const p = chosen?.p === undefined ? {} : { p: set === drawn ? chosen.p : refloor(chosen.p, drawn.length, set.length) };
    out.push({ key: `t${out.length}`, answer, options, voice, seg, contrast, noisy: !!plan.noise && (seg === 'core' || seg === 'review'), ...p });
  };

  for (let i = 0; i < plan.counts.warm; i++) push('warm', warmPool, step.focus);
  // review items are spread through the core so the mix stays varied
  const core: Segment[] = [...Array(plan.counts.core).fill('core'), ...Array(plan.counts.review).fill('review')];
  for (let i = core.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [core[i], core[j]] = [core[j]!, core[i]!];
  }
  for (const seg of core) {
    if (seg === 'review' && reviewSets.length) push('review', reviewSets, step.focus);
    else push('core', step.sets, step.focus);
  }
  for (let i = 0; i < plan.counts.close; i++) push('close', warmPool, step.focus);
  return out;
}

/** Stable per-day seed that changes after each finished session. */
export const deckSeed = (now: number, sessions: SessionLog[]) => {
  const d = new Date(now);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() + sessions.length * 7919;
};
