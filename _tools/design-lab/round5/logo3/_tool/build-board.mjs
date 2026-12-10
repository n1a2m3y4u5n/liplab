import fs from 'node:fs';
import path from 'node:path';

const OUT_ROOT = 'D:/work/liplab-next/_tools/design-lab/round5/logo3';
const REV_DIR = path.join(OUT_ROOT, '_tool', 'rev');

const CONCEPTS = [
  {
    id: '1',
    code: '01',
    title: '열린 입술 · 소리 호',
    subtitle: '동심 원호(R=8u) 입 모양에서 4분원 소리 물결(R=6√2)이 퍼져 나가는 순수 기하 구성',
    meta: '32격자 · V 3.8u / H 3.53u(-7%) · 동심 반원·4분원(R=8/4u) · +2.5% 오버슈트 · #155DFC + #101828',
    enLabel: 'LIPLAB',
    splashBg: '#FFFFFF',
    splashReversed: false,
  },
  {
    id: '2',
    code: '02',
    title: '원호 말풍선',
    subtitle: '외곽 원호(R=11u) 말풍선과 반원 입(R=5.5u)을 ㅂ 하단 원호와 공유한 단색 기하 구성',
    meta: '32격자 · V 4.0u / H 3.72u(-7%) · 반원·4분원 공유(R=11/5.5/5u) · +2.5% 오버슈트 · 단색 #155DFC',
    enLabel: 'LIPLAB',
    splashBg: '#155DFC',
    splashReversed: true,
  },
  {
    id: '3',
    code: '03',
    title: '파형 입술 원호',
    subtitle: '격자 교차점 기반 90° 4분원 입술 호와 접선 파형, 정원 영문(liplab)의 정밀 기하 구성',
    meta: '32격자 · V 3.4u / H 3.16u(-7%) · 90° 4분원 접선 파형 · 정원 +2.5% · #101828 + #155DFC',
    enLabel: 'liplab',
    splashBg: '#FFFFFF',
    splashReversed: false,
  },
];

function readRevSvg(name) {
  return fs
    .readFileSync(path.join(REV_DIR, name), 'utf8')
    .replace(/\r?\n\s*/g, ' ')
    .trim();
}

