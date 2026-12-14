// 내 상황 입력 시험.  node apps/app/web/screens/situation-input.test.mjs
import assert from 'node:assert/strict';
import { maskPII, piiNotice, emptySetup, canMake, composeText, toApiBody, fromSaved, titleOf, MAX_TEXT } from './situation-input.js';

// 개인정보 가림(서버 mask_pii 와 같은 규칙)
const m = maskPII('김지은 님이 010-1234-5678로 전화, 주민번호 900101-1234567, a.b@c.com, 계좌 1234-5678-9012-3456');
assert.ok(!/010|1234567|a\.b@|김지은/.test(m.text), m.text);
assert.deepEqual(new Set(m.kinds), new Set(['이름', '전화번호', '주민번호', '이메일', '카드·계좌번호']));
assert.equal(maskPII('선생님과 팀장님, 고객님, 사장님').text, '선생님과 팀장님, 고객님, 사장님');
assert.equal(maskPII('내일 이비인후과 진료').kinds.length, 0);
assert.equal(maskPII('김지은 씨앗을 심어요').text.includes('○○'), false);

// 자유 글만 적어도 된다(세 칸 필수 아님)
const s = emptySetup();
assert.equal(canMake(s), false);
s.text = '아이 학교 상담에서 선생님과 이야기해요';
assert.equal(canMake(s), true);
const body = toApiBody(s, { turns: 4, level: 'easy' });
assert.deepEqual(body, { situation: s.text, turns: 4, difficulty: 'easy' });

// 고른 칩이 모두 요청에 실린다
const t = { ...emptySetup(), text: '내일 이비인후과 첫 진료 김지은 님 010-2222-3333', place: '병원', who: '의사', wants: ['마스크를 내려 달라고 하기', '마스크를 내려 달라고 하기', '약 먹는 법 글로 받기'], tone: '바쁨', env: ['마스크', '시끄러움', '없는값'], hearing: '독화 위주', goal: '설명 듣기', words: ['처방전'] };
const b = toApiBody(t, { turns: 8 });
assert.ok(!/010|김지은/.test(b.situation) && b.situation.includes('○○'));
assert.equal(b.place, '병원'); assert.equal(b.other_role, '의사');
assert.deepEqual(b.wants, ['마스크를 내려 달라고 하기', '약 먹는 법 글로 받기']); // 겹치는 말은 하나로
assert.equal(b.tone, '바쁨'); assert.deepEqual(b.env, ['마스크', '시끄러움']); assert.equal(b.hearing_style, '독화 위주');
assert.equal(b.goal, '설명 듣기'); assert.deepEqual(b.must_words, ['처방전']);
assert.ok(piiNotice(t).includes('전화번호') && piiNotice(t).includes('이름'));
assert.equal(piiNotice(emptySetup()), '');

// 글이 없어도 장소·상대만 골라서 만들 수 있다
const only = { ...emptySetup(), place: '카페', who: '점원' };
assert.equal(canMake(only), true);
assert.equal(composeText(only), '카페에서 점원과 이야기해요');
assert.equal(composeText({ ...emptySetup(), who: '의사' }), '의사와 이야기해요');
assert.ok(composeText(only).includes('카페') && composeText(only).includes('점원'));

// 300자 넘으면 자른다
assert.equal(toApiBody({ ...emptySetup(), text: '가'.repeat(400) }).situation.length, MAX_TEXT);

// 옛 저장값 호환
const old = fromSaved({ title: '치과', place: 'hospital', blanks: { where: '병원', who: '의사', say: '예약을 바꾸고 싶어요' } });
assert.equal(old.place, '병원'); assert.equal(old.who, '의사'); assert.ok(old.text.includes('예약을 바꾸고 싶어요'));
assert.equal(fromSaved({ title: '옛 제목' }).text, '옛 제목');
assert.deepEqual(fromSaved({ setup: { ...emptySetup(), text: '새 글', env: ['마스크'] } }).env, ['마스크']);
assert.equal(titleOf(emptySetup()), '내 상황');
console.log('situation-input: 시험 통과');
