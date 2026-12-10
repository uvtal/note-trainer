import { describe, expect, it } from 'vitest';
import { PIECES } from '../src/songs/pieces';
import {
  chunkCount, emptyProgress, fadeOrder, hiddenAt, isDue, learned, levelCounts, newRound, nextLevel, noteLength,
  noteNumber, planTargets, press, progressKey, reviewed, spell, targetSteps, REVIEW_DAYS,
} from '../src/songs/songs';

const DAY = 86_400_000;

describe('note names', () => {
  it('reads names and spells them by key', () => {
    expect(noteNumber('C4')).toBe(60);
    expect(noteNumber('A#4')).toBe(70);
    expect(noteNumber('hello')).toBe(-1);
    // D minor: B flat is in the key signature, C sharp needs an accidental.
    expect(spell(70, 'Dm')).toEqual({ letter: 'B', octave: 4, draw: null });
    expect(spell(61, 'Dm')).toEqual({ letter: 'C', octave: 4, draw: '#' });
    expect(spell(71, 'Dm')).toEqual({ letter: 'B', octave: 4, draw: 'n' }); // B natural against the flat in the key
    // A flat major: E flat is in the key, D natural needs a natural sign.
    expect(spell(63, 'Ab')).toEqual({ letter: 'E', octave: 4, draw: null });
    expect(spell(62, 'Ab')).toEqual({ letter: 'D', octave: 4, draw: 'n' });
  });
  it('maps lengths to drawable notes', () => {
    expect([1, 2, 3, 4, 6, 8, 12, 16, 5].map((n) => noteLength(n))).toEqual([
      { duration: '16', dots: 0 }, { duration: '8', dots: 0 }, { duration: '8', dots: 1 }, { duration: 'q', dots: 0 },
      { duration: 'q', dots: 1 }, { duration: 'h', dots: 0 }, { duration: 'h', dots: 1 }, { duration: 'w', dots: 0 },
      { duration: 'q', dots: 0 },
    ]);
  });
});

