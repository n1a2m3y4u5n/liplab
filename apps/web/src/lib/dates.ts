/**
 * Calendar helpers for records and charts. Local time, day arithmetic through the Date constructor
 * (never `+ 86_400_000`), so a day is always a calendar day.
 */
const WD = ['일', '월', '화', '수', '목', '금', '토'] as const;

export const startOfDay = (t: number | Date) => {
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** whole calendar days from a to b (b later = positive) */
export const daysBetween = (a: Date | number, b: Date | number) => {
  const x = startOfDay(a);
  const y = startOfDay(b);
  return Math.round((Date.UTC(y.getFullYear(), y.getMonth(), y.getDate()) - Date.UTC(x.getFullYear(), x.getMonth(), x.getDate())) / 86_400_000);
};
/** Monday 00:00 of the week containing `t` */
export const mondayOf = (t: number | Date) => {
  const d = startOfDay(t);
  return addDays(d, -((d.getDay() + 6) % 7));
};

const p2 = (n: number) => String(n).padStart(2, '0');
/** 12월 9일 */
export const fmtDay = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
/** 12.09 */
export const fmtDot = (d: Date) => `${d.getMonth() + 1}.${p2(d.getDate())}`;
/** 수 */
export const fmtWd = (d: Date) => WD[d.getDay()]!;
/** 2026-12-09 (input[type=date] value) */
export const fmtIso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
/** 2026.12.09 (printed report) */
export const fmtYmd = (d: Date) => `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`;
/** 2026-12-09 → local Date */
export const fromIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
};

/** A day from now on, in words: 오늘 · 내일 · 모레 · 12월 9일. */
export const aheadLabel = (t: number | Date, now: number | Date) => {
  const d = daysBetween(now, t);
  return d <= 0 ? '오늘' : d === 1 ? '내일' : d === 2 ? '모레' : fmtDay(new Date(t));
};
