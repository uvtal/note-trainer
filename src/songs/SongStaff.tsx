import { useLayoutEffect, useRef } from 'react';
import { Accidental, Beam, Dot, Formatter, GhostNote, Renderer, Stave, StaveConnector, StaveNote, Voice } from 'vexflow/bravura';
import type { Clef } from '../domain/notes';
import { noteLength, spell, type KeyName, type StepData } from './songs';

const SINGLE_WIDTH = 360;
const SINGLE_STEPS = 8; // steps on one line, one hand
const SINGLE_HEIGHT = 130;
const GRAND_WIDTH = 440; // wider: two hands, more notes per line
const GRAND_STEPS = 8; // steps on one line, both hands
const GRAND_HEIGHT = 230;

interface Props {
  steps: StepData[];
  /** 'grand' draws both hands: treble above bass. */
  clef: Clef | 'grand';
  keyName: KeyName;
  /** Steps whose notes are not drawn (the spacing stays). */
  hidden: Set<number>;
  /** A step shown because of a mistake. */
  revealed: number | null;
  /** The step to play next. */
  current: number;
}

/** A drawn note for these pitches, or an invisible one that only takes the space. */
function makeTickable(pitches: number[], clef: Clef, keyName: KeyName, sixteenths: number, show: boolean, color: string) {
  const { duration, dots } = noteLength(sixteenths);
  const name = dots ? `${duration}d` : duration;
  if (!show || pitches.length === 0) return new GhostNote({ duration: name });
  const spelled = pitches.map((p) => spell(p, keyName));
  const note = new StaveNote({
    clef,
    keys: spelled.map((s) => `${s.letter.toLowerCase()}/${s.octave}`),
    duration: name,
    autoStem: true,
  });
  spelled.forEach((s, k) => {
    if (s.draw) note.addModifier(new Accidental(s.draw), k);
  });
  if (dots) Dot.buildAndAttach([note], { all: true });
  note.setStyle({ fillStyle: color, strokeStyle: color });
  note.setLedgerLineStyle({ strokeStyle: color });
  return note;
}

/**
 * Draws a passage on one or more lines. A hidden step takes its space but shows nothing,
 * so the rhythm layout stays the same while the notes fade.
 */
export function SongStaff({ steps, clef, keyName, hidden, revealed, current }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const grand = clef === 'grand';
  const perRow = grand ? GRAND_STEPS : SINGLE_STEPS;
  const rowHeight = grand ? GRAND_HEIGHT : SINGLE_HEIGHT;
  const WIDTH = grand ? GRAND_WIDTH : SINGLE_WIDTH;
  const rows = Math.max(1, Math.ceil(steps.length / perRow));

  useLayoutEffect(() => {
    const el = host.current!;
    el.innerHTML = '';
    const renderer = new Renderer(el, Renderer.Backends.SVG);
    renderer.resize(WIDTH, rows * rowHeight);
    const context = renderer.getContext();
    context.setFillStyle('currentColor');
    context.setStrokeStyle('currentColor');

    const isShown = (index: number) => !hidden.has(index) || revealed === index;
    // Plain colours: SVG attributes cannot use CSS variables.
    const colorOf = (index: number) => (revealed === index ? '#e53935' : index === current ? '#1e88e5' : 'currentColor');
    const styleStave = (s: Stave) => s.setStyle({ strokeStyle: 'currentColor', fillStyle: 'currentColor' });

    for (let row = 0; row < rows; row++) {
      const from = row * perRow;
      const part = steps.slice(from, from + perRow);
      const room = WIDTH - 30 - (row === 0 ? 80 : 0);

      if (!grand) {
        const stave = new Stave(5, row * rowHeight + 20, WIDTH - 10);
        if (row === 0) stave.addClef(clef as Clef).addKeySignature(keyName);
        styleStave(stave);
        stave.setContext(context).draw();
        const notes = part.map((step, i) =>
          makeTickable(step.pitches, clef as Clef, keyName, step.sixteenths, isShown(from + i), colorOf(from + i)));
        const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables(notes);
        new Formatter().joinVoices([voice]).format([voice], room);
        voice.draw(context, stave);
        // Beams only when every note of the line is drawn.
        if (part.every((_, i) => isShown(from + i))) {
          Beam.generateBeams(notes as StaveNote[]).forEach((b) => b.setContext(context).draw());
        }
        continue;
      }

      // Both hands: one column per step. Each hand has a note or an invisible note in every column,
      // so the two voices have the same rhythm grid and line up.
      const top = new Stave(25, row * rowHeight + 15, WIDTH - 30);
      const bottom = new Stave(25, row * rowHeight + 115, WIDTH - 30);
      if (row === 0) {
        top.addClef('treble').addKeySignature(keyName);
        bottom.addClef('bass').addKeySignature(keyName);
      }
      styleStave(top);
      styleStave(bottom);
      top.setContext(context).draw();
      bottom.setContext(context).draw();
      for (const type of ['brace', 'singleLeft'] as const) {
        const connector = new StaveConnector(top, bottom).setType(type);
        connector.setStyle({ strokeStyle: 'currentColor', fillStyle: 'currentColor' });
        connector.setContext(context).draw();
      }
      const make = (hand: 'right' | 'left') =>
        part.map((step, i) =>
          makeTickable(step[hand] ?? [], hand === 'right' ? 'treble' : 'bass', keyName, step.sixteenths, isShown(from + i), colorOf(from + i)));
      const upper = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables(make('right'));
      const lower = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT).addTickables(make('left'));
      new Formatter().joinVoices([upper]).joinVoices([lower]).format([upper, lower], room - 20);
      upper.draw(context, top);
      lower.draw(context, bottom);
    }

    const svg = el.querySelector('svg')!;
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${rows * rowHeight}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.removeAttribute('style');
    el.removeAttribute('style');
  }, [steps, clef, keyName, hidden, revealed, current, rows, grand, perRow, rowHeight, WIDTH]);

  return <div className="songstaff" ref={host} role="img" aria-label="Music to memorize" />;
}
