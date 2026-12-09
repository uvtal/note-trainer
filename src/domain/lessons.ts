/** LESSONS AND STAGES. Change the constants here to tune the course. */
import { pickNext } from './adaptive';
import { ALL_POSITIONS, type Clef, type PositionKind, type StaffPosition } from './notes';
import { median } from './stats';
import type { Attempt } from './types';

export const LESSON_SECONDS = 300;
export const PASS = { answers: 30, accuracy: 0.9, medianMs: 2000, perNote: 5 };

/** Answers needed to pass a lesson of this length (seconds); 30 for a full 5-minute lesson. */
export const minAnswers = (length: number) => Math.max(1, Math.round((PASS.answers * length) / LESSON_SECONDS));

export interface Stage {
  id: number;
  title: string;
  /** Notes this stage introduces. */
  fresh: StaffPosition[];
  /** Everything practised in this stage. */
  pool: StaffPosition[];
}

const of = (clef: Clef, ...kinds: PositionKind[]) =>
  ALL_POSITIONS.filter((p) => p.clef === clef && kinds.includes(p.kind));

function clefStages(clef: Clef, name: string, firstId: number): Stage[] {
  const lines = of(clef, 'line');
  const spaces = of(clef, 'space');
  const outside = of(clef, 'below', 'above');
  return [
    { id: firstId, title: `${name}: lines`, fresh: lines, pool: lines },
    { id: firstId + 1, title: `${name}: spaces`, fresh: spaces, pool: [...lines, ...spaces] },
    { id: firstId + 2, title: `${name}: above and below`, fresh: outside, pool: [...lines, ...spaces, ...outside] },
  ];
}

const treble = clefStages('treble', 'Treble', 1);
const bass = clefStages('bass', 'Bass', 4);
export const STAGES: Stage[] = [
  ...treble,
  ...bass,
  { id: 7, title: 'Both clefs mixed', fresh: [], pool: [...treble[2].pool, ...bass[2].pool] },
];

export interface LessonRecord {
  at: number;
  stage: number;
  total: number;
  correct: number;
  /** Typical (median) response time in ms. */
  median: number;
  /** Longest run of correct answers in the challenge part. */
  streak: number;
  passed: boolean;
}

export interface LessonPlan {
  stage: Stage;
  /** Notes met before this lesson. */
  known: string[];
  /** Notes introduced in this lesson (up to 2; 3 for the very first). */
  added: string[];
}

export function planLesson(stage: Stage, history: Map<string, Attempt[]>): LessonPlan {
  const met = (p: StaffPosition) => (history.get(p.id)?.length ?? 0) >= PASS.perNote;
  const known = stage.pool.filter(met).map((p) => p.id);
  const waiting = stage.pool.filter((p) => !met(p)).map((p) => p.id);
  const added = waiting.slice(0, known.length < 2 ? 3 : 2);
  return { stage, known, added };
}

export type Part = 'Warm-up' | 'Strengthen' | 'New notes' | 'Challenge';

/** Of a 5-minute lesson: 60 s warm-up, 120 s strengthen, 60 s new, 45 s challenge, 15 s summary. */
export function partAt(elapsed: number, length: number, hasNew: boolean): Part | null {
  const t = (elapsed / length) * 300;
  if (t < 60) return 'Warm-up';
  if (t < 180) return 'Strengthen';
  if (t < 240) return hasNew ? 'New notes' : 'Strengthen';
  if (t < 285) return 'Challenge';
  return null;
}

export function pickForPart(
  plan: LessonPlan,
  part: Part,
  history: Map<string, Attempt[]>,
  targetSec: number,
  shown: string[],
  random: () => number = Math.random,
): string {
  const all = [...plan.known, ...plan.added];
  const enough = (ids: string[]) => (ids.length >= 2 ? ids : all);
  if (part === 'Warm-up') {
    // Easy start: known notes, evenly.
    const ids = enough(plan.known).filter((id) => id !== shown[shown.length - 1]);
    return ids[Math.floor(random() * ids.length)];
  }
  if (part === 'New notes') {
    const previous = shown[shown.length - 1];
    // Alternate between a new note and a familiar one.
    const wantNew = !plan.added.includes(previous);
    const group = wantNew ? plan.added : plan.known;
    const ids = (group.length ? group : all).filter((id) => id !== previous);
    return pickNext(ids.length ? ids : all, history, targetSec, shown, random);
  }
  return pickNext(part === 'Strengthen' ? enough(plan.known) : all, history, targetSec, shown, random);
}

export function finishLesson(
  stage: Stage,
  answers: Attempt[],
  challenge: Attempt[],
  history: Map<string, Attempt[]>,
  at: number,
  length: number = LESSON_SECONDS,
): { record: LessonRecord; missing: string[] } {
  const correct = answers.filter((a) => a.correct).length;
  const typical = median(answers.map((a) => a.ms)) ?? 0;
  let run = 0, streak = 0;
  for (const a of challenge) {
    run = a.correct ? run + 1 : 0;
    streak = Math.max(streak, run);
  }

  const missing: string[] = [];
  const needed = minAnswers(length);
  if (answers.length < needed) missing.push(`at least ${needed} answers (${answers.length})`);
  if (!answers.length || correct / answers.length < PASS.accuracy) missing.push(`${PASS.accuracy * 100}% correct`);
  if (!answers.length || typical > PASS.medianMs) missing.push(`typical time up to ${PASS.medianMs / 1000} sec`);
  const unmet = stage.fresh.filter((p) => (history.get(p.id)?.length ?? 0) < PASS.perNote).length;
  if (unmet) missing.push(`more practice on ${unmet} new note${unmet > 1 ? 's' : ''}`);

  return {
    record: { at, stage: stage.id, total: answers.length, correct, median: typical, streak, passed: !missing.length },
    missing,
  };
}

/** Suggested next stage. No stage is locked; any stage may be started. */
export function unlockedStage(lessons: LessonRecord[]): number {
  const passed = lessons.filter((l) => l.passed).map((l) => l.stage);
  return Math.min(STAGES.length, Math.max(0, ...passed) + 1);
}

/** Practice days in a row; missing a single day does not break the chain. */
export function dayStreak(lessons: LessonRecord[], now: number): number {
  const dayNumber = (ms: number) => {
    const d = new Date(ms);
    return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000);
  };
  const days = [...new Set(lessons.map((l) => dayNumber(l.at)))].sort((a, b) => b - a);
  let previous = dayNumber(now), count = 0;
  for (const day of days) {
    if (previous - day > 2) break;
    count++;
    previous = day;
  }
  return count;
}
