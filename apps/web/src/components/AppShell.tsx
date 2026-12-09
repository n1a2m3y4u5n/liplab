import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { ChartScatter, ChatCircle, House, UserCircle, Waveform } from './icons/lite';
import { Logo } from './Logo';
import { useProfile } from '../state/profile';
import { useSettings } from '../state/settings';
import css from './AppShell.module.css';

/**
 * v6 정보 구조(결정 0024): 역할이 겹치지 않는 5대 최상위 화면.
 * 홈(/) · 훈련(/practice) · 대화(/cards) · 기록(/records) · 설정(/me).
 * 기존 URL을 그대로 최상위 허브로 연결하므로 모든 기존 주소가 100% 유지된다.
 */
type NavEntry = {
  to: string;
  label: string;
  group: 'main' | 'manage';
  Icon: typeof House;
  end: boolean;
};

const NAV: NavEntry[] = [
  { to: '/', label: '홈', group: 'main', Icon: House, end: true },
  { to: '/practice', label: '훈련', group: 'main', Icon: Waveform, end: false },
  { to: '/cards', label: '대화', group: 'main', Icon: ChatCircle, end: false },
  { to: '/records', label: '기록', group: 'manage', Icon: ChartScatter, end: false },
  { to: '/me', label: '설정', group: 'manage', Icon: UserCircle, end: false },
];

/** 포커스가 어디에도 없다(누른 링크가 화면과 함께 사라졌다) */
const lostFocus = () => {
  const a = document.activeElement;
  return !a || a === document.body || a === document.documentElement || !a.isConnected;
};

function useRouteNews(pathname: string) {
  const [news, setNews] = useState('');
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

  // 필요한 것만 보기: 매일 쓰는 세 곳(홈·대화·설정)만 남긴다
  const simple = useSettings((s) => s.simple);
  const nav = simple ? NAV.filter((n) => n.to === '/' || n.to === '/cards' || n.to === '/me') : NAV;

  // 휴대폰 하단 탭은 최상위 5개 허브에서만 보인다(세부 화면은 뒤로가기로 돌아가고 주 단추를 가리지 않는다)
  const hub = nav.some((n) => n.to === pathname);

  const mainNav = nav.filter((n) => n.group === 'main');
  const manageNav = nav.filter((n) => n.group === 'manage');

  const renderLink = ({ to, label: text, Icon, end }: NavEntry, cls: string, iconSize: number) => (
    <NavLink key={to} to={to} end={end} className={cls}>
      {({ isActive }) => (
        <>
          <Icon size={iconSize} weight={isActive ? 'fill' : 'regular'} aria-hidden />
          <span>{text}</span>
        </>
      )}
    </NavLink>
  );

  return (
    <div className={css.shell}>
      <a className={css.skip} href="#main">본문으로 건너뛰기</a>

      <aside className={css.side} aria-label="주 메뉴">
        <div className={css.brand}>
          <Link to="/" className={css.brandLink} aria-label="립랩 홈">
            <Logo height={24} />
          </Link>
        </div>

        <nav className={css.nav} aria-label="주 이동">
          <div className={css.group}>
            <span className={css.groupLabel} aria-hidden="true">매일 쓰기</span>
            {mainNav.map((n) => renderLink(n, css.item, 20))}
          </div>
          {manageNav.length > 0 && (
            <div className={css.group}>
              <span className={css.groupLabel} aria-hidden="true">내 정보</span>
              {manageNav.map((n) => renderLink(n, css.item, 20))}
            </div>
          )}
        </nav>

        <div className={css.sideFoot}>
          <Link to="/me/profile" className={css.me}>
            <span className={css.avatar} aria-hidden="true">{initial}</span>
            <span className={css.meRail}>프로필</span>
            <span className={css.meName}>{label ?? '나'}</span>
            <span className={css.free}>무료</span>
          </Link>
        </div>
      </aside>

      <div className={css.sheetWrap}>
        <main id="main" className={css.main}>
          <Outlet />
        </main>
      </div>

      <nav className={css.tabs} aria-label="주 메뉴" data-deep={!hub || undefined}>
        {nav.map((n) => renderLink(n, css.tab, 22))}
      </nav>
      <p className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">{news}</p>
    </div>
  );
}
