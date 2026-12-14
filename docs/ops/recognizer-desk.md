# desk 말소리 인식기 올리기 (MERGE 와 순서)

코드는 `product`에 합쳐져 있고, 켜지 않으면 영향이 없다(`LIPLAB_RECOGNIZER_URL` 없음 → `/health`에 `recognizer:"off"`, `/speaking/heard`는 채점기 CTC 그대로, 앱은 서버 인식을 쓰지 않음).

## 이미 desk 에 있는 것(평가용)
`C:\liplab-server\venv-asr`(faster-whisper, CUDA 12 cuBLAS/cuDNN pip), `C:\liplab-server\asr\models`(large-v3-turbo·medium), `C:\liplab-server\asr\recognizer\src`(평가용 복사본).

## 켜는 순서
1. **API 배포**(이미 합쳐진 코드, 재시작 필요, 마이그레이션 없음, 채점기 재시작 불필요).
2. `app\apps\recognizer`를 desk 앱 폴더에 올림(push-home / stage-home).
3. `secrets\recognizer.env`에 `LIPLAB_RECOGNIZER_TOKEN=<무작위>`(값은 출력·커밋 금지)를 만들고 `secrets\api.env`에도 같은 값과 `LIPLAB_RECOGNIZER_URL=http://127.0.0.1:8300`.
4. `deploy\home\run-recognizer.ps1` 실행(감독자가 3 GB 넘으면 재시작). 작업 스케줄러 `LIPLAB-recognizer` 등록은 install-tasks.ps1 에 한 줄 추가 필요(아직 안 넣음), restart-services·ensure-services·status 에도.
5. 확인: `http://127.0.0.1:8300/health` ready → API 재시작 → `/api/v1/health`에서 `recognizer:"ready"` → 앱(말하기 확인)이 서버 인식으로 바뀜.
6. 되돌리기: api.env 에서 URL 을 지우고 API 재시작(앱은 자동으로 기기 안 인식/숨김으로 돌아감).

## 주의
- GPU 는 Ming TTS(3.4 GB)와 같이 쓴다. 인식기 +1.1 GB, 동시에 써도 p95 약 0.9 s. 다른 GPU 작업이 겹치면 느려진다(p95 1.4 s 관측).
- 기대 문장은 쿼리 문자열로 간다. 접근 로그에서 쿼리를 빼는 필터(API)를 유지할 것. 인식기 로그에는 결과 종류·지연만 남는다.
