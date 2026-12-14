# 채점기 분리·예열과 메일

## 채점기를 다른 기계로
- 채점기: `LIPLAB_SCORER_BIND`(기본 127.0.0.1, Fly 사설망은 `::`), `LIPLAB_SCORER_PORT`, `LIPLAB_SCORER_TOKEN`. 127.0.0.1 밖에 열면 토큰이 **필수**(없으면 시작 거부).
- API: `LIPLAB_SCORER_URL`(예 `http://liplab-prod-scorer.internal:8100`), 같은 `LIPLAB_SCORER_TOKEN`. 초안: `deploy/fly.prod-scorer.toml`, `deploy/Dockerfile.scorer`(배포 안 함).
- 예열: 채점기가 켜질 때 모델을 읽은 뒤 길이가 다른 합성 소리로 일꾼마다 전체 경로를 한 번씩 돌린다. 끝나기 전 `/health`는 `loading`/`warming`, 끝나면 `ready`. 첫 채점이 50초 걸리던 문제가 사라진다(읽기 3~5초 + 예열 1~2초).
- API `/api/v1/health`: DB가 안 되면 503, 채점기가 준비 중이어도 200(`scorer: "loading"`).
- 채점 요청: 채점기가 준비 중이면 `LIPLAB_SCORER_READY_WAIT_S`(4초)까지만 기다린 뒤 "참고 점수 없음"(`unavailable`)으로 답하고 사용 횟수를 돌려준다. 준비됐으면 동시 채점 자리(`LIPLAB_SCORER_WORKERS`)가 날 때까지 `LIPLAB_SCORING_WAIT_S`(6초) 줄 서고, 대기열(`LIPLAB_SCORER_QUEUE`)이 넘치거나 시간이 지나면 `503 SCORER_BUSY` + `Retry-After: 5`.

## 메일
- `LIPLAB_MAIL_BACKEND`: `console`(기본: 밖으로 안 나감, 개발에서는 링크를 로그에 보여 줌, prod에서는 "버려짐"만) · `smtp` · `ses`(SES SMTP) · `resend`. 필요한 값이 없으면 시작 거부. 환경변수 표는 `environments.md`.
- 가입 확인: 가입 직후 확인 메일 → 링크는 단추(POST)로만 확정, 24시간·1회용. 앱: `POST /auth/email/verify/request`(재발송, 계정당 시간당 3회), `POST /auth/email/verify/confirm`.
- 계정 삭제 확인: 웹 `/account/delete` → 메일 → 단추로 확정하면 삭제 유예 7일 시작, 모든 세션 취소. 앱: `POST /account/delete-confirm`.
- 메일이 실패해도 가입·요청은 막히지 않고, 로그에는 주소 없이 오류 종류만 남는다.

## 글꼴
계정 삭제 안내 페이지의 Pretendard는 부분집합 woff2(68KB)를 서버가 직접 제공한다(`/account/fonts/…`, 외부 CDN 없음). SIL Open Font License 1.1이며 `static/PRETENDARD-LICENSE-OFL.txt`를 같이 배포한다(재배포 때 라이선스 파일 동봉이 조건). 다시 만들기: `apps/api/scripts/make_font_subset.py`.
