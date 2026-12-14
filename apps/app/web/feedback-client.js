// 피드백(의견 보내기) 서버 연결. 문의(support-client.js)와 같은 쿠키·CSRF 규칙을 쓴다.
// 화면 경로·문항 번호·앱 빌드는 자동으로 붙고, 기기 종류는 보내는 사람이 동의했을 때만 붙는다.
import { reqJson } from './support-client.js';
import { isNativeApp, platform } from './native/native.js';
import { BUILD_ID } from './native/ota.js';
import { cleanBody } from './feedback-plan.js';

const screenOf = () => { const h = location.hash.replace(/^#/, '').split('?')[0]; return (h || '/today').slice(0, 120); };
/** 동의했을 때만 보낸다: 앱/웹 · 운영체제 종류 · 앱 빌드 · 언어. 화면 크기·기기 이름·계정 정보는 보내지 않는다 */
const deviceInfo = () => ({ kind: isNativeApp() ? 'app' : 'web', platform: platform(), appVersion: String(BUILD_ID || 'dev').slice(0, 32), locale: (navigator.language || '').slice(0, 32) });

/**
 * kind: 'practice'(연습 끝 그림) | 'general'(의견 보내기) | 'problem'(이 문제 알리기) | 'ai_report'(이 대화 알리기: AI가 만든 대화 신고)
 * entry: 'done' | 'today' | 'menu' | 'sidebar' | 'problem' | 'ai'
 * context: ai_report 에 붙는 신고된 생성 문장(대화)
 */
export function sendFeedback({ kind, entry, mood = null, body = '', reason = null, itemId = null, practiceKind = null, context = null, includeDevice = false }) {
  const text = cleanBody(body);
  return reqJson('/feedback', {
    method: 'POST',
    body: {
      kind, entry, mood, reason, itemId, practiceKind,
      body: text || null,
      context: context ? String(context).slice(0, 4000) : null,
      screen: screenOf(),
      appBuild: String(BUILD_ID || 'dev').slice(0, 32),
      includeDevice: !!includeDevice,
      device: includeDevice ? deviceInfo() : null,
    },
  });
}

/** 그림을 누른 뒤 '더 말하기' 글을 같은 의견에 붙인다 */
export const addFeedbackBody = (id, body) => reqJson(`/feedback/${encodeURIComponent(id)}`, { method: 'PATCH', body: { body: cleanBody(body) } });
