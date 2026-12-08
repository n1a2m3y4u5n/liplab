import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog, Voice } from '../state/practice';
import { checkSession } from '../state/sync';
import { STEPS, type UnitId } from './bank';
import { buildDeck, type Card } from './deck';
import { score, trialsFor, type Answer } from './log';

const ALL: Voice[] = ['f1', 'm1', 'f2', 'm2'];
const NOW = Date.UTC(2026, 11, 9, 3);

const session = (unit: string, trials: TrialLog[]): SessionLog => ({
  id: `u${NOW.toString(36)}`, unit, title: '낱말 · 1음절', focus: '1음절', startedAt: NOW - 60_000, endedAt: NOW, effort: null, trials,
});

/** Every way to answer a card: each option; for numbers also typed right, typed near, left blank, and absurdly long. */
function answers(c: Card): Answer[] {
  const ch = c.choice;
  if (ch.kind === 'word') return ch.options.map((picked) => ({ kind: 'word', picked }));
  if (ch.kind === 'sentence') return ch.options.map((_, i) => ({ kind: 'sentence', picked: i }));
  if (ch.kind === 'pick') return ch.options.map((_, i) => ({ kind: 'pick', picked: i }));
  const groups = c.item.kind === 'number' ? c.item.groups : [];
  return [
    ...ch.options.map((_, i): Answer => ({ kind: 'number', picked: i })),
    { kind: 'typed', heard: groups.map((g) => g.value) },
    { kind: 'typed', heard: ch.options.find((_, i) => i !== ch.answer)?.values ?? [] },
    { kind: 'typed', heard: groups.map(() => null) },
    { kind: 'typed', heard: groups.map(() => 987654321) },
  ];
}

describe('unit trials in the practice log', () => {
  for (const unit of ['L0', 'L1', 'L4', 'L5', 'L6', 'L7'] as UnitId[]) {
    for (const step of STEPS[unit]) {
      it(`${unit} ${step.label}: every answer makes trials the server accepts`, () => {
        const deck = buildDeck({ unit, step: step.id, seed: 11, voicesOf: () => ALL, size: 99 });
        expect(deck.length).toBeGreaterThan(0);
        for (const card of deck) {
          for (const a of answers(card)) {
            const trials = trialsFor({ card, answer: a, at: NOW - 1000, ms: 2300.4, hinted: false, ...(step.id === 'noise' ? { snr: 4 } : {}) });
            expect(trials.length, card.key).toBeGreaterThan(0);
            const s = session(`${unit.toLowerCase()}:${step.id}`, trials);
            expect(checkSession(s, NOW), `${card.key} ${JSON.stringify(a)} ${JSON.stringify(trials)}`).toBe('ok');
            // the log agrees with the score: the item is right exactly when every trial is
            expect(trials.every((t) => t.correct), card.key).toBe(score(card, a).ok);
          }
        }
      });
    }
  }

  it('a sentence logs one trial per keyword, with item id + slot as the contrast', () => {
    const deck = buildDeck({ unit: 'L5', step: 'sentence', seed: 5, voicesOf: () => ALL, size: 99 });
    const card = deck.find((c) => c.item.id === 's-01')!;
    const ch = card.choice;
    if (ch.kind !== 'sentence') throw new Error('sentence card');
    const half = ch.options.findIndex((o) => o.heard[0] !== '따뜻한' && o.heard[1] === '물');
    const t = trialsFor({ card, answer: { kind: 'sentence', picked: half }, at: NOW, ms: 1, hinted: true });
    expect(t.map((x) => [x.contrast, x.correct, x.hinted])).toEqual([['s-01.1', false, true], ['s-01.2', true, true]]);
  });

  it('a typed time logs hour and minute apart', () => {
    const deck = buildDeck({ unit: 'L7', step: 'time', seed: 5, voicesOf: () => ALL, size: 99 });
    const card = deck.find((c) => c.item.id === 'n2-04')!;
    const t = trialsFor({ card, answer: { kind: 'typed', heard: [6, 15] }, at: NOW, ms: 1, hinted: false });
    expect(t.map((x) => [x.contrast, x.answer, x.picked, x.correct])).toEqual([['n2-04.1', '여섯', '여섯', true], ['n2-04.2', '오십', '십오', false]]);
    expect(t[0]!.options).toHaveLength(2);
  });

  it('a pick logs one trial whose options are the keys shown, and the synth marker voice', () => {
    const deck = buildDeck({ unit: 'L0', step: 'identify', seed: 7, voicesOf: () => [], size: 99 });
    const card = deck[0]!;
    const ch = card.choice;
    if (ch.kind !== 'pick') throw new Error('pick card');
    const wrong = ch.options.findIndex((_, i) => i !== ch.answer);
    const t = trialsFor({ card, answer: { kind: 'pick', picked: wrong }, at: NOW, ms: 900, hinted: false });
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ contrast: card.item.id, options: ch.options, answer: ch.options[ch.answer], picked: ch.options[wrong], correct: false, voice: 'synth' });
    expect(score(card, { kind: 'pick', picked: ch.answer }).ok).toBe(true);
  });

  it('L6 소음 logs the level it was played at on every keyword trial', () => {
    const deck = buildDeck({ unit: 'L6', step: 'noise', seed: 5, voicesOf: () => ALL, size: 99 });
    const card = deck.find((c) => c.item.id === 'n-s-01')!;
    const ch = card.choice;
    if (ch.kind !== 'sentence') throw new Error('sentence card');
    const t = trialsFor({ card, answer: { kind: 'sentence', picked: ch.answer }, at: NOW, ms: 1, hinted: false, snr: 7 });
    expect(t.map((x) => [x.contrast, x.snr])).toEqual([['n-s-01.1', 7], ['n-s-01.2', 7]]);
    expect(checkSession(session('l6:noise', t), NOW)).toBe('ok');
  });
});
