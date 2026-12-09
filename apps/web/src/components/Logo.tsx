import css from './Logo.module.css';

/** 글자 로고 "liplab"(v4 시안): lip은 먹색, lab은 보라. 3D 마스코트 점은 2026-12-09 사용자 지시로 뺐다. */
export function Logo({ height = 24 }: { height?: number }) {
  return (
    <span className={css.logo} style={{ fontSize: height }} role="img" aria-label="립랩">
      <span aria-hidden>lip</span>
      <em aria-hidden>lab</em>
    </span>
  );
}
