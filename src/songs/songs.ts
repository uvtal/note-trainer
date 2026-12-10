/**
 * SONG MEMORIZATION (pure logic, no screen code).
 *
 * A passage ("section") is a list of steps; a step is one note or a chord that is played at one moment.
 * A section is cut into small chunks. A "target" is one chunk or a chain of chunks. A target is practised in
 * rounds: the notes fade (hide) level by level until only the first one is left, then none. A wrong note
 * reveals only that note. After a section is learned it comes back for review after 1, 3 and 7 days.
 */
import type { Clef } from '../domain/notes';

export type KeyName = 'Dm' | 'Ab';

export interface StepData {
  /** MIDI key numbers, 60 = middle C. A chord has several. */
  pitches: number[];
  /** Two-hand passages only: which of the notes the right and the left hand play. Together they are `pitches`. */
  right?: number[];
  left?: number[];
  /** Length in sixteenth notes, until the next step starts. */
  sixteenths: number;
}

export interface Section {
  id: string;
  /** Heading in the list, e.g. "Right hand". */
  group: string;
  /** For example "Bars 1-8". */
  title: string;
  /** 'grand' draws both hands: treble above bass. */
  clef: Clef | 'grand';
  /** Index of the first step of each chunk (usually one bar each). */
  chunkStarts: number[];
  steps: StepData[];
}

export interface Piece {
  id: string;
  title: string;
  composer: string;
  key: KeyName;
  timeSig: [number, number];
  /** Where the notes came from, shown on screen. */
  source: string;
  /** What is and is not included, shown on screen. */
  note?: string;
  sections: Section[];
}

/** Saved per section. */
export interface SongProgress {
  /** Plan targets finished cleanly. */
  done: number;
  /** Successful reviews in a row. */
  box: number;
  /** When the next review is due (ms since 1970); 0 while the section is still being learned. */
  due: number;
  lastAt: number;
}

export type SongsData = Record<string, SongProgress>;

export const progressKey = (piece: Piece, section: Section) => `${piece.id}/${section.id}`;

