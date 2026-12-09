/**
 * ADAPTIVE SELECTION. Change the constants to tune it.
 *
 * weight = 1                          (floor: every note keeps appearing)
 *        + 4   * recent error rate    (newer attempts count more)
 *        + 2   * recent slowness      (0 at target, 1 at 3x target or slower)
 *        + 2   * lack of practice     (fades out after 10 attempts)
 *        + 1.5   if the latest answer was wrong
 */
import { RECENT_WINDOW } from './stats';
import type { Attempt } from './types';

export const TUNING = {
  base: 1,
  errorFactor: 4,
  slowFactor: 2,
  newFactor: 2,
  lastWrongBonus: 1.5,
  /** Each older attempt counts this much relative to the next newer one. */
  decay: 0.85,
  practiceNeeded: 10,
  /** Multiplier for the note shown two questions ago (limits A-B-A-B). */
  twoAgoPenalty: 0.5,
};

export function noteWeight(history: Attempt[], targetSec: number): number {
  const recent = history.slice(-RECENT_WINDOW).reverse(); // newest first
  const target = targetSec * 1000;
  let errors = 0, errorTotal = 0, slow = 0, slowTotal = 0;

  recent.forEach((a, age) => {
    const w = TUNING.decay ** age;
    errorTotal += w;
    if (!a.correct) {
      errors += w;
    } else {
      slowTotal += w;
      slow += w * Math.min(1, Math.max(0, (a.ms - target) / (2 * target)));
    }
  });

  const errorRate = errorTotal ? errors / errorTotal : 0;
  const slowness = slowTotal ? slow / slowTotal : 0;
  const lack = Math.max(0, TUNING.practiceNeeded - history.length) / TUNING.practiceNeeded;
  const lastWrong = recent.length && !recent[0].correct ? TUNING.lastWrongBonus : 0;

  return TUNING.base + TUNING.errorFactor * errorRate + TUNING.slowFactor * slowness + TUNING.newFactor * lack + lastWrong;
}

/**
 * Weighted random pick. The previous note is excluded (unless it is the only one).
 * `shownIds` is the list of notes already shown, oldest first.
 */
export function pickNext(
  ids: string[],
  historyById: Map<string, Attempt[]>,
  targetSec: number,
  shownIds: string[],
  random: () => number = Math.random,
): string {
  const previous = shownIds[shownIds.length - 1];
  const twoAgo = shownIds[shownIds.length - 2];
  const candidates = ids.length > 1 ? ids.filter((id) => id !== previous) : ids;
  const weights = candidates.map(
    (id) => noteWeight(historyById.get(id) ?? [], targetSec) * (id === twoAgo ? TUNING.twoAgoPenalty : 1),
  );

  let r = random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r < 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
