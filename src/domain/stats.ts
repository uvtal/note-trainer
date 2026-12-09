/** STATISTICS. Everything is calculated from the list of attempts. */
import { isUnder } from './timing';
import type { Attempt } from './types';

export const THRESHOLDS_SEC = [1, 1.5, 2, 3] as const;
export const RECENT_WINDOW = 15;

export interface Summary {
  total: number;
  correct: number;
  incorrect: number;
  /** 0..1, null when there are no attempts. */
  accuracy: number | null;
  average: number | null;
  median: number | null;
  /** Fastest CORRECT answer (a fast wrong guess is not a "best"). */
  best: number | null;
  averageCorrect: number | null;
  /** Number of answers that were correct AND under each threshold. */
  under: { seconds: number; count: number; share: number | null }[];
}

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function summarize(attempts: Attempt[]): Summary {
  const total = attempts.length;
  const times = attempts.map((a) => a.ms);
  const correctTimes = attempts.filter((a) => a.correct).map((a) => a.ms);
  const correct = correctTimes.length;
  return {
    total,
    correct,
    incorrect: total - correct,
    accuracy: total ? correct / total : null,
    average: mean(times),
    median: median(times),
    best: correct ? correctTimes.reduce((a, b) => Math.min(a, b)) : null,
    averageCorrect: mean(correctTimes),
    under: THRESHOLDS_SEC.map((seconds) => {
      const count = correctTimes.filter((ms) => isUnder(ms, seconds)).length;
      return { seconds, count, share: total ? count / total : null };
    }),
  };
}

export function byPosition(attempts: Attempt[]): Map<string, Attempt[]> {
  const map = new Map<string, Attempt[]>();
  for (const a of attempts) {
    const list = map.get(a.positionId);
    if (list) list.push(a);
    else map.set(a.positionId, [a]);
  }
  return map;
}

export function formatPercent(share: number | null): string {
  return share === null ? '–' : `${Math.round(share * 100)}%`;
}
