/**
 * Korean phonemes on the speech banana (approximate; from the advisor-supplied chart, docs/00-discovery/advisor-feedback.md §2).
 * hz/db are coarse visual positions for counselling, NOT acoustic truth — pending SLP review.
 */
import type { Band } from '../components/Doka';

export type Phoneme = { id: string; label: string; hz: number; db: number; kind: 'vowel' | 'consonant' };

export const PHONEMES: Phoneme[] = [
  // low: nasals, liquid, vowel F1
  { id: 'u', label: 'ㅜ', hz: 300, db: 40, kind: 'vowel' },
  { id: 'eu', label: 'ㅡ', hz: 340, db: 46, kind: 'vowel' },
  { id: 'm', label: 'ㅁ', hz: 260, db: 50, kind: 'consonant' },
  { id: 'n', label: 'ㄴ', hz: 330, db: 55, kind: 'consonant' },
  { id: 'ng', label: 'ㅇ', hz: 420, db: 53, kind: 'consonant' },
  { id: 'o', label: 'ㅗ', hz: 450, db: 38, kind: 'vowel' },
  { id: 'eo', label: 'ㅓ', hz: 600, db: 37, kind: 'vowel' },
  { id: 'a', label: 'ㅏ', hz: 760, db: 36, kind: 'vowel' },
  { id: 'r', label: 'ㄹ', hz: 560, db: 47, kind: 'consonant' },
  // mid: stops, aspirates, h
  { id: 'b', label: 'ㅂ', hz: 1000, db: 46, kind: 'consonant' },
  { id: 'p', label: 'ㅍ', hz: 1350, db: 41, kind: 'consonant' },
  { id: 'g', label: 'ㄱ', hz: 1700, db: 45, kind: 'consonant' },
  { id: 'h', label: 'ㅎ', hz: 1900, db: 37, kind: 'consonant' },
  { id: 'k', label: 'ㅋ', hz: 2300, db: 41, kind: 'consonant' },
  { id: 'i', label: 'ㅣ', hz: 2600, db: 43, kind: 'vowel' },
  { id: 'd', label: 'ㄷ', hz: 2900, db: 45, kind: 'consonant' },
  { id: 't', label: 'ㅌ', hz: 3400, db: 40, kind: 'consonant' },
  // high: fricatives, affricates
  { id: 'j', label: 'ㅈ', hz: 3900, db: 35, kind: 'consonant' },
  { id: 'ch', label: 'ㅊ', hz: 4700, db: 33, kind: 'consonant' },
  { id: 's', label: 'ㅅ', hz: 6000, db: 29, kind: 'consonant' },
];

export function bandOf(hz: number): Band {
  if (hz < 900) return 'low';
  if (hz < 3500) return 'mid';
  return 'high';
}

export const BAND_LABEL: Record<Band, string> = { low: '낮은 소리', mid: '중간 소리', high: '높은 소리' };
