import { NavLink, Outlet, useLocation } from 'react-router';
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

export function AppShell() {
  const label = useProfile((p) => p.label);
  const initial = label?.trim()[0] ?? '나';
  const { pathname } = useLocation();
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
          {/* 보이는 글이 접근 이름에 그대로 들어가게(WCAG 2.5.3). 좁은 레일에서는 글이 숨어 '나'만 읽힌다 */}
          <NavLink to="/me" className={css.me}>
            <span className={css.avatar} aria-hidden>{initial}</span>
            <span className={css.meRail}>나</span>
            {/* 이름과 요금 안내를 한 문단으로(결정 0020) */}
            <span className={css.meText}><b>{label ?? '나'}</b> 지금은 모든 기능 무료</span>
          </NavLink>
        </div>
      </aside>

      <main id="main" className={css.main}>
        <Outlet />
      </main>

      <nav className={css.tabs} aria-label="주 메뉴" data-deep={!hub || undefined}>{items(css.tab)}</nav>
    </div>
  );
}
