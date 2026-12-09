import { beforeEach, describe, expect, it } from 'vitest';
import { earNotes, removeNote, restoreNote, type EarNote } from './notes';

const note = (id: string, title: string): EarNote => ({ id, kind: 'situation', date: '2026-12-09', title });

describe('내 귀 노트: 지우기와 되돌리기', () => {
  beforeEach(() => earNotes.set({ notes: [note('n1', '은행'), note('n2', '병원'), note('n3', '회의')] }));

  it('지운 노트를 같은 자리, 같은 id로 되살린다', () => {
    const gone = earNotes.get().notes[1]!;
    removeNote(gone.id);
    expect(earNotes.get().notes.map((n) => n.id)).toEqual(['n1', 'n3']);
    restoreNote(gone, 1);
    expect(earNotes.get().notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    expect(earNotes.get().notes[1]).toEqual(gone);
  });

  it('이미 있는 노트는 두 번 넣지 않는다', () => {
    restoreNote(note('n2', '병원'), 0);
    expect(earNotes.get().notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
  });

  it('자리가 범위를 벗어나면 끝(또는 처음)에 넣고, 자리가 없으면 맨 앞에 넣는다', () => {
    removeNote('n3');
    restoreNote(note('n3', '회의'), 99);
    expect(earNotes.get().notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
    removeNote('n1');
    restoreNote(note('n1', '은행'));
    expect(earNotes.get().notes.map((n) => n.id)).toEqual(['n1', 'n2', 'n3']);
  });
});
