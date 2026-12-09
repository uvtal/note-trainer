import { describe, expect, it } from 'vitest';
import { noteWeight, pickNext } from '../src/domain/adaptive';
import { mastery } from '../src/domain/mastery';
import { activePositions, answerLetters, noteName } from '../src/domain/notes';
import { median, summarize } from '../src/domain/stats';
import { formatSec, isUnder, tapTime } from '../src/domain/timing';
import { deserialize, emptyData, makeAttempt, serialize } from '../src/storage';

const lines = activePositions('treble', 'lines');
const ids = lines.map((p) => p.id);
const answers = (id: string, n: number, ok: boolean, ms: number) => {
  const p = lines.find((l) => l.id === id)!;
  return Array.from({ length: n }, (_, i) => makeAttempt(i, id, ok ? p.letter : p.letter === 'C' ? 'D' : 'C', ms));
};
function seeded(seed = 1) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

describe('notes', () => {
  it('treble lines bottom to top', () => {
    expect(lines.map((p) => `${p.letter}${p.octave}`)).toEqual(['E4', 'G4', 'B4', 'D5', 'F5']);
    expect(lines.map((p) => noteName(p.letter, 'solfege'))).toEqual(['Mi', 'Sol', 'Si', 'Re', 'Fa']);
  });
  it('future sets', () => {
    const names = (c: 'treble' | 'bass', s: 'lines' | 'spaces') => activePositions(c, s).map((p) => p.letter).join('');
    expect(names('treble', 'spaces')).toBe('FACE');
    expect(names('bass', 'lines')).toBe('GBDFA');
    expect(names('bass', 'spaces')).toBe('ACEG');
    expect(answerLetters(activePositions('treble', 'both'))).toHaveLength(7);
  });
});

describe('timing and statistics', () => {
  it('uses the event time when plausible', () => {
    expect(tapTime(990, 1000)).toBe(990);
    expect(tapTime(0, 1000)).toBe(1000);
    expect(tapTime(1.7e12, 1000)).toBe(1000);
  });
  it('thresholds agree with the displayed value', () => {
    expect(formatSec(996)).toBe('1.00 sec');
    expect(isUnder(996, 1)).toBe(false);
    expect(isUnder(994, 1)).toBe(true);
  });
  it('summarizes', () => {
    const id = ids[0];
    const s = summarize([...answers(id, 1, true, 800), ...answers(id, 1, true, 1400), ...answers(id, 1, false, 500), ...answers(id, 1, true, 2500)]);
    expect([s.total, s.correct, s.incorrect, s.accuracy]).toEqual([4, 3, 1, 0.75]);
    expect(s.average).toBe(1300);
    expect(s.median).toBe(1100);
    expect(s.best).toBe(800); // the 500 ms wrong answer does not count
    expect(s.averageCorrect).toBeCloseTo(1566.67, 1);
    expect(s.under.map((u) => u.count)).toEqual([1, 2, 2, 3]);
    expect(median([])).toBeNull();
  });
  it('survives a save/load round trip', () => {
    const d = { ...emptyData(), attempts: answers(ids[2], 3, true, 812.3), sessionStart: 2 };
    d.settings.naming = 'letters';
    expect(deserialize(serialize(d))).toEqual(d);
  });
});

describe('keyboard answers', () => {
  it('need the exact key and survive saving', () => {
    const d5 = 'treble-line-4';
    expect(makeAttempt(1, d5, 'D5', 900).correct).toBe(true);
    expect(makeAttempt(1, d5, 'D4', 900).correct).toBe(false);
    expect(makeAttempt(1, d5, 'D', 900).correct).toBe(true); // name buttons / older data
    const data = { ...emptyData(), attempts: [makeAttempt(1, d5, 'D4', 900)] };
    expect(deserialize(serialize(data))).toEqual(data);
  });
});

describe('mastery', () => {
  const id = ids[0];
  it('needs repeated success', () => {
    expect(mastery(answers(id, 2, true, 500), 1)).toBe('Learning');
    expect(mastery(answers(id, 11, true, 500), 1)).toBe('Fast');
    expect(mastery(answers(id, 12, true, 500), 1)).toBe('Mastered');
    expect(mastery(answers(id, 20, true, 2000), 1)).toBe('Improving');
    expect(mastery(answers(id, 20, false, 500), 1)).toBe('Learning');
    expect(mastery([...answers(id, 20, true, 500), ...answers(id, 1, false, 500)], 1)).not.toBe('Mastered');
  });
});

describe('adaptive selection', () => {
  const history = new Map(ids.map((id) => [id, answers(id, 15, true, 600)]));
  history.set(ids[2], answers(ids[2], 15, false, 2500));
  history.set(ids[3], answers(ids[3], 15, true, 2500));
  const run = (n: number) => {
    const random = seeded(7);
    const shown: string[] = [];
    for (let i = 0; i < n; i++) shown.push(pickNext(ids, history, 1, shown, random));
    return shown;
  };
  it('orders weights: wrong > slow > mastered > 0', () => {
    const w = (id: string) => noteWeight(history.get(id)!, 1);
    expect(w(ids[2])).toBeGreaterThan(w(ids[3]));
    expect(w(ids[3])).toBeGreaterThan(w(ids[0]));
    expect(w(ids[0])).toBe(1);
  });
  it('recent mistakes matter more than old ones', () => {
    const good = answers(ids[0], 10, true, 600);
    const bad = answers(ids[0], 3, false, 600);
    expect(noteWeight([...good, ...bad], 1)).toBeGreaterThan(noteWeight([...bad, ...good], 1));
  });
  it('favours weak notes, keeps strong ones, never repeats', () => {
    const shown = run(20000);
    const count = (id: string) => shown.filter((s) => s === id).length / shown.length;
    console.log('share per note', ids.map((id) => `${id}: ${(count(id) * 100).toFixed(1)}%`).join(', '));
    expect(count(ids[2])).toBeGreaterThan(count(ids[3]));
    expect(count(ids[3])).toBeGreaterThan(count(ids[0]));
    for (const id of ids) expect(count(id)).toBeGreaterThan(0.05);
    expect(shown.some((s, i) => i > 0 && s === shown[i - 1])).toBe(false);
  });
});
