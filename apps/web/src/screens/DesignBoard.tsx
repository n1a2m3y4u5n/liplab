import { useState } from 'react';
import { Doka, type DokaState } from '../components/Doka';
import { Logo } from '../components/Logo';
import { SoundMap } from '../components/SoundMap';
import { SAMPLE_AUDIOGRAM, SAMPLE_MASTERY } from '../data/sample'; // dev-only board

const STATES: { s: DokaState; label: string }[] = [
  { s: 'idle', label: '기본' },
  { s: 'listening', label: '듣는 중' },
  { s: 'watching', label: '따라 보는 중' },
  { s: 'correct', label: '맞음' },
  { s: 'retry', label: '다시' },
  { s: 'resting', label: '쉬는 중' },
  { s: 'cheer', label: '격려' },
];

const SWATCHES = [
  ['paper', '--paper'], ['surface', '--surface'], ['ink', '--ink'], ['ink-2', '--ink-2'], ['hairline', '--hairline'],
  ['coral · 낮은 소리', '--coral'], ['saffron · 중간 소리', '--saffron'], ['iris · 높은 소리', '--iris'],
  ['action', '--action'], ['correct', '--correct'], ['retry', '--retry'],
];

export function DesignBoard() {
  const [key, setKey] = useState(0);
  return (
    <main style={{ padding: 'var(--s-8) var(--gutter)', maxWidth: 1200, margin: '0 auto', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 'var(--s-10)' }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <h1 className="visually-hidden">디자인 보드</h1>
        <Logo height={40} />
        <button onClick={() => setKey((k) => k + 1)} style={{ minHeight: 44, padding: '0 16px', borderRadius: 12, border: '1px solid var(--hairline-strong)', background: 'var(--surface)' }}>다시 재생</button>
      </header>
      <section>
        <h2 style={{ fontSize: 'var(--fs-lg)', marginBottom: 'var(--s-4)' }}>DOKA 상태</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 'var(--s-4)' }}>
          {STATES.map(({ s, label }) => (
            <figure key={s + key} style={{ display: 'grid', justifyItems: 'center', gap: 8, padding: 'var(--s-4)', background: 'var(--surface)', borderRadius: 'var(--r-lg)', boxShadow: '0 0 0 1px var(--hairline)' }}>
              <Doka state={s} size={112} band={s === 'listening' ? 'high' : 'high'} />
              <figcaption style={{ fontSize: 'var(--fs-sm)', color: 'var(--ink-2)' }}>{label}</figcaption>
            </figure>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--s-6)', alignItems: 'end', marginTop: 'var(--s-6)' }}>
          {[24, 32, 48, 72, 160].map((n) => <Doka key={n} size={n} />)}
        </div>
      </section>
      <section>
        <h2 style={{ fontSize: 'var(--fs-lg)', marginBottom: 'var(--s-4)' }}>색</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 'var(--s-3)' }}>
          {SWATCHES.map(([n, v]) => (
            <div key={n} style={{ borderRadius: 'var(--r-md)', overflow: 'hidden', boxShadow: '0 0 0 1px var(--hairline)', background: 'var(--surface)' }}>
              <div style={{ height: 64, background: `var(${v})` }} />
              <div style={{ padding: '8px 12px', fontSize: 'var(--fs-xs)' }}><b>{n}</b><br /><span className="mono">{v}</span></div>
            </div>
          ))}
        </div>
      </section>
      <section key={key} style={{ background: 'var(--surface)', borderRadius: 'var(--r-lg)', padding: 'var(--s-6)', boxShadow: '0 0 0 1px var(--hairline)' }}>
        <h2 style={{ fontSize: 'var(--fs-lg)', marginBottom: 'var(--s-4)' }}>내 소리 지도</h2>
        <SoundMap mastery={SAMPLE_MASTERY} audiogram={SAMPLE_AUDIOGRAM} focus={['ㅅ', 'ㅈ', 'ㅊ']} reveal />
      </section>
    </main>
  );
}
