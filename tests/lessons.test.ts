import { describe, expect, it } from 'vitest';
import { dayStreak, finishLesson, minAnswers, partAt, pickForPart, planLesson, STAGES, unlockedStage, type LessonRecord } from '../src/domain/lessons';
import { byPosition } from '../src/domain/stats';
import { deserialize, emptyData, makeAttempt, serialize } from '../src/storage';

const [lines, spaces] = STAGES;
const answer = (id: string, ok = true, ms = 900) => {
  const p = STAGES[6].pool.find((x) => x.id === id)!;
  return makeAttempt(1, id, ok ? `${p.letter}${p.octave}` : 'C1', ms);
};
const many = (ids: string[], n: number, ok = true, ms = 900) => ids.flatMap((id) => Array.from({ length: n }, () => answer(id, ok, ms)));

describe('stages', () => {
  it('run treble, bass, mixed', () => {
    expect(STAGES.map((s) => s.pool.length)).toEqual([5, 9, 13, 5, 9, 13, 26]);
    expect(STAGES[3].pool.map((p) => `${p.letter}${p.octave}`)).toEqual(['G2', 'B2', 'D3', 'F3', 'A3']);
  });
  it('introduce a few notes at a time', () => {
    expect(planLesson(lines, new Map()).added).toHaveLength(3);
    const plan = planLesson(spaces, byPosition(many(lines.pool.map((p) => p.id), 6)));
    expect(plan.known).toHaveLength(5);
    expect(plan.added).toEqual(['treble-space-1', 'treble-space-2']);
  });
  it('lesson parts', () => {
    expect([0, 100, 200, 250, 290].map((t) => partAt(t, 300, true))).toEqual(['Warm-up', 'Strengthen', 'New notes', 'Challenge', null]);
    expect(partAt(200, 300, false)).toBe('Strengthen');
  });
  it('never repeats a note immediately', () => {
    const plan = planLesson(lines, new Map());
    for (const part of ['Warm-up', 'Strengthen', 'New notes', 'Challenge'] as const) {
      const shown: string[] = [];
      for (let i = 0; i < 200; i++) shown.push(pickForPart(plan, part, new Map(), 1, shown));
      expect(shown.some((s, i) => s === shown[i - 1])).toBe(false);
    }
  });
  it('passes only with all criteria', () => {
    const ids = lines.pool.map((p) => p.id);
    const good = many(ids, 8);
    const done = finishLesson(lines, good, good.slice(0, 7), byPosition(good), 5);
    expect([done.record.passed, done.record.streak]).toEqual([true, 7]);
    const slow = many(ids, 8, true, 2500);
    expect(finishLesson(lines, slow, [], byPosition(slow), 5).record.passed).toBe(false);
    const wrong = [...many(ids, 6), ...many(ids, 2, false)];
    expect(finishLesson(lines, wrong, [], byPosition(wrong), 5).record.passed).toBe(false);
    const partial = many(ids.slice(0, 3), 12);
    expect(finishLesson(lines, partial, [], byPosition(partial), 5).missing[0]).toContain('2 new notes');
  });
  it('scales the needed answers with the lesson length', () => {
    expect([60, 120, 180, 240, 300].map(minAnswers)).toEqual([6, 12, 18, 24, 30]);
    const ids = lines.pool.map((p) => p.id);
    const few = many(ids, 2); // 10 correct answers; the notes were already met in earlier lessons
    const history = byPosition(many(ids, 8));
    expect(finishLesson(lines, few, [], history, 5, 120).record.passed).toBe(false);
    expect(finishLesson(lines, few, [], history, 5, 60).record.passed).toBe(true);
    expect(finishLesson(lines, few, [], history, 5, 300).missing[0]).toContain('at least 30 answers (10)');
  });
  it('unlocks and counts days forgivingly', () => {
    const rec = (day: number, passed = false, stage = 1): LessonRecord =>
      ({ at: new Date(2026, 11, day, 12).getTime(), stage, total: 40, correct: 40, median: 900, streak: 5, passed });
    expect(unlockedStage([])).toBe(1);
    expect(unlockedStage([rec(1, true), rec(2, false, 2)])).toBe(2);
    const now = new Date(2026, 11, 10, 20).getTime();
    expect(dayStreak([rec(10), rec(9), rec(7), rec(4)], now)).toBe(3);
    expect(dayStreak([rec(5)], now)).toBe(0);
  });
  it('saves lessons, and reads data saved before lessons existed', () => {
    const data = { ...emptyData(), lessons: [{ at: 1, stage: 1, total: 1, correct: 1, median: 900, streak: 1, passed: false }] };
    expect(deserialize(serialize(data))).toEqual(data);
    expect(deserialize('{"version":1,"rows":[]}').lessons).toEqual([]);
  });
});
