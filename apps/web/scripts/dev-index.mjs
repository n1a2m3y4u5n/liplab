/**
 * Rebuilds apps/web/src/data/devClips.json from the old app's sound manifest. DEV ONLY.
 *
 * The index is text → voice → { id, ms } (+ `syl` for every text of 2+ syllables: one [startMs, endMs] per Hangul
 * syllable, used to replay just the keyword, the number or one syllable; + `qa` when the read-back QA flagged the clip,
 * which audio/clips.ts then never plays). It names clips; it never copies them. The clips themselves stay in
 * D:/work/liplab-old and only the Vite dev server serves them at /dev-sound (07-ml-avatar §3.3). Production builds read
 * data/contentClips.json instead, which stays empty until reviewed recordings exist.
 *
 *     node _tools/content/dev-index.mjs            # rewrite devClips.json (or: node apps/web/scripts/dev-index.mjs)
 *     node _tools/content/dev-index.mjs --check    # exit 1 when the file is out of date (nothing written)
 *
 * Lives in the repo (apps/web/scripts) so the Vitest suite that pins its rules runs on a fresh checkout; the
 * _tools/content/dev-index.mjs entry point is a thin wrapper around it (same pattern as e2e/support/make-history.mjs).
 *
 * What goes in:
 *   1. LEGACY: the 78 texts the earlier screens use (syllable ladder, sound check, onboarding), in exactly the voices
 *      they had. Re-running never drops or changes those clips.
 *   2. The listening units' item banks (apps/web/src/data/listen/*.json): every spoken text in the practice voices
 *      f1·m1·f2·m2 (m3 is the sound check's test voice, kept out of practice). L4 also indexes the answer options so a
 *      learner can hear the word they picked next to the one that was said. L1 높낮이 (pitch.json) indexes both halves
 *      of each question/answer pair. (L0 and L1 Ling-6 are made on the device and need no clips; L6 reuses L5's.)
 *   3. SITUATIONS: the 상황 대화 scenes' lines to hear (병원·은행 phrases, screens/practice/scenes.ts), in the practice
 *      voices, keyed by the text exactly as the scene shows it (with punctuation: '소리와 입' looks the clip up by
 *      `phrase.text`). src/listen/devIndex.test.ts pins the list to the scene data. The clips were made on this PC
 *      with the old app's engine and settings (Supertonic 3, supertonic 1.3.1) and passed `python -m clipqa check`.
 * Texts with no clip in the manifest are reported and left out; the units mark those items '녹음 필요'.
 * The manifest keys its clips by the old app's lookup key (sound_clips.normalize_text: punctuation dropped, a final
 * '?' kept); a text not found as written is looked up under that key.
 *
 * QA overlay: src/data/devClipsQa.json (written by ml/clip-qa: `python -m clipqa report`) gives, per clip id, the
 * aligner's syllable timing (`syl`, preferred over the manifest's older timing) and the reasons a clip was flagged
 * (`qa`). Clips the overlay doesn't name keep the manifest timing and no flag.
 *
 * Env: LIPLAB_OLD_SOUND overrides the manifest folder (default D:/work/liplab-old/backend/data/sound).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VOICE_ORDER = ['f1', 'm1', 'f2', 'm2', 'm3'];
export const PRACTICE_VOICES = ['f1', 'm1', 'f2', 'm2'];

const ALL = VOICE_ORDER;
const F1M1 = ['f1', 'm1'];
const F1M3 = ['f1', 'm3'];

/** The texts and voices the index held before the units (kept verbatim; see header). */
export const LEGACY = [
  [['사', '자', '차', '시', '산', '다', '가', '마', '바', '파'], ALL],
  [['상', '수', '소', '살', '싸', '짜', '타', '나', '하'], ['f1', 'm1', 'f2', 'm2']],
  [['조', '초', '지', '치'], F1M1],
  // _tools/clips-onboarding.py: welcome + Ling sounds (f1·m1), calibration + discrimination + words (m3·f1), digits (m1·f1)
  [['안녕하세요 반가워요', '아', '우', '이'], F1M1],
  [['안녕하세요 이 정도 크기가 편안한가요?'], F1M3],
  [['배', '배추', '바', '비', '고', '구', '마', '사', '다', '가', '까', '자', '차', '모', '시', '파', '가방'], F1M3],
  [[
    '모자', '기차', '바다', '우산', '감자', '고기', '당근', '두부', '딸기', '포도', '참외', '호박',
    '나비', '나무', '나물', '누나', '책', '칼', '컵', '콩', '손', '솥', '산', '술',
    '바지', '바람', '바늘', '의자', '이마', '이불', '이모', '오이', '오리', '오빠', '어깨',
    '김치', '김밥', '국밥', '국수',
  ], F1M3],
  [['공', '이', '삼', '사', '오', '팔', '구'], F1M1],
];

