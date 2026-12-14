# Cloudflare Tunnel (desk → `liplab.app`)

2026-12-14에 켰어요. 터널 `liplab-desk`, 공개 주소 `https://liplab.app`, 설정 파일은 desk의 `C:\liplab-server\cloudflared.yml`(이 폴더의 `config.yml.example` 모양). 자격 파일과 `cert.pem`은 desk의 `C:\liplab-server\secrets\`에만 있고 git에 없어요.
터널은 desk에서 Cloudflare로 **나가는** 연결뿐이라 공유기 포트·윈도 인바운드 규칙이 필요 없어요. `tailscale funnel`은 쓰지 않아요.

## 켜고 끄기

```powershell
# 부팅 자동 시작 등록(작업 LIPLAB-tunnel) + 지금 시작
powershell -File C:\liplab-server\scripts\install-tasks.ps1 -WithTunnel -Start
# 서버 설정을 공개 주소로 맞추기(공개 주소·CORS·같은 출처·cf-connecting-ip), API 다시 켬
powershell -File C:\liplab-server\scripts\set-public-origin.ps1 -HostName liplab.app -RedirectFrom app.liplab.app
# 공개만 즉시 끄기(DB·API는 그대로, 테일넷에서는 계속 열림)
Stop-ScheduledTask LIPLAB-tunnel; Disable-ScheduledTask LIPLAB-tunnel
```

## 처음부터 다시 만들 때(다른 도메인·다른 컴퓨터)

```powershell
cloudflared tunnel login                              # 브라우저에서 도메인 선택 → cert.pem
cloudflared tunnel create liplab-desk                 # <터널 ID>.json 자격 파일
cloudflared tunnel route dns liplab-desk app.example.com
# config.yml.example 을 C:\liplab-server\cloudflared.yml 로 복사해 <> 채우기, 자격 파일은 secrets\ 로 옮기기
cloudflared tunnel --config C:\liplab-server\cloudflared.yml ingress validate
```

## 확인

- `https://liplab.app/api/v1/health` → 200, `"db":"ok"`, `"scorer":"ready"`
- 앱 빌드(Capacitor)는 `apps/app/vite.config.mjs`의 `API_ORIGINS.home`(= `https://liplab.app`)을 쓴다: `npm run build:android -- --mode home`