function renderRow(c) {
  const revKo = readRevSvg(`lockup-ko-rev-${c.id}.svg`);
  const revEn = readRevSvg(`lockup-en-rev-${c.id}.svg`);
  const revSym = readRevSvg(`symbol-rev-${c.id}.svg`);

  const splashContent = c.splashReversed
    ? `<div class="splash-logo splash-logo--rev">${revKo}</div>
       <p class="splash-tag splash-tag--rev">듣고, 보고, 말하는 연습</p>`
    : `<img class="splash-logo" src="./${c.id}/lockup-ko.svg" alt="${c.title} 시작 화면 로고" />
       <p class="splash-tag">듣고, 보고, 말하는 연습</p>`;

  return `
  <section class="row" aria-label="안 ${c.id} ${c.title}">
    <header class="row-head">
      <div class="row-head__left">
        <span class="row-code">${c.code}</span>
        <div>
          <h2 class="row-title">${c.title}</h2>
          <p class="row-sub">${c.subtitle}</p>
        </div>
      </div>
      <div class="row-meta">${c.meta}</div>
    </header>

    <!-- 1. 마스터 락업 · 반전 · 흑백 · 단독 워드마크 -->
    <div class="specimen-grid">
      <div class="card card--white">
        <span class="chip">흰 바탕 기본</span>
        <div class="lockup-pair">
          <img class="lockup-main" src="./${c.id}/lockup-ko.svg" alt="안 ${c.id} 한글 락업" />
          <img class="lockup-en" src="./${c.id}/lockup-en.svg" alt="안 ${c.id} 영문 락업" />
        </div>
        <div class="sub-strip">
          <div class="sub-item">
            <img class="sub-sym" src="./${c.id}/symbol.svg" alt="안 ${c.id} 심볼" />
            <span>심볼</span>
          </div>
          <div class="sub-item">
            <img class="sub-wm" src="./${c.id}/wordmark-ko.svg" alt="안 ${c.id} 한글 워드마크" />
            <span>한글</span>
          </div>
          <div class="sub-item">
            <img class="sub-wm-en" src="./${c.id}/wordmark-en.svg" alt="안 ${c.id} 영문 워드마크" />
            <span>영문 (${c.enLabel})</span>
          </div>
          <div class="sub-item">
            <img class="sub-mono" src="./${c.id}/mono.svg" alt="안 ${c.id} 흑백 락업" />
            <span>흑백 1도</span>
          </div>
        </div>
      </div>

      <div class="card card--blue">
        <span class="chip chip--blue">파랑 바탕 반전</span>
        <div class="lockup-pair lockup-pair--rev">
          <div class="rev-ko">${revKo}</div>
          <div class="rev-en">${revEn}</div>
        </div>
        <div class="rev-foot">
          <div class="rev-sym">${revSym}</div>
          <span>#155DFC 위 순백 반전</span>
        </div>
      </div>
    </div>

    <!-- 2. 기하 구성도 (construction.svg) -->
    <div class="construction-wrap">
      <img class="construction-img" src="./${c.id}/construction.svg" alt="안 ${c.id} 기하 작도판" />
    </div>

    <!-- 3. 쓰임 장면 5종 + PNG 16/32 실물 크기 확인 -->
    <div class="scenes-grid">
      <!-- 장면 A: 휴대폰 홈 화면 -->
      <div class="scene-card">
        <div class="scene-label">휴대폰 홈 화면</div>
        <div class="phone-home">
          <div class="phone-bar"><span>9:41</span><span class="phone-dots"></span></div>
          <div class="app-grid">
            <div class="app-slot"><div class="app-ph"></div><span>달력</span></div>
            <div class="app-slot"><div class="app-ph"></div><span>사진</span></div>
            <div class="app-slot app-slot--real">
              <img class="app-icon-real" src="./${c.id}/app-icon.svg" alt="립랩 앱 아이콘" />
              <span>립랩</span>
            </div>
            <div class="app-slot"><div class="app-ph"></div><span>메모</span></div>
            <div class="app-slot"><div class="app-ph"></div><span>지도</span></div>
            <div class="app-slot"><div class="app-ph"></div><span>날씨</span></div>
            <div class="app-slot"><div class="app-ph"></div><span>시계</span></div>
            <div class="app-slot"><div class="app-ph"></div><span>설정</span></div>
          </div>
        </div>
      </div>

      <!-- 장면 B: 브라우저 탭 + PNG 16px/32px 실물 크기 확인 -->
      <div class="scene-card">
        <div class="scene-label">브라우저 탭 · PNG 실물 크기</div>
        <div class="browser-chrome">
          <div class="browser-tabs">
            <div class="btab btab--active">
              <img class="fav-16" src="./${c.id}/favicon-16.png" width="16" height="16" alt="16px 파비콘" />
              <span>립랩 — 오늘의 연습</span>
              <span class="btab-x">×</span>
            </div>
            <div class="btab">
              <span class="btab-ph"></span>
              <span>새 탭</span>
            </div>
          </div>
          <div class="browser-url">liplab.kr/today</div>
        </div>

        <div class="png-verify">
          <div class="png-verify__title">PNG로 찍은 16px, 32px 실물 크기 확인</div>
          <div class="png-verify__row">
            <div class="png-box">
              <div class="png-stage png-stage--light">
                <img src="./${c.id}/favicon-16.png" width="16" height="16" alt="16px PNG 실물" />
              </div>
              <span>16px 실물</span>
            </div>
            <div class="png-box">
              <div class="png-stage png-stage--gray">
                <img src="./${c.id}/favicon-16.png" width="16" height="16" alt="16px PNG 회색 바탕" />
              </div>
              <span>16px 탭</span>
            </div>
            <div class="png-box">
              <div class="png-stage png-stage--light">
                <img src="./${c.id}/favicon-32.png" width="32" height="32" alt="32px PNG 실물" />
              </div>
              <span>32px 실물</span>
            </div>
            <div class="png-box">
              <div class="png-stage png-stage--gray">
                <img src="./${c.id}/favicon-32.png" width="32" height="32" alt="32px PNG 회색 바탕" />
              </div>
              <span>32px 북마크</span>
            </div>
          </div>
        </div>
      </div>

      <!-- 장면 C: 앱 왼쪽 사이드바 머리 (round5/web 실제 화면 위) -->
      <div class="scene-card scene-card--wide">
        <div class="scene-label">앱 왼쪽 사이드바 머리 (round5/web 실제 화면)</div>
        <div class="web-stage">
          <img class="web-stage__bg" src="./assets/web-sidebar-bg.png" alt="립랩 웹 실제 화면" />
          <div class="web-stage__brand">
            <img src="./${c.id}/lockup-ko.svg" alt="사이드바 립랩 로고" />
          </div>
        </div>
      </div>

      <!-- 장면 D: 시작 화면 -->
      <div class="scene-card">
        <div class="scene-label">시작 화면</div>
        <div class="splash-frame" style="background:${c.splashBg};">
          <div class="splash-center">
            ${splashContent}
          </div>
        </div>
      </div>

      <!-- 장면 E: 소개 페이지 머리줄 -->
      <div class="scene-card scene-card--landing">
        <div class="scene-label">소개 페이지 머리줄</div>
        <div class="landing-bar">
          <img class="landing-logo" src="./${c.id}/lockup-ko.svg" alt="소개 페이지 로고" />
          <nav class="landing-nav" aria-hidden="true">
            <span>이럴 때</span>
            <span>네 가지 연습</span>
            <span>소리 지도</span>
            <span>요금</span>
          </nav>
          <span class="landing-cta">5분 시작</span>
        </div>
        <div class="landing-hero-preview">
          <div class="lh-kicker">듣고, 보고, 말하는 소리 연습</div>
          <div class="lh-title">매일 5분, 내 귀와 눈에 맞추는 소리 훈련</div>
        </div>
      </div>
    </div>
  </section>`;
}

