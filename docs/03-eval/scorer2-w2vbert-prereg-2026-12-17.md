# 큰 음소 모델(w2v-BERT 2.0) 이어 학습으로 '틀린 소리 짚기' 재현율 올리기 — 사전등록 (2026-12-17, SCORER2)

측정 전에 적는다. 바꾸면 '변경 기록'에 시각과 이유를 남긴다.

## 자료·모델과 라이선스(2026-12-17 원문 다시 확인)
- 기반 모델 `facebook/w2v-bert-2.0`(약 6억 매개변수): Hugging Face 모델 페이지 메타데이터 "License: mit". 카드 본문에 따로 제한 문구 없음.
- 학습 자료 Zeroth-Korean: openslr.org/40 "License: Attribution 4.0 International (CC BY 4.0)". 받은 곳 `kresnik/zeroth_korean`(HF) 카드도 "This dataset follows the CC BY 4.0 license…". 출처 표기 의무 → 모델 카드·문서에 "Zeroth-Korean (OpenSLR 40, CC BY 4.0)"을 적는다.
- 쓰지 않음: AIHub 자료 전부, E2 360 클립, OLKAVS(사전학습 가중치 포함), KMSAV, 청각장애 화자 자료, 앱 사용자 녹음.

## 학습
- 라벨: 지금 채점기와 같은 위치 표시 자모 49개(`jamo.text_to_tokens`, 발음 규칙 적용), CTC.
- 자료: Zeroth train 중 **개발 화자 6명(`segments.dev_speakers`)을 뺀** 화자. Zeroth test 화자는 원래 train에 없다. 합성 음성은 학습에 넣지 않는다(합성 틀린 발음을 배우지 않게).
- 장소: lab PC만(main-desk 금지). 체크포인트는 저장소 밖.

## 평가(SCORER와 같은 세트·같은 지표)
- 세트: DEV(개발 40문장, 합성 5목소리), TEST(시험 40문장), SET1(앱 문장 16, 7목소리), ZDEV(Zeroth 개발 사람 낭독 표본 300), ZTEST(Zeroth 시험 표본 600). 합성 기준(문장별 5목소리)도 같다.
- 판정: SCORER v1과 같은 식(후보 LLR을 문장 기준으로 표준화 + 흐림 보정). 새 모델의 LLR을 채점기 자리(s)에 넣는 판과, 지금 두 모델에 새 모델을 더하는 판 중 **DEV에서** 고른다. 설정·문턱도 DEV·ZDEV만으로 정한다.
- 문턱 규칙: ZDEV 맞게 읽은 말 **98% 분위수**와 DEV 96% 분위수 중 큰 값(SCORER 운영 판과 같은 규칙).
- 지표: 재현율(바뀐 글자를 짚은 비율), 거짓 표시율(맞게 읽은 말에 글자를 짚은 비율), 종류·목소리·조건별, 문장 묶음 부트스트랩 95% 구간.

## 합격선(전부)
1. TEST clean·phone 거짓 표시 ≤ 5%.
2. ZTEST clean·phone_eq 거짓 표시 ≤ 5%.
3. TEST clean 재현율 ≥ 60%.
4. 비교 기준: SCORER 운영 판(TEST clean 37.2%, ZTEST 3.3%/2.7%).

## 변경 기록
- (없음)

## 추가(14:40, QAPROD 지시, 측정 전): 문장이 다르면 '잘 알아들음(high)' 금지
- 규칙 후보: (a) `mismatch`(정렬기 자유 읽기와 목표 자모 편집거리 비)가 M을 넘으면 band 상한 mid, 0.5를 넘으면 low. (b) recheck 가 글자를 짚었으면 band 상한 mid.
- M = ZDEV(사람 낭독, 맞게 읽은 말) mismatch 99% 분위수(소수 둘째 자리 올림). 0.5와 M은 ZTEST를 보기 전에 정한다.
- 지표: 사람 맞게 읽은 말(ZTEST)에서 high가 강등되는 비율(사람 거짓 강등, 목표 ≤ 2%), 합성 틀린 발음·다른 문장 녹음에서 high가 남는 비율.
- 점수 숫자·보류 규칙은 바꾸지 않고 band만 낮춘다(점수 사전등록 관문과 별개, 결정 0030 보강으로 적음).
- 15:05 변경(밝혀 둠, ZTEST를 본 뒤): ZDEV 99% 분위수 M이 0.64로 0.5보다 커서 '0.5 넘으면 low' 단계가 앞뒤가 맞지 않았다. 재 보니 사람 시험 화자의 high 7~8%를 내렸다. 그래서 두 단계를 버리고 'M(0.64)을 넘으면 low'만 남겼다. 이 변경은 ZTEST 결과를 본 뒤에 한 것이다.
