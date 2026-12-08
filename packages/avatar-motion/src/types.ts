/**
 * Shared types for the lip-motion engine. Everything here is plain data so a Track can be precomputed on the server,
 * sent as JSON (docs/01-strategy/07-ml-avatar.md 4.7: 5–20 KB per item) and evaluated on any client.
 */

/**
 * Articulatory parameters (07-ml-avatar 4.2), normalised and rig-agnostic. 0 is the relaxed neutral, 1 is the largest
 * value a speaking adult plausibly reaches. A rig profile (rig.ts) turns them into morph weights and bone angles.
 */
export const MOUTH_CHANNELS = [
  'jaw', // 턱 벌림 (jaw opening)
  'lipPart', // 입술 틈: lip separation beyond what the jaw gives (ㅍ release, ㅅ, small vowel gaps)
  'width', // 입술 폭: corner spread (ㅣ)
  'round', // 둥글림: small round aperture (ㅜ)
  'protrude', // 돌출: lips pushed forward (ㅗ)
  'philtrum', // 인중 늘림: upper lip lengthening (ㅜ)
  'upperLip', // 윗입술 올림 / 윗니 보임 (ㅣ, ㅅ)
  'closure', // 닫힘: lips sealed regardless of jaw (ㅁㅂㅍㅃ)
  'press', // 누름: lip compression strength during closure (ㅃ strong, ㅍ light, ㅁ relaxed)
  'tongueTip', // 혀끝 올림 (ㄴㄷㅌㄹ)
  'tongueBody', // 혀 몸통 올림 (ㄱㅋㅇ, high vowels)
] as const;
export type MouthChannel = (typeof MOUTH_CHANNELS)[number];

/** Secondary layers (07-ml-avatar 4.5). Upper face and head only; the lower face belongs to the visemes. */
export const LAYER_CHANNELS = [
  'blink', // 0..1 eyelid closure
  'gazeX', // degrees, + = eyes turn to the avatar's left (viewer's right)
  'gazeY', // degrees, + = up
  'headPitch', // degrees, + = nod down
  'headYaw', // degrees, + = turn to the avatar's left
  'headRoll', // degrees, + = tilt to the avatar's left
  'brow', // 0..1 brow raise
  'breath', // 0..1 chest expansion
  'smile', // 0..1 resting warmth; masked to 0 while speaking (lower face protected)
] as const;
export type LayerChannel = (typeof LAYER_CHANNELS)[number];

export const CHANNELS = [...MOUTH_CHANNELS, ...LAYER_CHANNELS] as const;
export type Channel = (typeof CHANNELS)[number];
export type Params = Record<Channel, number>;

/** Dominance groups: channels in one group share a dominance profile per phone class. */
export type ChannelGroup = 'jaw' | 'lips' | 'round' | 'seal' | 'tongue';
export const GROUP_OF: Record<MouthChannel, ChannelGroup> = {
  jaw: 'jaw',
  lipPart: 'lips',
  width: 'lips',
  upperLip: 'lips',
  round: 'round',
  protrude: 'round',
  philtrum: 'round',
  closure: 'seal',
  press: 'seal',
  tongueTip: 'tongue',
  tongueBody: 'tongue',
};

export type PhoneClass =
  | 'vowel'
  | 'glide'
  | 'bilabial'
  | 'alveolar'
  | 'sibilant'
  | 'affricate'
  | 'liquid'
  | 'velar'
  | 'glottal'
  | 'aspiration'
  | 'pause'
  | 'longpause'
  | 'rest'
  | 'inhale';

export type Role = 'onset' | 'glide' | 'nucleus' | 'coda' | 'release' | 'pause' | 'rest' | 'inhale';

/** One timed articulatory segment. `sym` is the pronounced jamo, a glide (j w ɰ), an aspiration release (ㅍʰ …),
 *  `_` (pause), `#` (rest pose) or `+` (inhale). Times are track seconds. */
export interface Segment {
  sym: string;
  cls: PhoneClass;
  role: Role;
  start: number;
  end: number;
  /** syllable index, -1 for pauses and poses */
  syl: number;
}

export interface TrackSyllable {
  /** written syllable (감) */
  text: string;
  /** pronounced syllable after the phonological rules (함 in 감사합니다) */
  pron: string;
  /** pronounced jamo in order, glides shown as their compatibility jamo (ㅠ = ㅣ-glide + ㅜ shows as 'ㅠ') */
  jamo: string[];
  start: number;
  end: number;
  /** glide start (if any) .. vowel end */
  nucleus: [number, number];
  word: number;
}

export type PresetName = 'clear' | 'normal' | 'fast';
export type LayerName = 'blink' | 'gaze' | 'head' | 'brow' | 'breath' | 'expression';
export const LAYER_NAMES: readonly LayerName[] = ['blink', 'gaze', 'head', 'brow', 'breath', 'expression'];
export type LayerSetting = { on: boolean; intensity: number };
export type Mode = 'lipreading' | 'normal';

/** Forced alignment item (D-GOP aligner, 07-ml-avatar 4.4). Times in seconds from the start of the audio.
 *  `jamo` is a compatibility jamo (ㄱ…ㅎ, ㅏ…ㅣ incl. diphthongs) or '' / 'sil' / 'sp' for silence. */
export interface AlignedJamo {
  jamo: string;
  start: number;
  end: number;
}

export type TrackInput = string | { text?: string; alignment?: readonly AlignedJamo[] };

export interface BuildOptions {
  /** JALI style preset: 또박또박 (default) / 보통 / 빠른 일상 */
  preset?: PresetName;
  /** Override the preset's JALI jaw (JA) and lip (LI) scales */
  jali?: { jaw?: number; lip?: number };
  /** Playback speed: 1, 0.75, 0.5 (speech is stretched; blinks and breathing keep natural timing) */
  speed?: number;
  /** 'lipreading' caps head rotation at 1° and softens brows; 'normal' allows 3° */
  mode?: Mode;
  /** Seed for the secondary layers (ignored when `rng` is given) */
  seed?: number;
  /** Injected RNG returning [0, 1). Defaults to mulberry32(seed). */
  rng?: () => number;
  layers?: Partial<Record<LayerName, Partial<LayerSetting>>>;
  poses?: { startHold?: number; inhale?: number; endHold?: number };
}

export interface TrackSettings {
  preset: PresetName;
  jaw: number;
  lip: number;
  tempo: number;
  speed: number;
  mode: Mode;
  seed: number | null;
  layers: Record<LayerName, LayerSetting>;
  headCapDeg: number;
  timing: 'synthetic' | 'aligned';
}

/** Precomputed keyframes. `ch[name]` is a flat [tMs, value×1000, tMs, value×1000, …] list of integers,
 *  linearly interpolated by `evaluate`. An empty list means the channel is exactly 0 (layer off). */
export interface Track {
  format: 'liplab-avatar-track';
  version: 1;
  text: string;
  pron: string;
  duration: number;
  /** first speech segment start .. last speech segment end (seconds) */
  speech: [number, number];
  /** inhale segment (before speech) */
  inhale: [number, number];
  settings: TrackSettings;
  syllables: TrackSyllable[];
  segments: Segment[];
  /** bilabial closure windows (seconds): closure ≥ 0.95 is guaranteed inside */
  closures: [number, number][];
  ch: Record<Channel, number[]>;
}
