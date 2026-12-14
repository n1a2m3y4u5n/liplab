import type { AbstainReason, Band } from './score';

/**
 * Every learner-facing word of the 참고 점수 (07-ml-avatar §2). The three marked strings are the document's own and
 * must stay verbatim; copy.test.ts also keeps the words §2 bans (and diagnosis/treatment words) out of every speaking file.
 *
 * Why the bands speak about the app ("앱이 … 알아들었어요") and not about the learner ("발음 높음/낮음"): the score is
 * how closely the app's speech recognition matched the target sentence (§2 fixed explanation). A level word about
 * the person reads as a verdict on their speech or hearing — the very judgement §2 rules out — while "the app found
 * it hard" puts the limit where it is measured and matches the §2 low-score line. Three steps, no number, no %.
 */
export const SCORE_NAME = '참고 점수';

/** §2 verbatim: fixed explanation. */
export const FIXED_EXPLANATION =
  '이 점수는 앱의 음성 인식이 목표 문장을 얼마나 비슷하게 알아들었는지 보여 주는 참고값이에요. 발음이 맞는지, 말하기 능력이나 청력을 판정하지 않아요.';
/** §2 verbatim: when it is low. */
export const LOW_COPY = '이번에는 앱이 알아듣기 어려웠어요. 주변 소리나 마이크 거리 때문일 수도 있어요.';
/** §2 verbatim: abstention. */
export const ABSTAIN_COPY = '이번 녹음은 점수를 드리기 어려워요. 높낮이·크기 그래프를 참고해 주세요.';

export const BANDS: Band[] = ['low', 'mid', 'high'];
export const BAND_COPY: Record<Band, { step: string; headline: string; sub?: string }> = {
  high: { step: '잘 알아들음', headline: '앱이 문장을 잘 알아들었어요.' },
  mid: { step: '일부 알아들음', headline: '앱이 문장의 일부를 알아들었어요.', sub: '같은 문장을 몇 번 더 읽어 보면서 그래프를 함께 보세요.' },
  low: { step: '알아듣기 어려움', headline: LOW_COPY },
};

/** One extra line under ABSTAIN_COPY saying what to change. Never about the learner's voice or hearing. */
export const ABSTAIN_HINT: Record<AbstainReason, string> = {
  no_speech: '목소리가 거의 들리지 않았어요. 마이크를 입에서 한 뼘쯤 두고 다시 읽어 주세요.',
  low_snr: '주변 소리가 커서 목소리와 나누기 어려웠어요. 조용한 곳에서 다시 해 보세요.',
  too_short: '녹음이 문장보다 짧게 끝났어요. 문장을 끝까지 읽은 뒤 멈춰 주세요.',
  too_long: '녹음이 12초를 넘었어요. 문장 하나만 읽고 멈춰 주세요.',
  alignment: '녹음 안에서 문장의 자리를 찾지 못했어요. 문장을 한 번에 이어서 다시 읽어 보세요.',
  mismatch: '화면의 문장과 다른 말로 들렸어요. 화면의 문장을 그대로 읽어 주세요.',
  unsupported_text: '이 문장은 아직 점수를 낼 수 없어요. 다른 문장을 골라 주세요.',
  bad_audio: '녹음 파일을 읽지 못했어요. 다시 녹음해 주세요.',
  busy: '지금 요청이 많아요. 잠시 뒤에 다시 해 보세요.',
  unavailable: '지금은 참고 점수를 낼 수 없어요. 높낮이와 크기 그래프는 그대로 볼 수 있어요.',
};

/** Server-side reasons are about the service, not this recording: they don't get ABSTAIN_COPY. */
export const SERVICE_REASONS: AbstainReason[] = ['busy', 'unavailable'];

export const NOISY_NOTE = '주변 소리가 함께 녹음됐어요. 조용한 곳에서 다시 읽으면 결과가 달라질 수 있어요.';
export const SIGNED_OUT = '참고 점수는 로그인하면 볼 수 있어요.';
export const SIGNED_OUT_SUB = '높낮이와 크기 그래프는 로그인 없이도 그대로 볼 수 있어요.';
export const QUOTA = '오늘 받을 수 있는 참고 점수는 여기까지예요.';
export const QUOTA_SUB = '높낮이와 크기 그래프는 계속 볼 수 있어요. 참고 점수는 내일 다시 받을 수 있어요.';
export const LIMITED = '짧은 시간에 많이 보냈어요. 조금 쉬었다가 다시 읽어 주세요.';
export const NATIVE_PENDING = '앱에서는 참고 점수를 준비하고 있어요. 높낮이와 크기 그래프는 그대로 볼 수 있어요.';
export const SCORING = '앱이 문장을 듣고 있어요';
/** 채점 줄이 꽉 찼을 때(서버가 알려 준 초만큼 한 번 기다렸다가 이어서 보낸다). 사용자를 탓하지 않는다 */
export const WAITING = '잠시 기다려요. {s}초쯤 걸려요.';
export const WAITING_SUB = '연습하는 분이 많아 차례를 기다리고 있어요. 다시 읽지 않아도 돼요.';
export const PRIVACY = '녹음은 점수를 낸 뒤 바로 지워요. 서버에도 기기에도 남기지 않아요.';

/**
 * 말하기 다섯 화면의 고지 한 줄(결과 바로 아래, 늘 보인다). 언어재활사 3차 채점: '발음을 평가하지 않아요'가 S1·S3·S4에서는
 * 물음표 안에 숨어 있었다. 디자이너 3차 채점: 자물쇠 줄과 판정 고지가 두 층이었다 → 한 화면에 한 줄.
 */
export const NOT_A_VERDICT = '참고 점수예요. 발음을 평가하지 않아요.';
/** S1~S4: 녹음이 기기 밖으로 나가지 않는다 */
export const FOOT_LOCAL = `${NOT_A_VERDICT} 녹음은 남기지 않아요.`;
/** S5: 참고 점수를 내려고 한 번 보낸다(자세한 말은 PRIVACY, '처음이라면 이렇게 해요' 안) */
export const FOOT_SCORED = `${NOT_A_VERDICT} 녹음은 점수를 낸 뒤 바로 지워요.`;
