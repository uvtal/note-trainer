import { useLayoutEffect, useRef } from 'react';
import { Formatter, Renderer, Stave, StaveNote, Voice } from 'vexflow/bravura';
import type { Clef, StaffPosition } from '../domain/notes';

const WIDTH = 190;
const HEIGHT = 150;

/**
 * Draws a real VexFlow staff. The note is drawn synchronously before paint but
 * stays hidden by CSS until the practice screen gets the .revealed class.
 */
export function Staff({ clef, note }: { clef: Clef; note: StaffPosition | null }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const host = hostRef.current!;
    host.innerHTML = '';
    const renderer = new Renderer(host, Renderer.Backends.SVG);
    renderer.resize(WIDTH, HEIGHT);
    const context = renderer.getContext();
    context.setFillStyle('currentColor');
    context.setStrokeStyle('currentColor');

    const stave = new Stave(5, 25, WIDTH - 10);
    stave.addClef(clef);
    stave.setStyle({ strokeStyle: 'currentColor', fillStyle: 'currentColor' });
    stave.setContext(context).draw();

    if (note) {
      const staveNote = new StaveNote({ clef, keys: [`${note.letter.toLowerCase()}/${note.octave}`], duration: 'w' });
      staveNote.setStyle({ fillStyle: 'currentColor', strokeStyle: 'currentColor' });
      staveNote.setLedgerLineStyle({ strokeStyle: 'currentColor' });
      const voice = new Voice({ numBeats: 4, beatValue: 4 }).addTickables([staveNote]);
      new Formatter().joinVoices([voice]).format([voice], WIDTH - 90);
      voice.draw(context, stave);
      staveNote.getSVGElement()?.classList.add('note');
    }

    const svg = host.querySelector('svg')!;
    svg.setAttribute('viewBox', `0 0 ${WIDTH} ${HEIGHT}`);
    svg.removeAttribute('width');
    svg.removeAttribute('height');
    svg.removeAttribute('style');
    host.removeAttribute('style'); // VexFlow pins the host to a fixed size
  }, [clef, note]);

  return <div className="staff" ref={hostRef} role="img" aria-label="Music staff" />;
}
