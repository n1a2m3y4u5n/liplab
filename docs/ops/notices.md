# 공지사항 올리고 내리기 (운영)

관리 웹 화면은 아직 없어요. 서버 컴퓨터(desk)에서 명령 한 줄로 해요. 오늘 탭의 공지사항 상자는 `GET /api/v1/notices`(로그인 없이 읽기, 5분 캐시)를 읽어요.

```powershell
cd C:\liplab-server\app\apps\api
# secrets\api.env 를 불러온 상태(서비스와 같은 LIPLAB_DATABASE_URL)에서:
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice add --title "점검 안내" --body-file C:\tmp\notice.txt --important --from 2026-12-20 --until 2027-01-31 --publish
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice list
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice unpublish <id>   # 내리기(지우지 않음)
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice publish <id>     # 다시 올리기
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice remove <id>
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice import apps\api\notices-example.json   # JSON 여러 건
```

- `add` 는 `--publish` 가 없으면 **내려 둔 상태**로 만들어요(확인 뒤 `publish`).
- `--from`·`--until` 은 게시 시작·끝(날짜만 쓰면 UTC 0시, 한국 시각으로 하려면 `2026-12-20T00:00:00+09:00`). 없으면 제한 없음.
- 제목 120자·본문 4000자까지. 본문의 줄바꿈은 앱에서 그대로 보여요.
- 첫 공지 예시(베타 안내)는 `apps/api/notices-example.json` — `publish: false` 라 올리기 전까지 앱에 안 나와요.
- 읽음 표시는 각 기기에만 저장돼요(서버는 누가 읽었는지 몰라요). 서버가 5분 캐시를 하니 올리고 내린 뒤 최대 5분 뒤에 반영돼요.
