import type { Clef, Letter, NamingSystem, PositionSet } from './notes';

export interface Attempt {
  /** Date/time, milliseconds since 1970. */
  at: number;
  positionId: string;
  clef: Clef;
  correctNote: Letter;
  selected: Letter;
  /** Set for keyboard answers, where the exact key matters. */
  selectedOctave?: number;
  /** A black key was played on a real piano. */
  selectedSharp?: boolean;
  correct: boolean;
  /** Reaction time in milliseconds. */
  ms: number;
}

export interface Settings {
  naming: NamingSystem;
  clef: Clef;
  positionSet: PositionSet;
  targetSec: number;
  answerMode: 'keyboard' | 'buttons' | 'piano' | 'midi';
  buttonOrder: 'random' | 'fixed';
  sound: boolean;
  /** Show the next note by itself after an answer. */
  autoNext: boolean;
  theme: 'system' | 'light' | 'dark';
  /** Length of a lesson, 1 to 5 minutes. */
  lessonMinutes: number;
}

export const DEFAULT_SETTINGS: Settings = {
  naming: 'solfege',
  clef: 'treble',
  positionSet: 'lines',
  targetSec: 1.0,
  answerMode: 'keyboard',
  buttonOrder: 'random',
  sound: false,
  autoNext: true,
  theme: 'system',
  lessonMinutes: 5,
};
