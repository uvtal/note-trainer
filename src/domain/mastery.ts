/** MASTERY LEVELS, judged on the most recent attempts of one staff position. */
import { isUnder } from './timing';
import type { Attempt } from './types';

export type Mastery = 'Learning' | 'Improving' | 'Fast' | 'Mastered';

export function mastery(history: Attempt[], targetSec: number): Mastery {
  const last = history.slice(-10);
  if (history.length < 5) return 'Learning';

  const share = (test: (a: Attempt) => boolean) => last.filter(test).length / last.length;
  const accuracy = share((a) => a.correct);
  if (accuracy < 0.8) return 'Learning';

  const underTarget = share((a) => a.correct && isUnder(a.ms, targetSec));
  const nearTarget = share((a) => a.correct && isUnder(a.ms, targetSec * 1.25));
  const lastThreeCorrect = history.slice(-3).every((a) => a.correct);

  if (history.length >= 12 && accuracy >= 0.9 && underTarget >= 0.8 && lastThreeCorrect) return 'Mastered';
  if (nearTarget >= 0.6) return 'Fast';
  return 'Improving';
}
