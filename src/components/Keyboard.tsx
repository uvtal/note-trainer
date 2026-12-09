import type { MouseEvent, PointerEvent } from 'react';
import { noteName, type Letter, type NamingSystem, type StaffPosition } from '../domain/notes';
import type { Attempt } from '../domain/types';

const WHITE: Letter[] = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
/** A black key sits to the right of these white keys. Drawn only: no sharps yet. */
const HAS_BLACK = new Set<Letter>(['C', 'D', 'F', 'G', 'A']);

/** Whole octaves covering every note being practised (treble lines: C4 to B5). */
function keys(pool: StaffPosition[]) {
  const octaves = pool.map((p) => p.octave);
  const out: { letter: Letter; octave: number }[] = [];
  for (let o = Math.min(...octaves); o <= Math.max(...octaves); o++) {
    for (const letter of WHITE) out.push({ letter, octave: o });
  }
  return out;
}

interface Props {
  pool: StaffPosition[];
  naming: NamingSystem;
  disabled: boolean;
  /** The answered question and its note, once answered. */
  result: Attempt | null;
  note: StaffPosition | null;
  onKey: (letter: Letter, octave: number, eventTime: number) => void;
}

export function Keyboard({ pool, naming, disabled, result, note, onKey }: Props) {
  const all = keys(pool);
  const width = 100 / all.length;
  return (
    <div className="keyboard" role="group" aria-label="Piano keyboard">
      {all.map(({ letter, octave }) => {
        const isCorrect = !!result && !!note && letter === note.letter && octave === note.octave;
        const isWrong = !!result && !result.correct && !result.selectedSharp && letter === result.selected && octave === result.selectedOctave;
        const middleC = letter === 'C' && octave === 4;
        return (
          <button
            key={`${letter}${octave}`}
            className={`key ${isCorrect ? 'is-correct' : ''} ${isWrong ? 'is-wrong' : ''}`}
            data-pitch={`${letter}${octave}`}
            aria-label={`${noteName(letter, naming)} ${octave}`}
            disabled={disabled}
            onPointerDown={(e: PointerEvent) => {
              if (e.isPrimary && e.button === 0) onKey(letter, octave, e.timeStamp);
            }}
            onClick={(e: MouseEvent) => {
              if (e.detail === 0) onKey(letter, octave, e.timeStamp);
            }}
          >
            {(isCorrect || isWrong) && <b>{noteName(letter, naming)}</b>}
            {middleC && !isCorrect && !isWrong && <small>• {noteName('C', naming)}</small>}
          </button>
        );
      })}
      {all.map(({ letter, octave }, i) =>
        HAS_BLACK.has(letter) ? (
          <span key={`black-${letter}${octave}`} className="black" aria-hidden="true"
            style={{ left: `${(i + 1) * width}%`, width: `${width * 0.62}%` }} />
        ) : null,
      )}
    </div>
  );
}
