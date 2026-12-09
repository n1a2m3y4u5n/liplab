import { Link } from 'react-router';
import css from './ConceptBar.module.css';

const ALL = [
  { id: 'a', name: 'A 무대' },
  { id: 'b', name: 'B 줄 보드' },
  { id: 'c', name: 'C 코치' },
] as const;

/** 시안 사이를 오가는 작은 띠(검토용, 개발·데모 빌드에만) */
export function ConceptBar({ at }: { at: 'a' | 'b' | 'c' }) {
  return (
    <nav className={css.bar} aria-label="시안 고르기">
      <span className={css.label}>시안</span>
      {ALL.map((c) => (
        <Link key={c.id} to={`/concept/${c.id}`} className={css.link} aria-current={at === c.id ? 'page' : undefined}>
          {c.name}
        </Link>
      ))}
    </nav>
  );
}
