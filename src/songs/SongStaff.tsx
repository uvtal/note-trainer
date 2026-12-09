import { useLayoutEffect, useRef } from 'react';
import { Accidental, Beam, Dot, Formatter, GhostNote, Renderer, Stave, StaveNote, Voice } from 'vexflow/bravura';
import type { Clef } from '../domain/notes';
import { noteLength, spell, type KeyName, type StepData } from './songs';

const ROW_STEPS = 8; // steps drawn on one line
const WIDTH = 360;
const ROW_HEIGHT = 130;

interface Props {
  steps: StepData[];
  clef: Clef;
  keyName: KeyName;
  /** Steps whose notes are not drawn (the spacing stays). */
  hidden: Set<number>;
  /** A step shown because of a mistake. */
  revealed: number | null;
  /** The step to play next. */
  current: number;
}

/**
 * Draws a passage on one or more staff lines. A hidden step takes its space but shows nothing,
 * so the rhythm layout stays the same while the notes fade.
 */
export function SongStaff({ steps, clef, keyName, hidden, revealed, current }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const rows = Math.max(1, Math.ceil(steps.length / ROW_STEPS));

  useLayoutEffect(() => {
    const el = host.current!;
    el.innerHTML = '';
    const renderer = new Renderer(el, Renderer.Backends.SVG);
    renderer.resize(WIDTH, rows * ROW_HEIGHT);
    const context = renderer.getContext();
    context.setFillStyle('currentColor');
    context.setStrokeStyle('currentColor');

    for (let row = 0; row < rows; row++) {
      const from = row * ROW_STEPS;
      const part = steps.slice(from, from + ROW_STEPS);
      const stave = new Stave(5, row * ROW_HEIGHT + 20, WIDTH - 10);
      if (row === 0) stave.addClef(clef).addKeySignature(keyName);
      stave.setStyle({ strokeStyle: 'currentColor', fillStyle: 'currentColor' });
      stave.setContext(context).draw();

      const notes = part.map((step, i) => {
        const index = from + i;
        const { duration, dots } = noteLength(step.sixteenths);
        const shown = !hidden.has(index) || revealed === index;
        if (!shown) {
          return new GhostNote({ duration: dots ? `${duration}d` : duration });
        }
        const spelled = step.pitches.map((p) => spell(p, keyName));
        const note = new StaveNote({
          clef,
          keys: spelled.map((s) => `${s.letter.toLowerCase()}/${s.octave}`),
          duration: dots ? `${duration}d` : duration,
          autoStem: true,
        });
        spelled.forEach((s, k) => {
          if (s.draw) note.addModifier(new Accidental(s.draw), k);
        });
        if (dots) Dot.buildAndAttach([note], { all: true });
        // Plain colours: SVG attributes cannot use CSS variables.
        const color = revealed === index ? '#e53935' : index === current ? '#1e88e5' : 'currentColor';
        note.setStyle({ fillStyle: color, strokeStyle: color });
        note.setLedgerLineStyle({ strokeStyle: color });
        return note;
      });

      const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables(notes);
      const room = WIDTH - 30 - (row === 0 ? 80 : 0);
      new Formatter().joinVoices([voice]).format([voice], room);
      voice.draw(context, stave);
      // Beams only when every note of the line is drawn.
      if (part.every((_, i) => !hidden.has(from + i) || revealed === from + i)) {
        Beam.generateBeams(notes as StaveNote[]).forEach((b) => b.setContext(context).draw());
      }
    }

    const svg = el.querySelector('svg')!;
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${rows * ROW_HEIGHT}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.removeAttribute('style');
    el.removeAttribute('style');
  }, [steps, clef, keyName, hidden, revealed, current, rows]);

  return <div className="songstaff" ref={host} role="img" aria-label="Music to memorize" />;
}
