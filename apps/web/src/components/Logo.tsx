import css from './Logo.module.css';

/**
 * 립랩(LIPLAB) 브랜드 마크 v6:
 * 입술 윤곽과 음향 파동을 결합한 기하학 심볼(옵틱 틸) + 한글 워드마크 '립랩'.
 */
export function Logo({ height = 24, compact = false }: { height?: number; compact?: boolean }) {
  const icon = Math.round(height * 1.05);
  return (
    <span className={css.logo} style={{ ['--logo-size' as string]: `${height}px` }} role="img" aria-label="립랩">
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 28 28"
        fill="none"
        className={css.mark}
        aria-hidden="true"
      >
        {/* 입모양과 음향 주파수 창을 형상화한 3개의 정밀 수직·아치 선 */}
        <path
          d="M3.5 14C6.5 8.8 10.2 6.5 14 6.5C17.8 6.5 21.5 8.8 24.5 14C21.5 19.2 17.8 21.5 14 21.5C10.2 21.5 6.5 19.2 3.5 14Z"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <line x1="10.2" y1="11.5" x2="10.2" y2="16.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <line x1="14" y1="9.5" x2="14" y2="18.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <line x1="17.8" y1="11.5" x2="17.8" y2="16.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      {!compact && <span className={css.word} data-logo-word aria-hidden="true">립랩</span>}
    </span>
  );
}