describe('the passages', () => {
  const find = (piece: number, group: string, title: string) =>
    PIECES[piece].sections.find((s) => s.group === group && s.title === title)!;

  it('are cut from the MIDI files', () => {
    expect(PIECES[0].sections).toHaveLength(15); // fugue: 5 passages of 4 bars, 2 hands + both hands
    expect(PIECES[1].sections).toHaveLength(18); // rag: 6 passages, 2 hands + both hands
    // Fugue, left hand, bars 1-4: A G A F ... (bars of 15, 16, 8 and 8 notes)
    const fugue = find(0, 'Left hand', 'Bars 1–4');
    expect(fugue.steps).toHaveLength(47);
    expect(fugue.steps.slice(0, 4).map((s) => s.pitches[0])).toEqual([69, 67, 69, 65]);
    // The right hand is silent in bars 1-2: its first note is the answer, D5 C5 D5.
    expect(find(0, 'Right hand', 'Bars 1–4').steps.slice(0, 3).map((s) => s.pitches[0])).toEqual([74, 72, 74]);
    // Rag, left hand, bar 1: Eb2 + Eb3
    expect(find(1, 'Left hand', 'Bars 1–8').steps[0].pitches).toEqual([39, 51]);
    for (const p of PIECES) for (const s of p.sections) {
      expect(s.steps.every((st) => st.pitches.length > 0 && st.sixteenths >= 1)).toBe(true);
    }
  });
  it('are cut into parts that start at the first step and rise', () => {
    for (const p of PIECES) for (const s of p.sections) {
      expect(s.chunkStarts[0]).toBe(0);
      expect(s.chunkStarts.every((v, i) => i === 0 || v > s.chunkStarts[i - 1])).toBe(true);
      expect(s.chunkStarts[s.chunkStarts.length - 1]).toBeLessThan(s.steps.length);
    }
    expect(chunkCount(find(0, 'Left hand', 'Bars 1–4'))).toBe(6);
  });
  it('have a both-hands version of every passage', () => {
    for (const p of PIECES) {
      const separate = p.sections.filter((s) => s.group !== 'Both hands').map((s) => s.title);
      const both = p.sections.filter((s) => s.group === 'Both hands');
      expect(new Set(both.map((s) => s.title))).toEqual(new Set(separate));
      expect(p.sections.slice(-both.length).every((s) => s.group === 'Both hands')).toBe(true); // listed last
      for (const s of both) {
        expect(s.clef).toBe('grand');
        for (const st of s.steps) {
          // the notes of the two hands together are the notes of the step
          expect([...new Set([...(st.right ?? []), ...(st.left ?? [])])].sort((a, b) => a - b)).toEqual(st.pitches);
          expect(st.pitches.length).toBeGreaterThan(0);
        }
      }
    }
  });
  it('line the two hands up in time', () => {
    const rag = find(1, 'Both hands', 'Bars 1–8');
    const right = find(1, 'Right hand', 'Bars 1–8');
    const left = find(1, 'Left hand', 'Bars 1–8');
    expect(rag.steps.length).toBeGreaterThan(Math.max(right.steps.length, left.steps.length));
    expect(rag.steps.length).toBeLessThanOrEqual(right.steps.length + left.steps.length);
    // The first step is the left hand alone (Eb2 + Eb3); the right hand has no note yet.
    expect(rag.steps[0].left).toEqual([39, 51]);
    expect(rag.steps[0].right).toEqual([]);
    // Every note of each hand shows up in the combined passage, in order.
    const rightNotes = rag.steps.flatMap((s) => s.right ?? []);
    expect(rightNotes).toEqual(right.steps.flatMap((s) => s.pitches));
    const leftNotes = rag.steps.flatMap((s) => s.left ?? []);
    expect(leftNotes).toEqual(left.steps.flatMap((s) => s.pitches));
    // The fugue: the left hand plays alone for the first two bars.
    const fugue = find(0, 'Both hands', 'Bars 1–4');
    expect(fugue.steps.slice(0, 15).every((s) => (s.right ?? []).length === 0)).toBe(true);
  });
  it('skip the repeated bars of the rag and stop at bar 60', () => {
    const titles = PIECES[1].sections.filter((s) => s.group === 'Right hand').map((s) => s.title);
    expect(titles).toEqual(['Bars 1–8', 'Bars 9–16', 'Bars 17–24', 'Bars 25–32', 'Bars 49–56', 'Bars 57–60']);
  });
  it('have unique progress keys', () => {
    const keys = PIECES.flatMap((p) => p.sections.map((s) => progressKey(p, s)));
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('learning order', () => {
  it('goes part by part, then pairs, then the whole passage', () => {
    const plan = planTargets(4);
    expect(plan.map((t) => `${t.from}-${t.to}`)).toEqual(['0-0', '1-1', '0-1', '2-2', '1-2', '3-3', '2-3', '0-3']);
    expect(planTargets(1).map((t) => `${t.from}-${t.to}`)).toEqual(['0-0']);
    expect(planTargets(2).map((t) => `${t.from}-${t.to}`)).toEqual(['0-0', '1-1', '0-1']);
  });
  it('takes the right steps for a target', () => {
    const s = PIECES[0].sections.find((x) => x.group === 'Left hand' && x.title === 'Bars 1–4')!;
    const [a, b, c] = s.chunkStarts;
    expect(targetSteps(s, { from: 0, to: 0, title: '' })).toHaveLength(b - a);
    expect(targetSteps(s, { from: 1, to: 2, title: '' })[0]).toBe(s.steps[b]);
    expect(targetSteps(s, { from: 0, to: chunkCount(s) - 1, title: '' })).toHaveLength(s.steps.length);
    expect(c).toBeGreaterThan(b);
  });
});

describe('fading', () => {
  it('has levels that end with only the first note, then none', () => {
    expect(levelCounts(8)).toEqual([0, 2, 4, 6, 7, 8]);
    expect(levelCounts(5)).toEqual([0, 2, 3, 4, 5]);
    expect(levelCounts(1)).toEqual([0, 1]);
  });
  it('hides the first note last', () => {
    const order = fadeOrder(8, 7);
    expect(order).toHaveLength(8);
    expect(order[7]).toBe(0);
    expect([...order].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(fadeOrder(8, 7)).toEqual(order); // same seed, same order
    expect(hiddenAt(order, 7).has(0)).toBe(false); // only the first note is left
    expect(hiddenAt(order, 8).size).toBe(8);
  });
  it('moves up after a clean round and down after many mistakes', () => {
    expect(nextLevel(2, 6, 0)).toBe(3);
    expect(nextLevel(5, 6, 0)).toBe(6); // finished
    expect(nextLevel(2, 6, 1)).toBe(2);
    expect(nextLevel(2, 6, 2)).toBe(2);
    expect(nextLevel(2, 6, 3)).toBe(1);
    expect(nextLevel(0, 6, 5)).toBe(0);
  });
});

describe('playing a round', () => {
  const steps = [[69], [67], [60, 64]];
  it('goes through the steps and finishes', () => {
    let r = newRound();
    let out = press(r, steps, 69); expect(out.result).toBe('step'); r = out.round;
    out = press(r, steps, 67); expect(out.result).toBe('step'); r = out.round;
    out = press(r, steps, 64); expect(out.result).toBe('part'); r = out.round; // chord, first key
    out = press(r, steps, 64); expect(out.result).toBe('ignored'); r = out.round; // same key again
    out = press(r, steps, 60); expect(out.result).toBe('done'); r = out.round;
    expect(r.errors).toBe(0);
    expect(press(r, steps, 69).result).toBe('ignored');
  });
  it('counts a wrong note and reveals only that step', () => {
    let r = newRound();
    let out = press(r, steps, 69); r = out.round;
    out = press(r, steps, 70);
    expect(out.result).toBe('wrong');
    expect(out.round).toMatchObject({ index: 1, errors: 1, revealed: 1 });
    out = press(out.round, steps, 67);
    expect(out.result).toBe('step');
    expect(out.round).toMatchObject({ index: 2, errors: 1, revealed: null });
  });
});

describe('review after 1, 3 and 7 days', () => {
  it('schedules and reschedules', () => {
    const t0 = 1_000_000;
    let p = learned(emptyProgress(), t0, 8);
    expect(p.due).toBe(t0 + DAY);
    expect(isDue(p, t0 + DAY - 1)).toBe(false);
    expect(isDue(p, t0 + DAY)).toBe(true);
    expect(isDue(undefined, t0)).toBe(false);
    p = reviewed(p, true, t0 + DAY); expect(p.due - (t0 + DAY)).toBe(3 * DAY);
    p = reviewed(p, true, t0 + 4 * DAY); expect(p.due - (t0 + 4 * DAY)).toBe(7 * DAY);
    p = reviewed(p, false, t0 + 11 * DAY); expect([p.box, p.due - (t0 + 11 * DAY)]).toEqual([0, DAY]);
    let q = learned(emptyProgress(), t0, 8);
    for (let i = 0; i < 10; i++) q = reviewed(q, true, t0);
    expect(q.due - t0).toBe(REVIEW_DAYS[REVIEW_DAYS.length - 1] * DAY);
  });
});
