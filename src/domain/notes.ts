/**
 * NOTE DEFINITIONS. Every staff position the app knows about lives here.
 * To enable spaces or bass clef, see AVAILABLE_CLEFS / AVAILABLE_SETS below.
 */
export type Letter = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';
export type Clef = 'treble' | 'bass';
/** below/above = just outside the staff: index 1 is the space, 2 the first ledger line. */
export type PositionKind = 'line' | 'space' | 'below' | 'above';
export type PositionSet = 'lines' | 'spaces' | 'both' | 'extended';
export type NamingSystem = 'solfege' | 'letters';

export interface StaffPosition {
  /** Stable id, saved in history. Never rename existing ids. */
  id: string;
  clef: Clef;
  kind: PositionKind;
  /** 1 = bottom line / bottom space; for below/above, 1 = nearest the staff. */
  index: number;
  letter: Letter;
  /** Scientific pitch notation (middle C = C4). */
  octave: number;
}

function positions(clef: Clef, kind: PositionKind, pitches: string[]): StaffPosition[] {
  return pitches.map((p, i) => ({
    id: `${clef}-${kind}-${i + 1}`,
    clef,
    kind,
    index: i + 1,
    letter: p[0] as Letter,
    octave: Number(p.slice(1)),
  }));
}

/** Listed bottom to top. */
export const ALL_POSITIONS: StaffPosition[] = [
  ...positions('treble', 'line', ['E4', 'G4', 'B4', 'D5', 'F5']),
  ...positions('treble', 'space', ['F4', 'A4', 'C5', 'E5']),
  ...positions('bass', 'line', ['G2', 'B2', 'D3', 'F3', 'A3']),
  ...positions('bass', 'space', ['A2', 'C3', 'E3', 'G3']),
  ...positions('treble', 'below', ['D4', 'C4']),
  ...positions('treble', 'above', ['G5', 'A5']),
  ...positions('bass', 'below', ['F2', 'E2']),
  ...positions('bass', 'above', ['B3', 'C4']),
];

/** Feature switches. Add 'bass' / 'spaces' / 'both' to enable them in Settings. */
export const AVAILABLE_CLEFS: Clef[] = ['treble', 'bass'];
export const AVAILABLE_SETS: PositionSet[] = ['lines', 'spaces', 'both', 'extended'];

const SCALE: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SOLFEGE: Record<Letter, string> = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

export function noteName(letter: Letter, system: NamingSystem): string {
  return system === 'solfege' ? SOLFEGE[letter] : letter;
}

export function getPosition(id: string): StaffPosition | undefined {
  return ALL_POSITIONS.find((p) => p.id === id);
}

export function activePositions(clef: Clef, set: PositionSet): StaffPosition[] {
  const kinds: Record<PositionSet, PositionKind[]> = {
    lines: ['line'],
    spaces: ['space'],
    both: ['line', 'space'],
    extended: ['line', 'space', 'below', 'above'],
  };
  return ALL_POSITIONS.filter((p) => p.clef === clef && kinds[set].includes(p.kind));
}

/**
 * Answer letters for a note set, in "fixed" order.
 * One kind of position: bottom-to-top staff order (E G B D F).
 * Lines + spaces: all seven names in scale order.
 */
export function answerLetters(pool: StaffPosition[]): Letter[] {
  const unique = [...new Set(pool.map((p) => p.letter))];
  const mixed = new Set(pool.map((p) => p.kind)).size > 1;
  return mixed ? SCALE.filter((l) => unique.includes(l)) : unique;
}

const ORDINAL = ['', 'first', 'second', 'third', 'fourth', 'fifth'];

export function positionLabel(p: StaffPosition): string {
  const clef = p.clef === 'treble' ? 'Treble' : 'Bass';
  if (p.kind === 'line' || p.kind === 'space') return `${clef} clef, ${ORDINAL[p.index]} ${p.kind}`;
  return `${clef} clef, ${p.index === 1 ? 'space' : 'first ledger line'} ${p.kind} the staff`;
}
