import { NavLink, Outlet } from 'react-router';
import { CardsThree, ChartScatter, House, UserCircle, Waveform } from '@phosphor-icons/react';
import { Logo } from './Logo';
import { useProfile } from '../state/profile';
import { useSettings } from '../state/settings';
import css from './AppShell.module.css';

const NAV = [
  { to: '/', label: '오늘', Icon: House, end: true },
  { to: '/practice', label: '연습', Icon: Waveform },
  { to: '/cards', label: '카드', Icon: CardsThree },
  { to: '/records', label: '기록', Icon: ChartScatter },
];

export function AppShell() {
  const label = useProfile((p) => p.label);
  const initial = label?.trim()[0] ?? '나';
  // 필요한 것만 보기: the three places a person needs mid-conversation — today, cards, me
  const simple = useSettings((s) => s.simple);
  const nav = simple ? NAV.filter((n) => n.to === '/' || n.to === '/cards') : NAV;
  const tabs = simple ? [...nav, { to: '/me', label: '나', Icon: UserCircle, end: false }] : nav;
  return (
    <div className={css.shell}>
      <a className={css.skip} href="#main">본문으로 건너뛰기</a>
      <aside className={css.side} aria-label="주 메뉴">
        <div className={css.brand}><Logo height={26} /></div>
        <nav className={css.nav}>
          {nav.map(({ to, label, Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={css.item}>
              {({ isActive }) => (
                <>
                  <Icon size={26} weight={isActive ? 'fill' : 'regular'} aria-hidden />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className={css.sideFoot}>
          <NavLink to="/me" className={css.me}>
            <span className={css.avatar} aria-hidden>{initial}</span>
            <span className={css.meText}><b>{label ?? '나'}</b><small>베타 · 모든 기능 무료</small></span>
          </NavLink>
        </div>
      </aside>

      <header className={css.top}>
        <Logo height={22} />
        {!simple && (
          <NavLink to="/me" className={css.meBtn} aria-label="나: 프로필과 설정">
            <span className={css.avatar} aria-hidden>{initial}</span>
          </NavLink>
        )}
      </header>

      <main id="main" className={css.main}>
        <Outlet />
      </main>

      <nav className={css.tabs} aria-label="주 메뉴">
        {tabs.map(({ to, label, Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={css.tab}>
            {({ isActive }) => (
              <>
                <Icon size={26} weight={isActive ? 'fill' : 'regular'} aria-hidden />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
