# 공지사항 올리고 내리기 (운영)

관리 웹 화면은 아직 없어요. 서버 컴퓨터(desk)에서 명령 한 줄로 해요. 오늘 탭의 공지사항 상자는 `GET /api/v1/notices`(로그인 없이 읽기, 5분 캐시)를 읽어요.

```powershell
cd C:\liplab-server\app\apps\api
# config\home.env 와 secrets\api.env 를 불러온 상태(서비스와 같은 LIPLAB_DATABASE_URL·LIPLAB_NOTICE_IMAGES_DIR)에서:
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice add --title "점검 안내" --body-file C:\tmp\notice.txt --important --from 2026-12-20 --until 2027-01-31 --publish
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice add --title "새 화면 안내" --body-file C:\tmp\notice.txt --image C:\tmp\today.png --alt "오늘 화면의 새 랭킹 칸" --publish   # 사진 공지
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice list
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice unpublish <id>   # 내리기(지우지 않음)
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice publish <id>     # 다시 올리기
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice remove <id>
..\..\..\venv-api\Scripts\python -m liplab_api.tools.notice import apps\api\notices-example.json   # JSON 여러 건
```

- `add` 는 `--publish` 가 없으면 **내려 둔 상태**로 만들어요(확인 뒤 `publish`).
- `--from`·`--until` 은 게시 시작·끝(날짜만 쓰면 UTC 0시, 한국 시각으로 하려면 `2026-12-20T00:00:00+09:00`). 없으면 제한 없음.
- 제목 120자·본문 4000자까지. 앱에서는 공지 줄을 누르면 크게 읽는 창이 떠요(폰은 아래에서 올라오는 판, 태블릿·PC는 가운데 창). 빈 줄은 문단, 한 줄 바꿈은 줄바꿈, `https://` 주소는 링크가 돼요.
- 번호(공지 #3)는 만든 차례로 자동으로 붙어요(지금 있는 가장 큰 번호 다음). 게시일은 `--from`, 없으면 만든 날이에요.
- **사진**: `--image 파일 --alt "사진 설명"` 을 짝으로 여러 번(공지 하나에 6장까지). jpg·png·webp, 한 장 2MB 이하, 설명(대체 글) 필수. 파일 내용으로 형식을 확인하고 이름을 무작위로 바꿔 `C:\liplab-server\notice-img`(LIPLAB_NOTICE_IMAGES_DIR)에 복사해요. 앱은 같은 주소의 `/notice-img/<이름>` 으로 받아요. 바깥 주소 사진은 받지 않아요. `remove` 하면 그 공지의 사진 파일도 지워요(`unpublish` 는 그대로 둬요).
- JSON 으로 올릴 때 사진은 `"images": [{"file": "today.png", "alt": "오늘 화면"}]`(파일 경로는 JSON 파일이 있는 폴더 기준).
- 사진 폴더는 매일 03:30 DB 백업 때 함께 zip 으로 묶여 lab-black 으로 복사돼요(`home-server.md` 백업·복구).
- 첫 공지 예시(베타 안내)는 `apps/api/notices-example.json` — `publish: false` 라 올리기 전까지 앱에 안 나와요.
- 읽음 표시는 각 기기에만 저장돼요(서버는 누가 읽었는지 몰라요). 서버가 5분 캐시를 하니 올리고 내린 뒤 최대 5분 뒤에 반영돼요.
