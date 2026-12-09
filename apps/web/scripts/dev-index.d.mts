/** Types for dev-index.mjs (imported by apps/web/src/listen/devIndex.test.ts). */
export type Want = { voices: Set<string>; legacy?: boolean };
export type Ref = { id: string; ms: number; syl?: [number, number][]; qa?: string[] };
export type Index = Record<string, Record<string, Ref>>;
/** devClipsQa.json's `clips`: per clip id, the aligner's syllable timing and the read-back QA flags (ml/clip-qa). */
export type QaOverlay = Record<string, { syl?: [number, number][]; qa?: string[] }>;
export type ManifestClips = Record<string, Record<string, { id: string; ms: number; syl?: [number, number][] }>>;
export type Banks = { words?: { items: { word: string; alts?: string[] }[] }; sentences?: { items: { text: string }[] }; numbers?: { items: { text: string }[] }; pitch?: { items: { q: string; s: string }[] } };
export const VOICE_ORDER: string[];
export const PRACTICE_VOICES: string[];
export const LEGACY: [string[], string[]][];
export const SITUATIONS: Record<string, string[]>;
export function manifestKey(text: string): string;
export function syllableCount(text: string): number;
export function unitWants(banks: Banks): Map<string, Want>;
export function legacyWants(legacy?: [string[], string[]][]): Map<string, Want>;
export function situationWants(situations?: Record<string, string[]>): Map<string, Want>;
export function mergeWants(...maps: Map<string, Want>[]): Map<string, Want>;
export function buildIndex(clips: ManifestClips, wants: Map<string, Want>, exists?: (id: string) => boolean, qa?: QaOverlay): { index: Index; missing: string[] };
export function serialize(index: Index): string;
export const PATHS: { sound: string; out: string; banks: string; qa: string };
export function readBanks(dir?: string): Banks;
export function readQa(file?: string): QaOverlay;
export function main(): number;
export function generate(o?: { sound?: string; banks?: Banks; qa?: QaOverlay }): { text: string; index: Index; missing: string[] } | null;
