# 문의와 답변

문의는 앱 안에서 받고, **답도 기본은 앱 '내 문의'에서 봐요.** 이메일은 원하는 사람만. 서버는 메일을 보내지 않아요. 운영자(사장님)가 지원 메일 `namyunsu1001@naver.com` 으로 직접 회신해요. 서버: `apps/api/src/liplab_api/modules/support/`, 운영 명령 `apps/api/src/liplab_api/tools/support.py`, 표 `support_tickets`(`0009`, 이메일 선택 `0018`). 계약은 `docs/app/api-contract.md` 의 '문의' 줄.

## 답변 흐름

1. 로그인한 사람이 앱 '문의하기'에서 보내요. 기본은 이메일 없이 접수 -> 운영자가 `reply` 로 답을 쓰면 '내 문의'에 운영자 글로 보이고 상태가 `answered`가 돼요(앱은 '답이 왔어요').
2. '메일로도 답 받기'(기본 꺼짐)를 켜면 이메일 칸이 나와요(`wantsEmail:true` + `email`). 이 경우에도 답은 앱에 저장되고, 운영자가 `reply` 화면의 복사 블록을 지원 메일에서 보낸 뒤 `mailed` 로 표시해요.
3. 로그인 전 `/contact`(그리고 로그인 없는 `POST /support/tickets`)는 앱 계정이 없어 앱에서 답을 볼 수 없어요. 그래서 이메일이 필수이고 항상 `wantsEmail:true` 예요. 접수 때 받은 `lookupToken` 으로 `/support/lookup` 에서 볼 수도 있어요(30일).
4. 사용자가 글을 더 보내면(`answered`·`closed` 에서도) 상태가 다시 `open`. 마무리는 `close`(`closed`, 앱에는 '마무리됐어요').

상태: `open` 접수 · `in_progress` 확인 중 · `answered` 답변 완료 · `closed` 닫힘.

## 운영 명령 (서버 컴퓨터, 관리 화면 없음)

`apps/api` 에서, 서버와 같은 환경변수(`LIPLAB_DATABASE_URL`, `LIPLAB_KEK_*`; 데스크는 `secrets\api.env`)로:

```
python -m liplab_api.tools.support list [--status open|in_progress|answered|closed|all] [--n 30]
python -m liplab_api.tools.support show <접수번호|uuid>
python -m liplab_api.tools.support reply <접수번호|uuid> "<답 글>" [--file 답.txt] [--status answered|in_progress]
python -m liplab_api.tools.support mailed <접수번호|uuid>
python -m liplab_api.tools.support close <접수번호|uuid>
```

- `list`: 접수번호, 시각(서울), 종류, 상태, 로그인/비로그인, '메일 원함'(보냈으면 '메일 원함·보냈음'), 제목 80자. 기본은 접수+확인 중.
- `show`: 제목·본문·대화 전체(사용자/운영자, 시각), 앱 정보, 첨부 개수, 메일 원하면 받는 주소.
- `reply`: 답을 저장(상태 기본 `answered`). 메일을 원한 문의면 화면에 `보내는 주소(회신 주소)` · `받는 사람` · `제목: [립랩 문의 답변] <접수번호>` · 구분선 사이의 답 글이 나와요. 이걸 지원 메일에서 그대로 보내고 `mailed <접수번호>`. 메일을 원하지 않았으면 "앱 '내 문의'에 답이 보여요"만 나와요.
- `mailed`: 메일로 회신했다고 표시(`mailed_at`, 다시 하면 갱신). 메일을 원하지 않은 문의에는 못 써요.
- 예전 `scripts/support_reply.py` 는 `reply` 로 넘겨 주는 얇은 껍데기예요(deprecated).

### 비밀번호를 잊었다는 문의

서버는 메일을 보내지 않으므로(2026-12-14 결정) 앱의 '비밀번호를 잊었나요?' 화면은 문의하기(로그인·계정)로 보낸다. 운영자는:

1. 문의를 보낸 메일 주소가 가입 이메일과 **같은지** 확인한다(다르면 링크를 만들지 않고 가입한 주소로 다시 보내 달라고 답한다).
2. `python -m liplab_api.tools.account reset-link <가입 이메일>` → `https://liplab.app/#/auth/reset?token=…` 한 줄이 나온다.
3. 그 링크를 지원 메일에서 답장으로 보내고 `support reply`·`mailed` 로 기록한다. 링크는 24시간, 한 번만 쓸 수 있고(비밀번호가 바뀌면 바로 못 씀), 쓰면 그 계정의 모든 기기가 로그아웃된다.

링크 자체가 비밀번호와 같은 비밀이라 답장 말고 다른 곳(슬랙·문의 답 글)에 붙이지 않는다. 소셜 로그인만 쓰는 계정·없는 계정·삭제 중인 계정은 명령이 거절한다.

지원 메일 주소는 `Settings.support_email`(환경변수 `LIPLAB_SUPPORT_EMAIL`, 기본 `namyunsu1001@naver.com`).

## 개인정보

- 이메일은 메일을 원한 문의에만 있어요. 키 보관함(KeyRing)으로 암호화(`email_enc`)하고 찾기용 해시(`email_bidx`)만 따로 둬요. 원치 않으면 두 칸 모두 비어 있어요(`NULL`).
- 제목·본문·대화·앱 정보·첨부도 암호화. 받는 주소와 글은 `show`/`reply` 화면에만 풀려 나오고, 로그·감사 기록(`support.staff_reply`, `support.mailed`, `support.close`)에는 접수번호와 상태만 남아요.
- 보관은 문의를 받은 날부터 3년(`support_retention_days`), 기간이 지나면 `jobs/retention.py` 가 글·첨부·키를 지워요. 회원은 탈퇴하면 함께 지워요. 내보내기(`POST /me/export`)에는 `email`(없으면 `null`)과 `wants_email` 이 들어가요.
- 처리방침의 '문의' 수집 항목(답을 받을 이메일)은 이제 '메일로도 받기를 원할 때'라는 뜻이에요(법무 글은 따로 고쳐요).