/**
 * L2 모음 짝(애/에, 우/으, 야/요, 요/유)과 L3 경음·받침 짝(빠, 따, 각, 갈)의 소리(2026-12-14). 옛 앱과 같은 엔진·설정(Supertonic 3, 8단계,
 * 속도 1.05)으로 만들고 `python -m clipqa check` 되읽기 검수를 통과한 것만 매니페스트에 넣었다. 통과 못 한 목소리 칸은 비어 있고,
 * 그 칸이 사람 녹음이 들어올 자리다(장면·단원은 있는 목소리로 소리를 낸다).
 */
export const CONTRAST_SYLLABLES = ['애', '에', '으', '야', '요', '유', '빠', '따', '각', '갈'];

/**
 * The 상황 대화 scenes' lines to hear, per scene id (screens/practice/scenes.ts: hospital = data/curriculum HOSPITAL,
 * bank = scenes.ts BANK), in the scene's order and spelling. A new scene goes here once its lines have clips.
 */
export const SITUATIONS = {
  hospital: [
    '성함이 어떻게 되세요?', '생년월일 말씀해 주세요.', '처음 오셨어요?', '신분증 보여 주세요.', '어디가 불편해서 오셨어요?',
    '앉아서 기다리시면 불러 드릴게요.', '언제부터 아프셨어요?', '열이 나세요?', '숨을 크게 들이쉬세요.', '드시는 약 있으세요?',
    '사흘 치 처방해 드릴게요.', '수납은 1층에서 하세요.', '다음 주 수요일에 다시 오세요.', '식후 30분에 드세요.',
  ],
  bank: [
    '번호표 뽑으셨어요?', '어떤 업무 보러 오셨어요?', '앉아서 기다려 주세요.', '237번 고객님, 3번 창구로 오세요.',
    '신분증 주시겠어요?', '통장 가져오셨어요?', '비밀번호 눌러 주세요.', '여기 서명해 주세요.', '얼마 찾으시겠어요?',
    '30만 원 맞으세요?', '영수증 드릴까요?', '더 필요하신 거 있으세요?',
  ],
};

/**
 * The old app's manifest key for a text (backend/sound_clips.normalize_text): NFC, only Hangul/Latin/digits/spaces
 * kept, spaces collapsed, and a final '?' kept (the rising tone is in the audio). '여기 서명해 주세요.' → '여기 서명해 주세요'.
 */