// ---------------------------------------------------------------- notes on the staff

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** "A#4" to 70. Returns -1 for text that is not a note name. */
export function noteNumber(name: string): number {
  const m = /^([A-G]#?)(-?\d+)$/.exec(name);
  if (!m) return -1;
  return (Number(m[2]) + 1) * 12 + NAMES.indexOf(m[1]);
}

type Accidental = '' | '#' | 'b';
const SPELLING: Record<KeyName, [string, Accidental][]> = {
  //   C           C#/Db        D           D#/Eb        E           F           F#/Gb        G           G#/Ab        A           A#/Bb        B
  Dm: [['C', ''], ['C', '#'], ['D', ''], ['E', 'b'], ['E', ''], ['F', ''], ['F', '#'], ['G', ''], ['G', '#'], ['A', ''], ['B', 'b'], ['B', '']],
  Ab: [['C', ''], ['D', 'b'], ['D', ''], ['E', 'b'], ['E', ''], ['F', ''], ['G', 'b'], ['G', ''], ['A', 'b'], ['A', ''], ['B', 'b'], ['B', '']],
};
const KEY_SIGNATURE: Record<KeyName, Partial<Record<string, Accidental>>> = {
  Dm: { B: 'b' },
  Ab: { B: 'b', E: 'b', A: 'b', D: 'b' },
};

export interface Spelled {
  letter: string;
  octave: number;
  /** Accidental to draw: sharp, flat or natural; null when the key signature already says it. */
  draw: '#' | 'b' | 'n' | null;
}

export function spell(midi: number, key: KeyName): Spelled {
  const [letter, accidental] = SPELLING[key][((midi % 12) + 12) % 12];
  const implied = KEY_SIGNATURE[key][letter] ?? '';
  return {
    letter,
    octave: Math.floor(midi / 12) - 1,
    draw: accidental === implied ? null : accidental === '' ? 'n' : accidental,
  };
}

/** Sixteenths to a drawable note length (largest value that fits). */
export function noteLength(sixteenths: number): { duration: string; dots: number } {
  const table: [number, string, number][] = [
    [16, 'w', 0], [12, 'h', 1], [8, 'h', 0], [6, 'q', 1], [4, 'q', 0], [3, '8', 1], [2, '8', 0], [1, '16', 0],
  ];
  const hit = table.find(([n]) => sixteenths >= n) ?? table[table.length - 1];
  return { duration: hit[1], dots: hit[2] };
}

// ---------------------------------------------------------------- chunks and targets

export function chunkCount(section: Section): number {
  return section.chunkStarts.length;
}

/** A practice target: chunks `from` to `to`, counted from 0, inclusive. */
export interface Target {
  from: number;
  to: number;
  title: string;
}

/** Order of learning: chunk 1, chunk 2, chunks 1-2, chunk 3, chunks 2-3, ... then the whole passage. */
export function planTargets(chunks: number): Target[] {
  const out: Target[] = [];
  for (let i = 0; i < chunks; i++) {
    out.push({ from: i, to: i, title: `Part ${i + 1}` });
    if (i >= 1) out.push({ from: i - 1, to: i, title: `Parts ${i} and ${i + 1} together` });
  }
  if (chunks > 2) out.push({ from: 0, to: chunks - 1, title: `Whole passage (parts 1 to ${chunks})` });
  return out;
}

export function targetSteps(section: Section, t: Target): StepData[] {
  const { chunkStarts, steps } = section;
  return steps.slice(chunkStarts[t.from], chunkStarts[t.to + 1] ?? steps.length);
}

// ---------------------------------------------------------------- fading

/** How many notes are hidden at each level. The last two levels: only the first note is left, then none. */
export function levelCounts(n: number): number[] {
  const raw = [0, Math.ceil(n / 4), Math.ceil(n / 2), Math.ceil((3 * n) / 4), n - 1, n];
  return raw.filter((v, i) => v >= 0 && raw.indexOf(v) === i);
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The order in which notes disappear: random, but the first note goes last. */
export function fadeOrder(n: number, seed: number): number[] {
  const rest = Array.from({ length: Math.max(0, n - 1) }, (_, i) => i + 1);
  const random = mulberry32(seed);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return n > 0 ? [...rest, 0] : [];
}

export function hiddenAt(order: number[], count: number): Set<number> {
  return new Set(order.slice(0, count));
}

/** Level after a finished round. A clean round goes up, three or more mistakes go down one level. */
export function nextLevel(level: number, levels: number, errors: number): number {
  if (errors === 0) return Math.min(levels, level + 1); // `levels` means: finished
  if (errors >= 3) return Math.max(0, level - 1);
  return level;
}

// ---------------------------------------------------------------- one round of playing

export interface Round {
  /** Step being played. */
  index: number;
  /** Chord notes already pressed in this step. */
  got: number[];
  errors: number;
  /** Step whose note is shown because of a mistake. */
  revealed: number | null;
}

export const newRound = (): Round => ({ index: 0, got: [], errors: 0, revealed: null });

export type PressResult = 'step' | 'part' | 'wrong' | 'done' | 'ignored';

export function press(round: Round, steps: number[][], pitch: number): { round: Round; result: PressResult } {
  if (round.index >= steps.length) return { round, result: 'ignored' };
  const expected = steps[round.index];
  if (!expected.includes(pitch)) {
    return { round: { ...round, errors: round.errors + 1, revealed: round.index }, result: 'wrong' };
  }
  if (round.got.includes(pitch)) return { round, result: 'ignored' };
  const got = [...round.got, pitch];
  if (got.length < expected.length) return { round: { ...round, got }, result: 'part' };
  const index = round.index + 1;
  return { round: { index, got: [], errors: round.errors, revealed: null }, result: index >= steps.length ? 'done' : 'step' };
}

// ---------------------------------------------------------------- review after 1, 3, 7 days

export const REVIEW_DAYS = [1, 3, 7, 14, 30];
const DAY = 86_400_000;

export const emptyProgress = (): SongProgress => ({ done: 0, box: 0, due: 0, lastAt: 0 });

/** Called when the last target of a section is finished cleanly: the first review is due in a day. */
export function learned(p: SongProgress, now: number, total: number): SongProgress {
  return { ...p, done: total, box: 0, due: now + REVIEW_DAYS[0] * DAY, lastAt: now };
}

/** Result of a review: pass pushes the next one further out, a failure starts the cycle again. */
export function reviewed(p: SongProgress, passed: boolean, now: number): SongProgress {
  const box = passed ? p.box + 1 : 0;
  return { ...p, box, due: now + REVIEW_DAYS[Math.min(box, REVIEW_DAYS.length - 1)] * DAY, lastAt: now };
}

export const isDue = (p: SongProgress | undefined, now: number) => !!p && p.due > 0 && p.due <= now;
