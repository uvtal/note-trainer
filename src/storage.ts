/**
 * LOCAL PERSISTENCE (localStorage). Attempts are stored compactly as
 * [time, positionId, selected, ms];
 * selected is a letter ("D") or, for keyboard answers, a letter and octave ("D5") (about 40 bytes each).
 */
import type { LessonRecord } from './domain/lessons';
import { getPosition, type Letter } from './domain/notes';
import { DEFAULT_SETTINGS, type Attempt, type Settings } from './domain/types';
import type { SongsData } from './songs/songs';

export const STORAGE_KEY = 'note-trainer:v1';

export interface AppData {
  settings: Settings;
  attempts: Attempt[];
  /** Index in `attempts` where the current session begins. */
  sessionStart: number;
  lessons: LessonRecord[];
  /** Song memorization progress, by "piece/section". */
  songs: SongsData;
}

type Row = [number, string, string, number];

export function makeAttempt(at: number, positionId: string, answer: string, ms: number): Attempt {
  const p = getPosition(positionId)!;
  const selected = answer[0] as Letter;
  const selectedSharp = answer[1] === '#';
  const digits = answer.slice(selectedSharp ? 2 : 1);
  const selectedOctave = digits ? Number(digits) : undefined;
  const correct = !selectedSharp && selected === p.letter && (selectedOctave === undefined || selectedOctave === p.octave);
  return {
    at, positionId, clef: p.clef, correctNote: p.letter, selected, correct, ms,
    ...(selectedOctave === undefined ? {} : { selectedOctave }),
    ...(selectedSharp ? { selectedSharp } : {}),
  };
}

export const emptyData = (): AppData => ({ settings: { ...DEFAULT_SETTINGS }, attempts: [], sessionStart: 0, lessons: [], songs: {} });

export function serialize(d: AppData): string {
  const rows: Row[] = d.attempts.map((a) => [a.at, a.positionId, `${a.selected}${a.selectedSharp ? '#' : ''}${a.selectedOctave ?? ''}`, Math.round(a.ms * 10) / 10]);
  return JSON.stringify({ version: 1, settings: d.settings, sessionStart: d.sessionStart, lessons: d.lessons, songs: d.songs, rows });
}

export function deserialize(raw: string): AppData {
  const json = JSON.parse(raw);
  if (json?.version !== 1 || !Array.isArray(json.rows)) throw new Error('Unknown data format');
  const attempts = (json.rows as Row[])
    .filter((r) => getPosition(r[1]) && Number.isFinite(r[3]))
    .map((r) => makeAttempt(...r));
  return {
    settings: { ...DEFAULT_SETTINGS, ...json.settings },
    attempts,
    lessons: Array.isArray(json.lessons) ? json.lessons : [],
    songs: json.songs && typeof json.songs === 'object' && !Array.isArray(json.songs) ? json.songs : {},
    sessionStart: Math.min(Math.max(0, json.sessionStart ?? 0), attempts.length),
  };
}

export function load(): AppData {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    return raw ? deserialize(raw) : emptyData();
  } catch {
    // Keep a copy of unreadable data instead of silently overwriting it.
    try {
      if (raw) localStorage.setItem(`${STORAGE_KEY}:backup`, raw);
    } catch { /* storage unavailable */ }
    return emptyData();
  }
}

/** Returns false if the browser refused to save. */
export function save(d: AppData): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, serialize(d));
    return true;
  } catch {
    return false;
  }
}
