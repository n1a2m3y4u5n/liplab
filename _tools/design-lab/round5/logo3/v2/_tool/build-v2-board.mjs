import fs from 'node:fs';
import path from 'node:path';

const OUT_ROOT = 'D:/work/liplab-next/_tools/design-lab/round5/logo3/v2';
const REV_DIR = path.join(OUT_ROOT, '_tool', 'rev');

const CONCEPTS = [
  {
    id: '1',
    code: '01',
    title: '입술 모노그램 L·B',
    subtitle: '왼쪽 L 기둥과 열린 두 반원 입술(R=4.5u)이 발화 통로를 만드는 순수 기하 모노그램',
    meta: '32격자 · V 3.8u / H 3.53u(-7%) · 공유 R=4.5u(심볼·ㅂ·L) · +2.5% 오버슈트 · #155DFC + #101828',
    splashBg: '#FFFFFF',
    splashReversed: false,
  },
  {
    id: '2',
    code: '02',
    title: '열린 입술 ㅂ',
    subtitle: '한글 입술소리 ㅂ 그릇(R=5u) 안을 90° 4분원 입술 아치가 가로지르는 단색 기하 엠블럼',
    meta: '32격자 · V 4.0u / H 3.72u(-7%) · 공유 R=5u(심볼·ㅂ) + 90° 아치 R=10√2 · 단색 #155DFC',
    splashBg: '#155DFC',
    splashReversed: true,
  },
  {
    id: '3',
    code: '03',
    title: '입술 그릇 · 소리 돔',
    subtitle: '먹색 L-입술 그릇(R=6u)과 파랑 반원 소리 돔(R=6u)이 등간격(4.4u)으로 열리는 기하 구성',
    meta: '32격자 · V 3.6u / H 3.35u(-7%) · 공유 R=6u(돔·그릇·ㅂ·L·P) · +2.5% 오버슈트 · #101828 + #155DFC',
    splashBg: '#FFFFFF',
    splashReversed: false,
  },
];

