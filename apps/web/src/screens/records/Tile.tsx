import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { PHONEMES } from '../../data/phonemes';
import type { PhonemeMastery } from '../../state/practice';
import css from './Tile.module.css';

export type Tone = 'sky' | 'peach' | 'mint' | 'lilac' | 'lemon';

/**
 * 타일(결정 0020 §4): 색 면 하나를 실제 재료(숫자, 그림, 첫 줄)로 채우고 이름은 아래에 한 줄. 아래 회색 설명은 없다.
 * 나 탭과 기록 화면이 같은 모양을 쓴다. 화면 낭독기 이름은 보이는 이름으로 시작하고(WCAG 2.5.3), 재료를 문장으로 푼
 * 나머지는 숨은 글로 그 뒤에 잇는다. aria-label로 보이는 글을 덮어쓰지 않는다.
 */
export function Tile({ to, name, tone, children, label, className, fill }: {
  to: string;
  name: string;
  tone: Tone;
  children: ReactNode;
  /** 화면 낭독기용 이름(재료 속 숫자를 문장으로). 보이는 이름으로 시작하면 그 뒤만 숨은 글로 붙인다 */
  label?: string;
  className?: string;
  /** 재료의 마지막 조각이 남은 높이를 채운다(두 조각: 위 알약, 아래 그림) */
  fill?: boolean;
}) {
  const rest = !label ? '' : label.startsWith(name) ? label.slice(name.length) : `, ${label}`;
  return (
    <Link to={to} className={`${css.tile} ${className ?? ''}`} data-tone={tone} data-fill={fill || undefined} viewTransition>
      <span className={css.face} aria-hidden={label ? true : undefined}>{children}</span>
      <span className={css.name}>{name}{rest && <span className="visually-hidden">{rest}</span>}</span>
    </Link>
  );
}

type State = PhonemeMastery['state'];
const ORDER: Record<State, number> = { familiar: 0, practicing: 1, new: 2 };

/** 소리 20개를 한 판에: 익숙해요(꽉 찬 보라), 연습 중(2px 보라 점선 테두리), 아직(테두리 없는 흰 칸). 색만이 아니라 모양으로도
 *  갈린다(WCAG 1.4.1). 익숙한 것부터, 같은 상태는 낮은 소리부터. */
export function MiniMap({ stateOf, letters }: { stateOf: (id: string) => State; letters?: boolean }) {
  const tiles = [...PHONEMES].sort((a, b) => ORDER[stateOf(a.id)] - ORDER[stateOf(b.id)] || a.hz - b.hz);
  return (
    <span className={css.map} data-letters={letters || undefined}>
      {tiles.map((p) => <i key={p.id} data-s={stateOf(p.id)}>{letters ? p.label : null}</i>)}
    </span>
  );
}
