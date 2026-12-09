import { Link } from 'react-router';

/** 아직 만들지 않은 하위 경로(연습·기록·로그인의 나머지 주소). 마스코트 없이 v4 오류 화면과 같은 모양. */
export function Placeholder({ title }: { title: string }) {
  return (
    <div style={{ minHeight: '70dvh', padding: 'var(--s-12) var(--gutter)', display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 'var(--s-3)', textAlign: 'center' }}>
      <span
        aria-hidden
        style={{ width: 120, height: 120, borderRadius: 36, display: 'grid', placeItems: 'center', marginBottom: 'var(--s-4)', background: 'var(--paper-2)', fontSize: '4rem', fontWeight: 900, color: 'var(--ink-3)' }}
      >
        …
      </span>
      <h1 style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.045em' }}>{title}</h1>
      <p style={{ color: 'var(--ink-2)', fontSize: 16 }}>이 화면은 만드는 중이에요.</p>
      <Link to="/" style={{ marginTop: 'var(--s-4)', minHeight: 'var(--touch)', display: 'inline-flex', alignItems: 'center', fontWeight: 700, color: 'var(--action-ink)' }}>
        오늘 화면으로
      </Link>
    </div>
  );
}
