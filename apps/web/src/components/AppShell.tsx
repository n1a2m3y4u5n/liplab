import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ChatCircle, Sun, User, Waveform } from './icons/lite';
import { Logo } from './Logo';
import { useProfile } from '../state/profile';
import { useSettings } from '../state/settings';
import css from './AppShell.module.css';

/** v4: 탭 4개(오늘·연습·대화·나). 기록은 나 안으로, 카드와 대화 준비는 대화로 합쳤다. */
const NAV = [
  { to: '/', label: '오늘', Icon: Sun, end: true },
  { to: '/practice', label: '학습', Icon: Waveform, end: false },
  { to: '/cards', label: '대화', Icon: ChatCircle, end: false },
  { to: '/me', label: '나', Icon: User, end: false },
];

/**
 * 화면이 바뀌면 화면 읽기 프로그램에 새 화면 이름(h1)을 한 번 알린다(접근성 채점 2026-12-09: 탭을 눌러도 아무 알림이 없었다).
 * 화면은 늦게 불러오므로 h1이 바뀔 때까지 잠깐(최대 2초) 기다린다. 처음 열 때는 알리지 않는다(문서 제목이 읽힌다).
 * 세부 화면으로 들어가 누른 링크가 사라져 포커스가 BODY로 떨어졌으면 새 화면의 h1로 옮긴다(접근성 3차 채점 7번, 2.4.3).
 * 탭 메뉴처럼 누른 것이 남아 있거나 화면이 스스로 포커스를 옮긴 때는 그대로 둔다.
 */
/** 포커스가 어디에도 없다(누른 링크가 화면과 함께 사라졌다) */
const lostFocus = () => { const a = document.activeElement; return !a || a === document.body || a === document.documentElement || !a.isConnected; };

function useRouteNews(pathname: string) {
  const [news, setNews] = useState('');
  // 마지막으로 본 경로. 처음 연 화면은 이 값과 같아서 알리지도, 포커스를 옮기지도 않는다
  // (개발 모드 StrictMode는 effect를 두 번 돌린다: '처음 한 번' 표시로는 둘째 실행을 이동으로 잘못 보았다)
  const seen = useRef(pathname);
  useEffect(() => {
    if (seen.current === pathname) return;
    seen.current = pathname;
    const before = document.querySelector('main h1')?.textContent ?? '';
    const t0 = performance.now();
    let raf = 0;
    setNews('');
    const look = () => {
      const h1 = document.querySelector('main h1');
      const name = h1?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      const waited = performance.now() - t0;
      if (name && (name !== before || waited > 400)) {
        setNews(`${name} 화면`);
        if (h1 instanceof HTMLElement && lostFocus()) {
          if (!h1.hasAttribute('tabindex')) h1.setAttribute('tabindex', '-1');
          h1.focus({ preventScroll: true });
        }
        return;
      }
      if (waited < 2000) raf = requestAnimationFrame(look);
    };
    raf = requestAnimationFrame(look);
    return () => cancelAnimationFrame(raf);
  }, [pathname]);
  return news;
}

export function AppShell() {
  const label = useProfile((p) => p.label);
  const initial = label?.trim()[0] ?? '나';
  const { pathname } = useLocation();
  const news = useRouteNews(pathname);
  // 필요한 것만 보기: 대화 중에 필요한 세 곳(오늘·대화·나)
  const simple = useSettings((s) => s.simple);
  const nav = simple ? NAV.filter((n) => n.to !== '/practice') : NAV;
  // 휴대폰 아래 탭은 네 첫 화면에서만. 세부 화면은 위의 '뒤로'로 돌아가고, 탭이 시작 단추를 가리지 않는다
  // (전문가 채점 2026-12-09: 63세 중도실청자·사용성 연구자가 '아래 메뉴가 단추를 가린다'를 첫째로 꼽음)
  const hub = nav.some((n) => n.to === pathname);
  // 기록 화면은 나에 속한다
  const meToo = (to: string) => (to === '/me' && pathname.startsWith('/records')) || undefined;
  const items = (cls: string) =>
    nav.map(({ to, label, Icon, end }) => (
      <NavLink key={to} to={to} end={end} className={cls} data-active={meToo(to)}>
        {({ isActive }) => (
          <>
            <Icon size={26} weight={isActive || meToo(to) ? 'fill' : 'regular'} aria-hidden />
            <span>{label}</span>
          </>
        )}
      </NavLink>
    ));
  return (
    <div className={css.shell}>
      <a className={css.skip} href="#main">본문으로 건너뛰기</a>
      <aside className={css.side} aria-label="주 메뉴">
        <div className={css.brand}><Logo height={26} /></div>
        <nav className={css.nav}>{items(css.item)}</nav>
        <div className={css.sideFoot}>
          {/* 보이는 글이 접근 이름에 그대로 들어가게(WCAG 2.5.3). 좁은 레일에서는 글이 숨어 '나'만 읽힌다.
              위 '나' 메뉴와 함께 켜지지 않게 NavLink가 아닌 Link(전문가 채점 2026-12-09: 두 곳이 동시에 보라로 켜졌다) */}
          <Link to="/me" className={css.me}>
            <span className={css.avatar} aria-hidden>{initial}</span>
            <span className={css.meRail}>나</span>
            {/* 이름 한 줄 + 오른쪽 '무료' 칩(두 줄로 꺾이던 '지금은 모든 기능 무료'를 줄임) */}
            <span className={css.meName}>{label ?? '나'}</span>
            <span className={css.free}><span className="visually-hidden">, 지금은 모든 기능 </span>무료</span>
          </Link>
        </div>
      </aside>

      <main id="main" className={css.main}>
        <Outlet />
      </main>

      <nav className={css.tabs} aria-label="주 메뉴" data-deep={!hub || undefined}>{items(css.tab)}</nav>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{news}</p>
    </div>
  );
}
