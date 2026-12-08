import { Doka } from '../components/Doka';

export function Placeholder({ title }: { title: string }) {
  return (
    <div style={{ padding: 'var(--s-12) var(--gutter)', display: 'grid', justifyItems: 'center', gap: 'var(--s-4)', textAlign: 'center' }}>
      <Doka state="watching" size={120} />
      <h1 style={{ fontSize: 'var(--fs-xl)' }}>{title}</h1>
      <p style={{ color: 'var(--ink-2)' }}>이 화면은 만드는 중이에요.</p>
    </div>
  );
}
