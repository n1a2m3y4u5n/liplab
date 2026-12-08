import { useMemo } from 'react';
import { fromIso } from '../../lib/dates';
import { phonemeMastery, usePractice } from '../../state/practice';
import { useProfile } from '../../state/profile';
import {
  calendar, confusions, dayIndex, phonemeStats, phonemeWeekly, sessionRows, totals,
  type Calendar,
} from '../../state/records';
import { earNotes, type EarNote } from '../../state/notes';

/**
 * Everything the records screens read, derived once per change of the practice log. `now` is taken when the log
 * changes (a screen left open past midnight keeps yesterday's "today" until the next session — acceptable).
 */
export function useRecords() {
  const sessions = usePractice((s) => s.sessions);
  return useMemo(() => {
    const now = Date.now();
    const cal = calendar(sessions, now);
    return {
      sessions,
      now,
      cal,
      rows: sessionRows(sessions, cal),
      totals: totals(sessions),
      mastery: phonemeMastery(sessions),
      stats: phonemeStats(sessions),
      weekly: phonemeWeekly(sessions, cal),
      confusions: confusions(sessions),
    };
  }, [sessions]);
}
export type Records = ReturnType<typeof useRecords>;

/** 내 귀 노트 device / mapping dates as context lines on the charts (only those inside the weeks shown). */
export function noteMarkers(notes: EarNote[], cal: Calendar) {
  return notes
    .filter((n) => n.kind === 'mapping' || n.kind === 'device')
    .map((n) => ({ idx: dayIndex(cal, fromIso(n.date)), label: n.kind === 'mapping' ? '조절' : '기기' }))
    .filter((m): m is { idx: number; label: string } => m.idx !== null && m.idx <= cal.todayIdx);
}
export const useNoteMarkers = (cal: Calendar) => {
  const notes = earNotes.use((s) => s.notes);
  return useMemo(() => noteMarkers(notes, cal), [notes, cal]);
};

/** The listener's own 호칭, for the report header; null = neutral copy. */
export const useLearnerLabel = () => useProfile((p) => (p.label && p.label.trim() ? p.label.trim() : null));