// Reference common icons for the side-by-side anti-confusion audit strip
const COMMON_ICONS = [
  {
    label: '새로고침',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>`,
  },
  {
    label: '동기화',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/></svg>`,
  },
  {
    label: '메신저',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>`,
  },
  {
    label: '와이파이',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1" fill="currentColor"/></svg>`,
  },
  {
    label: 'Tailwind',
    svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 6c-2.67 0-4.33 1.33-5 4 1-1.33 2.17-1.83 3.5-1.5.76.19 1.31.74 1.91 1.35.98 1 2.12 2.15 4.59 2.15 2.67 0 4.33-1.33 5-4-1 1.33-2.17 1.83-3.5 1.5-.76-.19-1.31-.74-1.91-1.35C15.61 7.15 14.47 6 12 6zm-5 6c-2.67 0-4.33 1.33-5 4 1-1.33 2.17-1.83 3.5-1.5.76.19 1.31.74 1.91 1.35.98 1 2.12 2.15 4.59 2.15 2.67 0 4.33-1.33 5-4-1 1.33-2.17 1.83-3.5 1.5-.76-.19-1.31-.74-1.91-1.35C10.61 13.15 9.47 12 7 12z"/></svg>`,
  },
  {
    label: '물결',
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 8c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M2 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/></svg>`,
  },
];

function readRevSvg(name) {
  return fs
    .readFileSync(path.join(REV_DIR, name), 'utf8')
    .replace(/\r?\n\s*/g, ' ')
    .trim();
}

function renderCommonCompareStrip(c) {
  const refs = COMMON_ICONS.map(
    (ic) => `<div class="cmp-item"><div class="cmp-ic">${ic.svg}</div><span>${ic.label}</span></div>`
  ).join('');
  return `
    <div class="cmp-bar">
      <div class="cmp-title">흔한 아이콘 비교 검수 (겹침 없음 확인)</div>
      <div class="cmp-list">
        <div class="cmp-item cmp-item--ours">
          <div class="cmp-ic cmp-ic--ours"><img src="./${c.id}/symbol.svg" alt="안 ${c.id} 심볼" /></div>
          <span>립랩 ${c.code}안</span>
        </div>
        <span class="cmp-sep" aria-hidden="true">vs</span>
        ${refs}
      </div>
    </div>`;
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
            <span>영문 (LIPLAB)</span>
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

    <!-- 2. 흔한 아이콘 비교 검수 + 기하 작도판 (construction.svg) -->
    ${renderCommonCompareStrip(c)}
    <div class="construction-wrap">
      <img class="construction-img" src="./${c.id}/construction.svg" alt="안 ${c.id} 기하 작도판" />
    </div>

    <!-- 3. 쓰임 장면 5종 + PNG 16/32 실물 크기 확인 -->
    <div class="scenes-grid">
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

      <div class="scene-card scene-card--wide">
        <div class="scene-label">앱 왼쪽 사이드바 머리 (round5/web 실제 화면)</div>
        <div class="web-stage">
          <img class="web-stage__bg" src="./assets/web-sidebar-bg.png" alt="립랩 웹 실제 화면" />
          <div class="web-stage__brand">
            <img src="./${c.id}/lockup-ko.svg" alt="사이드바 립랩 로고" />
          </div>
        </div>
      </div>

      <div class="scene-card">
        <div class="scene-label">시작 화면</div>
        <div class="splash-frame" style="background:${c.splashBg};">
          <div class="splash-center">
            ${splashContent}
          </div>
        </div>
      </div>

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
  <title>립랩 로고 3차 v2 · 순수 기하 도형 구성 3안 비교판</title>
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
    .board-head h1 { font-size: 27px; font-weight: 800; letter-spacing: -0.03em; line-height: 1.2; }
    .board-head p { font-size: 13.5px; color: var(--ink-2); margin-top: 6px; }
    .board-specs { display: flex; gap: 8px; flex-wrap: wrap; font-size: 12px; color: var(--ink-2); }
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

    .row-head { display: flex; align-items: center; justify-content: space-between; gap: 20px; margin-bottom: 18px; flex-wrap: wrap; }
    .row-head__left { display: flex; align-items: center; gap: 14px; }
    .row-code {
      display: inline-flex; align-items: center; justify-content: center;
      width: 36px; height: 36px; border-radius: 10px;
      background: var(--ink); color: #FFFFFF; font-size: 14px; font-weight: 800; flex-shrink: 0;
    }
    .row-title { font-size: 20px; font-weight: 800; letter-spacing: -0.025em; }
    .row-sub { font-size: 13px; color: var(--ink-2); margin-top: 2px; }
    .row-meta {
      font-size: 12px; color: var(--ink-3); font-weight: 500;
      background: var(--surface-2); border: 1px solid var(--line); padding: 7px 12px; border-radius: 10px;
    }

    .specimen-grid { display: grid; grid-template-columns: 1.55fr 1fr; gap: 16px; margin-bottom: 14px; }
    .card { border-radius: 16px; padding: 18px 22px 16px; display: flex; flex-direction: column; justify-content: space-between; }
    .card--white { background: #FFFFFF; border: 1px solid var(--line-strong); }
    .card--blue { background: var(--brand); color: #FFFFFF; }
    .chip {
      display: inline-block; align-self: flex-start; font-size: 11px; font-weight: 700;
      color: var(--ink-2); background: var(--surface-2); border: 1px solid var(--line); padding: 3px 9px; border-radius: 999px;
    }
    .chip--blue { color: #FFFFFF; background: rgba(255, 255, 255, 0.16); border-color: rgba(255, 255, 255, 0.24); }

    .lockup-pair { display: flex; align-items: center; gap: 40px; padding: 20px 6px 18px; flex-wrap: wrap; }
    .lockup-main, .lockup-en { height: 54px; width: auto; display: block; }
    .lockup-pair--rev { gap: 26px; padding: 20px 2px 16px; }
    .rev-ko svg, .rev-en svg { height: 46px; width: auto; display: block; }
    .rev-foot {
      display: flex; align-items: center; justify-content: space-between;
      border-top: 1px solid rgba(255, 255, 255, 0.18); padding-top: 10px;
      font-size: 12px; color: rgba(255, 255, 255, 0.88); font-weight: 500;
    }
    .rev-sym svg { height: 26px; width: 26px; display: block; }

    .sub-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; border-top: 1px solid var(--line); padding-top: 12px; }
    .sub-item {
      display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 7px;
      background: var(--surface-2); border-radius: 10px; padding: 11px 10px 8px; min-height: 68px;
    }
    .sub-item span { font-size: 11px; color: var(--ink-3); font-weight: 600; }
    .sub-sym { height: 32px; width: 32px; display: block; }
    .sub-wm { height: 26px; width: auto; display: block; }
    .sub-wm-en { height: 24px; width: auto; display: block; }
    .sub-mono { height: 28px; width: auto; display: block; }

    /* Common Icon Anti-Confusion Bar */
    .cmp-bar {
      display: flex; align-items: center; justify-content: space-between; gap: 16px;
      background: var(--surface-2); border: 1px solid var(--line); border-radius: 12px;
      padding: 10px 16px; margin-bottom: 12px;
    }
    .cmp-title { font-size: 11.5px; font-weight: 700; color: var(--ink-2); white-space: nowrap; }
    .cmp-list { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .cmp-sep { font-size: 11px; font-weight: 800; color: var(--ink-3); text-transform: uppercase; }
    .cmp-item { display: flex; align-items: center; gap: 7px; font-size: 11px; color: var(--ink-3); font-weight: 600; }
    .cmp-item--ours {
      background: #FFFFFF; border: 1px solid rgba(21, 93, 252, 0.28);
      padding: 4px 10px 4px 6px; border-radius: 8px; color: var(--ink); font-weight: 700;
    }
    .cmp-ic { width: 22px; height: 22px; display: flex; align-items: center; justify-content: center; color: #64748B; }
    .cmp-ic svg { width: 19px; height: 19px; display: block; }
    .cmp-ic--ours { width: 24px; height: 24px; }
    .cmp-ic--ours img { width: 24px; height: 24px; display: block; }

    /* Construction Blueprint */
    .construction-wrap { margin-bottom: 14px; border-radius: 14px; overflow: hidden; background: #FAFCFF; }
    .construction-img { width: 100%; height: auto; display: block; }

    /* Real-world scenes */
    .scenes-grid { display: grid; grid-template-columns: 222px 282px 320px 176px minmax(0, 1fr); gap: 14px; align-items: stretch; }
    .scene-card {
      background: var(--surface-2); border: 1px solid var(--line); border-radius: 16px;
      padding: 13px 14px 14px; display: flex; flex-direction: column; gap: 10px; min-width: 0;
    }
    .scene-label { font-size: 11.5px; font-weight: 700; color: var(--ink-2); }

    .phone-home {
      flex: 1; background: #E9EEF5; border-radius: 14px; padding: 10px 11px 12px;
      border: 1px solid rgba(16, 24, 40, 0.06); display: flex; flex-direction: column; justify-content: space-between;
    }
    .phone-bar { display: flex; justify-content: space-between; align-items: center; font-size: 10px; font-weight: 700; color: #4A5565; margin-bottom: 10px; padding: 0 2px; }
    .phone-dots { width: 24px; height: 6px; border-radius: 3px; background: rgba(16, 24, 40, 0.22); }
    .app-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 11px 8px; }
    .app-slot { display: flex; flex-direction: column; align-items: center; gap: 4px; }
    .app-slot span { font-size: 9.5px; color: #4A5565; font-weight: 600; }
    .app-slot--real span { color: var(--ink); font-weight: 700; }
    .app-ph { width: 38px; height: 38px; border-radius: 9px; background: #D0D7E2; }
    .app-icon-real { width: 38px; height: 38px; display: block; border-radius: 9px; box-shadow: 0 2px 6px rgba(16, 24, 40, 0.14); }

    .browser-chrome { background: #E5E9F0; border-radius: 10px; padding: 6px 6px 0; border: 1px solid rgba(16, 24, 40, 0.08); overflow: hidden; }
    .browser-tabs { display: flex; gap: 4px; align-items: flex-end; }
    .btab { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 600; color: #6A7282; padding: 6px 9px; border-radius: 7px 7px 0 0; }
    .btab--active { background: #FFFFFF; color: var(--ink); flex: 1; min-width: 0; box-shadow: 0 -1px 2px rgba(16, 24, 40, 0.04); }
    .btab--active span:first-of-type { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fav-16 { width: 16px; height: 16px; display: block; flex-shrink: 0; }
    .btab-x { margin-left: auto; color: #98A2B3; font-size: 12px; }
    .btab-ph { width: 12px; height: 12px; border-radius: 3px; background: #CBD3DF; }
    .browser-url { background: #FFFFFF; padding: 6px 10px; font-size: 11px; color: #6A7282; border-top: 1px solid #EEF1F5; margin: 0 -6px; }

    .png-verify { flex: 1; background: #FFFFFF; border: 1px solid var(--line); border-radius: 10px; padding: 10px; display: flex; flex-direction: column; justify-content: space-between; gap: 8px; }
    .png-verify__title { font-size: 10.5px; font-weight: 700; color: var(--ink-2); }
    .png-verify__row { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; align-items: end; }
    .png-box { display: flex; flex-direction: column; align-items: center; gap: 5px; }
    .png-box span { font-size: 9.5px; color: var(--ink-3); font-weight: 600; white-space: nowrap; }
    .png-stage { width: 48px; height: 44px; border-radius: 8px; display: flex; align-items: center; justify-content: center; border: 1px solid var(--line); }
    .png-stage--light { background: #FFFFFF; }
    .png-stage--gray { background: #E5E9F0; }
    .png-stage img { display: block; }

    .web-stage { position: relative; width: 100%; aspect-ratio: 640 / 420; border-radius: 12px; overflow: hidden; border: 1px solid var(--line-strong); background: #FFFFFF; }
    .web-stage__bg { width: 100%; height: 100%; object-fit: cover; display: block; }
    .web-stage__brand { position: absolute; left: 3.9%; top: 5.6%; height: 10.2%; display: flex; align-items: center; }
    .web-stage__brand img { height: 100%; width: auto; display: block; }

    .splash-frame { flex: 1; border-radius: 16px; border: 1px solid var(--line-strong); display: flex; align-items: center; justify-content: center; min-height: 185px; padding: 16px; }
    .splash-center { display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .splash-logo { height: 28px; width: auto; display: block; }
    .splash-logo--rev svg { height: 28px; width: auto; display: block; }
    .splash-tag { font-size: 10.5px; color: var(--ink-3); font-weight: 600; }
    .splash-tag--rev { color: rgba(255, 255, 255, 0.85); }

    .landing-bar { background: #FFFFFF; border: 1px solid var(--line-strong); border-radius: 11px; padding: 9px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 0; }
    .landing-logo { height: 21px; width: auto; display: block; flex-shrink: 0; }
    .landing-nav { display: flex; gap: 10px; font-size: 11px; font-weight: 600; color: var(--ink-2); white-space: nowrap; overflow: hidden; }
    .landing-cta { background: var(--brand); color: #FFFFFF; font-size: 11px; font-weight: 700; padding: 5px 10px; border-radius: 8px; white-space: nowrap; flex-shrink: 0; }
    .landing-hero-preview {
      flex: 1; background: linear-gradient(145deg, #F5F9FF 0%, #EAF2FF 100%);
      border: 1px solid rgba(21, 93, 252, 0.10); border-radius: 12px; padding: 18px;
      display: flex; flex-direction: column; justify-content: center; gap: 6px;
    }
    .lh-kicker { font-size: 11px; font-weight: 700; color: var(--brand); }
    .lh-title { font-size: 16px; font-weight: 800; letter-spacing: -0.025em; color: var(--ink); line-height: 1.35; }
  </style>
</head>
<body>
  <main class="page">
    <header class="board-head">
      <div>
        <h1>립랩 로고 3차 v2 · 순수 기하 도형 작도 3안</h1>
        <p>글꼴 path 0% · 원·반원·4분원 호·둥근 선(round)만으로 격자 위 작도 · 가로획 -7% · +2.5% 오버슈트 · 면적 자간 · 흔한 아이콘 비교 검수</p>
      </div>
      <div class="board-specs">
        <span>글꼴 path 미사용 (비례 참고만)</span>
        <span>흔한 아이콘 6종 겹침 검수</span>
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
console.log('Generated v2/index.html');