export function manifestKey(text) {
  const t = (text ?? '').normalize('NFC').trim();
  const body = t.replace(/[^가-힣A-Za-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return body ? body + (t.endsWith('?') ? '?' : '') : '';
}

/** Hangul syllables in a text (spaces and punctuation dropped): what the manifest's `syl` counts. */
export const syllableCount = (text) => (text.match(/[가-힣]/g) ?? []).length;

/**
 * What the unit banks want indexed: Map text → { voices: Set }.
 * `banks` = { words, sentences, numbers } as parsed from data/listen/*.json.
 */
export function unitWants(banks) {
  const want = new Map();
  const add = (text, voices) => {
    const w = want.get(text) ?? { voices: new Set() };
    for (const v of voices) w.voices.add(v);
    want.set(text, w);
  };
  for (const it of banks.words?.items ?? []) {
    add(it.word, PRACTICE_VOICES);
    for (const a of it.alts ?? []) add(a, PRACTICE_VOICES);
  }
  for (const it of banks.sentences?.items ?? []) add(it.text, PRACTICE_VOICES);
  for (const it of banks.numbers?.items ?? []) add(it.text, PRACTICE_VOICES);
  for (const it of banks.pitch?.items ?? []) {
    add(it.q, PRACTICE_VOICES);
    add(it.s, PRACTICE_VOICES);
  }
  return want;
}

/** CONTRAST_SYLLABLES in the practice voices, as the same Map shape. */
export function contrastWants(texts = CONTRAST_SYLLABLES) {
  const want = new Map();
  for (const t of texts) want.set(t, { voices: new Set(PRACTICE_VOICES) });
  return want;
}

/** The scenes' lines (SITUATIONS) in the practice voices, as the same Map shape. */
export function situationWants(situations = SITUATIONS) {
  const want = new Map();
  for (const texts of Object.values(situations)) {
    for (const t of texts) want.set(t, { voices: new Set(PRACTICE_VOICES) });
  }
  return want;
}

/** LEGACY as the same Map shape, marked legacy (never reported missing). */
export function legacyWants(legacy = LEGACY) {
  const want = new Map();
  for (const [texts, voices] of legacy) {
    for (const t of texts) {
      const w = want.get(t) ?? { voices: new Set(), legacy: true };
      for (const v of voices) w.voices.add(v);
      want.set(t, w);
    }
  }
  return want;
}

/**
 * Pure core. `clips` = manifest.clips (voice → text → { id, ms, syl }); `exists(id)` says whether the .ogg is on disk;
 * `qa` = the overlay's clips (id → { syl?, qa? }).
 * Returns { index, missing } where `missing` lists texts the units asked for that have no clip in any practice
 * voice (the generator reports them; nothing is invented).
 */
export function buildIndex(clips, wants, exists = () => true, qa = {}) {
  const index = {};
  const missing = [];
  for (const [text, w] of wants) {
    const slot = {};
    for (const v of VOICE_ORDER) {
      if (!w.voices.has(v)) continue;
      const e = clips[v]?.[text] ?? clips[v]?.[manifestKey(text)];
      if (!e || !exists(e.id)) continue;
      const ref = { id: e.id, ms: e.ms };
      const o = qa[e.id];
      // syllable timing for 2+ syllables, only when it lines up with the text (a mismatch would mis-cut replays)
      const n = syllableCount(text);
      const syl = [o?.syl, e.syl].find((s) => Array.isArray(s) && s.length === n);
      if (n > 1 && syl) ref.syl = syl;
      if (Array.isArray(o?.qa) && o.qa.length) ref.qa = o.qa;
      slot[v] = ref;
    }
    if (Object.keys(slot).length) index[text] = slot;
    else if (!w.legacy) missing.push(text);
  }
  return { index, missing };
}

/** Legacy first (in its order), then unit texts in bank order; a text in both keeps legacy voices and gains the rest. */
export function mergeWants(...maps) {
  const out = new Map();
  for (const m of maps) {
    for (const [t, w] of m) {
      const o = out.get(t);
      if (!o) out.set(t, { voices: new Set(w.voices), legacy: !!w.legacy });
      else for (const v of w.voices) o.voices.add(v);
    }
  }
  return out;
}

/** One text per line, so a diff shows which texts changed. Valid JSON. */
export function serialize(index) {
  const lines = Object.entries(index).map(([t, v]) => `${JSON.stringify(t)}:${JSON.stringify(v)}`);
  return `{\n${lines.join(',\n')}\n}\n`;
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const PATHS = {
  sound: process.env.LIPLAB_OLD_SOUND || 'D:/work/liplab-old/backend/data/sound',
  out: path.join(HERE, '..', 'src', 'data', 'devClips.json'),
  qa: path.join(HERE, '..', 'src', 'data', 'devClipsQa.json'),
  banks: path.join(HERE, '..', 'src', 'data', 'listen'),
};

export function readBanks(dir = PATHS.banks) {
  const read = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  return { words: read('words.json'), sentences: read('sentences.json'), numbers: read('numbers.json'), pitch: read('pitch.json') };
}

/** The QA overlay's clips (id → { syl?, qa? }); empty when the file isn't there. */
export function readQa(file = PATHS.qa) {
  return fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')).clips ?? {}) : {};
}

/** Builds the file text from disk. Returns null when the manifest isn't on this machine. */
export function generate({ sound = PATHS.sound, banks = readBanks(), qa = readQa() } = {}) {
  const file = path.join(sound, 'manifest.json');
  if (!fs.existsSync(file)) return null;
  const clips = JSON.parse(fs.readFileSync(file, 'utf8')).clips;
  const exists = (id) => fs.existsSync(path.join(sound, 'clips', `${id}.ogg`));
  const { index, missing } = buildIndex(clips, mergeWants(legacyWants(), unitWants(banks), situationWants(), contrastWants()), exists, qa);
  return { text: serialize(index), index, missing };
}

export function main() {
  const check = process.argv.includes('--check');
  const out = generate();
  if (!out) {
    console.error(`manifest not found under ${PATHS.sound} (set LIPLAB_OLD_SOUND)`);
    return 2;
  }
  const before = fs.existsSync(PATHS.out) ? fs.readFileSync(PATHS.out, 'utf8') : '';
  const texts = Object.keys(out.index).length;
  const clipCount = Object.values(out.index).reduce((n, v) => n + Object.keys(v).length, 0);
  if (check) {
    const same = before === out.text;
    console.log(same ? `devClips.json is up to date (${texts} texts)` : 'devClips.json is out of date: run node _tools/content/dev-index.mjs');
    return same ? 0 : 1;
  }
  fs.writeFileSync(PATHS.out, out.text);
  const refs = Object.values(out.index).flatMap((v) => Object.values(v));
  console.log(`wrote ${texts} texts, ${clipCount} clips (${refs.filter((r) => r.syl).length} with syllable timing, ${refs.filter((r) => r.qa).length} flagged by QA)`);
  if (out.missing.length) console.log(`no clip yet (${out.missing.length}): ${out.missing.join(' / ')}`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main();