const html = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>립랩 로고 3차 · 순수 기하 도형 구성 3안 비교판</title>
  <style>
    @font-face {
      font-family: "Pretendard Variable";
      src: url("./assets/PretendardVariable.woff2") format("woff2-variations");
      font-weight: 400 800;
      font-display: swap;
    }

    :root {
      --bg: #F3F5F8;
      --surface: #FFFFFF;
      --surface-2: #F8FAFC;
      --ink: #101828;
      --ink-2: #4A5565;
      --ink-3: #6A7282;
      --brand: #155DFC;
      --line: rgba(16, 24, 40, 0.08);
      --line-strong: rgba(16, 24, 40, 0.14);
      --font: "Pretendard Variable", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif;
    }

    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: var(--font);
      background: var(--bg);
      color: var(--ink);
      -webkit-font-smoothing: antialiased;
      padding: 36px 40px 56px;
    }

    .page { max-width: 1520px; margin: 0 auto; }

    .board-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 24px;
      padding-bottom: 22px;
      margin-bottom: 26px;
      border-bottom: 1px solid var(--line-strong);
    }
    .board-head h1 {
      font-size: 27px;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.2;
    }
    .board-head p {
      font-size: 13.5px;
      color: var(--ink-2);
      margin-top: 6px;
    }
    .board-specs {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      font-size: 12px;
      color: var(--ink-2);
    }
    .board-specs span {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 6px 12px;
      font-weight: 600;
    }

    .rows { display: flex; flex-direction: column; gap: 28px; }

    .row {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: 24px;
      padding: 24px 26px 26px;
      box-shadow: 0 1px 2px rgba(16, 24, 40, 0.03), 0 10px 28px -12px rgba(16, 24, 40, 0.07);
    }

    .row-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      margin-bottom: 18px;
      flex-wrap: wrap;
    }
    .row-head__left { display: flex; align-items: center; gap: 14px; }
    .row-code {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: var(--ink);
      color: #FFFFFF;
      font-size: 14px;
      font-weight: 800;
      letter-spacing: -0.02em;
      flex-shrink: 0;
    }
    .row-title { font-size: 20px; font-weight: 800; letter-spacing: -0.025em; }
    .row-sub { font-size: 13px; color: var(--ink-2); margin-top: 2px; }
    .row-meta {
      font-size: 12px;
      color: var(--ink-3);
      font-weight: 500;
      background: var(--surface-2);
      border: 1px solid var(--line);
      padding: 7px 12px;
      border-radius: 10px;
    }

    /* Specimen strip */
    .specimen-grid {
      display: grid;
      grid-template-columns: 1.55fr 1fr;
      gap: 16px;
      margin-bottom: 14px;
    }
    .card {
      border-radius: 16px;
      padding: 18px 22px 16px;
      position: relative;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .card--white { background: #FFFFFF; border: 1px solid var(--line-strong); }
    .card--blue { background: var(--brand); color: #FFFFFF; }
    .chip {
      display: inline-block;
      align-self: flex-start;
      font-size: 11px;
      font-weight: 700;
      color: var(--ink-2);
      background: var(--surface-2);
      border: 1px solid var(--line);
      padding: 3px 9px;
      border-radius: 999px;
    }
    .chip--blue {
      color: #FFFFFF;
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.24);
    }

    .lockup-pair {
      display: flex;
      align-items: center;
      gap: 40px;
      padding: 20px 6px 18px;
      flex-wrap: wrap;
    }
    .lockup-main { height: 54px; width: auto; display: block; }
    .lockup-en { height: 54px; width: auto; display: block; }

    .lockup-pair--rev { gap: 26px; padding: 20px 2px 16px; }
    .rev-ko svg, .rev-en svg { height: 46px; width: auto; display: block; }
    .rev-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 1px solid rgba(255, 255, 255, 0.18);
      padding-top: 10px;
      font-size: 12px;
      color: rgba(255, 255, 255, 0.88);
      font-weight: 500;
    }
    .rev-sym svg { height: 26px; width: 26px; display: block; }

    .sub-strip {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      border-top: 1px solid var(--line);
      padding-top: 12px;
    }
    .sub-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      gap: 7px;
      background: var(--surface-2);
      border-radius: 10px;
      padding: 11px 10px 8px;
      min-height: 68px;
    }
    .sub-item span { font-size: 11px; color: var(--ink-3); font-weight: 600; }
    .sub-sym { height: 32px; width: 32px; display: block; }
    .sub-wm { height: 26px; width: auto; display: block; }
    .sub-wm-en { height: 24px; width: auto; display: block; }
    .sub-mono { height: 28px; width: auto; display: block; }

    /* Construction Blueprint */
    .construction-wrap {
      margin-bottom: 14px;
      border-radius: 14px;
      overflow: hidden;
      background: #FAFCFF;
    }
    .construction-img {
      width: 100%;
      height: auto;
      display: block;
    }

    /* Real-world scenes grid */
    .scenes-grid {
      display: grid;
      grid-template-columns: 222px 282px 320px 176px minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }
    .scene-card {
      background: var(--surface-2);
      border: 1px solid var(--line);
      border-radius: 16px;
      padding: 13px 14px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .scene-label { font-size: 11.5px; font-weight: 700; color: var(--ink-2); letter-spacing: -0.01em; }

    /* Scene A: Phone Home Screen */
    .phone-home {
      flex: 1;
      background: #E9EEF5;
      border-radius: 14px;
      padding: 10px 11px 12px;
      border: 1px solid rgba(16, 24, 40, 0.06);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .phone-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 10px;
      font-weight: 700;
      color: #4A5565;
      margin-bottom: 10px;
      padding: 0 2px;
    }
    .phone-dots { width: 24px; height: 6px; border-radius: 3px; background: rgba(16, 24, 40, 0.22); }
    .app-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 11px 8px; }
    .app-slot { display: flex; flex-direction: column; align-items: center; gap: 4px; }
    .app-slot span { font-size: 9.5px; color: #4A5565; font-weight: 600; }
    .app-slot--real span { color: var(--ink); font-weight: 700; }
    .app-ph { width: 38px; height: 38px; border-radius: 9px; background: #D0D7E2; }
    .app-icon-real {
      width: 38px;
      height: 38px;
      display: block;
      border-radius: 9px;
      box-shadow: 0 2px 6px rgba(16, 24, 40, 0.14);
    }

    /* Scene B: Browser tab + 16/32 PNG verify */
    .browser-chrome {
      background: #E5E9F0;
      border-radius: 10px;
      padding: 6px 6px 0;
      border: 1px solid rgba(16, 24, 40, 0.08);
      overflow: hidden;
    }
    .browser-tabs { display: flex; gap: 4px; align-items: flex-end; }
    .btab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 600;
      color: #6A7282;
      padding: 6px 9px;
      border-radius: 7px 7px 0 0;
    }
    .btab--active {
      background: #FFFFFF;
      color: var(--ink);
      flex: 1;
      min-width: 0;
      box-shadow: 0 -1px 2px rgba(16, 24, 40, 0.04);
    }
    .btab--active span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fav-16 { width: 16px; height: 16px; display: block; flex-shrink: 0; }
    .btab-x { margin-left: auto; color: #98A2B3; font-size: 12px; }
    .btab-ph { width: 12px; height: 12px; border-radius: 3px; background: #CBD3DF; }
    .browser-url {
      background: #FFFFFF;
      padding: 6px 10px;
      font-size: 11px;
      color: #6A7282;
      border-top: 1px solid #EEF1F5;
      margin: 0 -6px;
    }

    .png-verify {
      flex: 1;
      background: #FFFFFF;
      border: 1px solid var(--line);
      border-radius: 10px;
      padding: 10px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
    }
    .png-verify__title { font-size: 10.5px; font-weight: 700; color: var(--ink-2); }
    .png-verify__row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; align-items: end; }
    .png-box { display: flex; flex-direction: column; align-items: center; gap: 5px; }
    .png-box span { font-size: 9.5px; color: var(--ink-3); font-weight: 600; white-space: nowrap; }
    .png-stage {
      width: 48px;
      height: 44px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1px solid var(--line);
    }
    .png-stage--light { background: #FFFFFF; }
    .png-stage--gray { background: #E5E9F0; }
    .png-stage img { display: block; }

    /* Scene C: Real round5/web sidebar */
    .web-stage {
      position: relative;
      width: 100%;
      aspect-ratio: 640 / 420;
      border-radius: 12px;
      overflow: hidden;
      border: 1px solid var(--line-strong);
      background: #FFFFFF;
    }
    .web-stage__bg { width: 100%; height: 100%; object-fit: cover; display: block; }
    .web-stage__brand {
      position: absolute;
      left: 3.9%;
      top: 5.6%;
      height: 10.2%;
      display: flex;
      align-items: center;
    }
    .web-stage__brand img { height: 100%; width: auto; display: block; }

    /* Scene D: Splash Screen */
    .splash-frame {
      flex: 1;
      border-radius: 16px;
      border: 1px solid var(--line-strong);
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 185px;
      padding: 16px;
    }
    .splash-center { display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .splash-logo { height: 28px; width: auto; display: block; }
    .splash-logo--rev svg { height: 28px; width: auto; display: block; }
    .splash-tag { font-size: 10.5px; color: var(--ink-3); font-weight: 600; }
    .splash-tag--rev { color: rgba(255, 255, 255, 0.85); }

    /* Scene E: Landing Page Header */
    .landing-bar {
      background: #FFFFFF;
      border: 1px solid var(--line-strong);
      border-radius: 11px;
      padding: 9px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      min-width: 0;
    }
    .landing-logo { height: 21px; width: auto; display: block; flex-shrink: 0; }
    .landing-nav {
      display: flex;
      gap: 10px;
      font-size: 11px;
      font-weight: 600;
      color: var(--ink-2);
      white-space: nowrap;
      overflow: hidden;
    }
    .landing-cta {
      background: var(--brand);
      color: #FFFFFF;
      font-size: 11px;
      font-weight: 700;
      padding: 5px 10px;
      border-radius: 8px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .landing-hero-preview {
      flex: 1;
      background: linear-gradient(145deg, #F5F9FF 0%, #EAF2FF 100%);
      border: 1px solid rgba(21, 93, 252, 0.10);
      border-radius: 12px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 6px;
    }
    .lh-kicker { font-size: 11px; font-weight: 700; color: var(--brand); }
    .lh-title { font-size: 16px; font-weight: 800; letter-spacing: -0.025em; color: var(--ink); line-height: 1.35; }
  </style>
</head>
<body>
  <main class="page">
    <header class="board-head">
      <div>
        <h1>립랩 로고 3차 · 순수 기하 도형 구성 3안</h1>
        <p>원 · 반원 · 4분원 호 · 둥근 끝 선(round)만으로 격자 위 밑바닥부터 작도 · 가로획 -7% · 둥근 글자 +2.5% 오버슈트 · 면적 자간</p>
      </div>
      <div class="board-specs">
        <span>재료: 원 · 반원 · 4분원 호 · 둥근 선</span>
        <span>단색: #155DFC · #101828</span>
        <span>작도판(construction.svg) 포함</span>
      </div>
    </header>

    <div class="rows">
      ${CONCEPTS.map(renderRow).join('\n')}
    </div>
  </main>
</body>
</html>
`;

fs.writeFileSync(path.join(OUT_ROOT, 'index.html'), html);
console.log('Generated geometric index.html');
