// Builds src/songs/pieces.ts from the public-domain MIDI files in songs/mutopia-source/.
// Run: npm run songs     (or: node scripts/make_songs.mjs)
// Edit PIECES below to change the bars or add a piece. Rhythm is taken from the gap to the next note,
// rounded to sixteenths and cut at the bar line, so rests are not shown (see README, Songs).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function parseMidi(buf) {
  let p = 0;
  const u32 = () => ((buf[p++] << 24) | (buf[p++] << 16) | (buf[p++] << 8) | buf[p++]) >>> 0;
  const u16 = () => (buf[p++] << 8) | buf[p++];
  if (buf.toString('latin1', 0, 4) !== 'MThd') throw new Error('not a MIDI file');
  p = 4; u32();
  u16();
  const tracksCount = u16(), division = u16();
  const tracks = [];
  for (let t = 0; t < tracksCount; t++) {
    if (buf.toString('latin1', p, p + 4) !== 'MTrk') throw new Error('bad track');
    p += 4;
    const length = u32();
    const end = p + length;
    let tick = 0, running = 0;
    const open = new Map(), notes = [];
    const vlq = () => { let v = 0, b; do { b = buf[p++]; v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (p < end) {
      tick += vlq();
      let st = buf[p];
      if (st < 0x80) st = running; else { p++; if (st < 0xf0) running = st; }
      if (st === 0xff) { p++; const len = vlq(); p += len; }
      else if (st === 0xf0 || st === 0xf7) { const len = vlq(); p += len; }
      else {
        const kind = st & 0xf0, ch = st & 0x0f;
        const a = buf[p++], b = kind === 0xc0 || kind === 0xd0 ? 0 : buf[p++];
        if (kind === 0x90 && b > 0) open.set(ch * 128 + a, tick);
        else if (kind === 0x80 || (kind === 0x90 && b === 0)) {
          if (open.has(ch * 128 + a)) { notes.push({ tick: open.get(ch * 128 + a), pitch: a }); open.delete(ch * 128 + a); }
        }
      }
    }
    p = end;
    tracks.push({ notes });
  }
  return { division, tracks };
}

/** Notes that start within TOLERANCE ticks of each other are one step (a chord). */
const TOLERANCE = 20;
/** A bar with more steps than this is split into parts of about 8 steps. */
const SPLIT_ABOVE = 10;
/** A part of this many steps or fewer joins the part before it. */
const TINY = 2;

/** Steps of one hand in [from, to) ticks. barStart(b) is the tick where bar b begins (0-based, from `from`). */
function stepsOf(track, division, from, to, barTicks) {
  const sixteenth = division / 4;
  const sorted = track.notes.filter((n) => n.tick >= from && n.tick < to).sort((a, b) => a.tick - b.tick);
  const groups = [];
  for (const n of sorted) {
    const last = groups[groups.length - 1];
    if (last && n.tick - last.tick <= TOLERANCE) last.pitches.push(n.pitch);
    else groups.push({ tick: n.tick, pitches: [n.pitch] });
  }
  return groups.map((g, i) => {
    const next = groups[i + 1];
    const barEnd = from + (Math.floor((g.tick - from) / barTicks) + 1) * barTicks;
    const until = Math.min(next ? next.tick : barEnd, barEnd);
    return {
      tick: g.tick,
      bar: Math.floor((g.tick - from) / barTicks),
      pitches: [...new Set(g.pitches)].sort((a, b) => a - b),
      sixteenths: Math.max(1, Math.round((until - g.tick) / sixteenth)),
    };
  });
}

/** Both hands on one time line: a step is everything that starts together, split by hand. */
function stepsBoth(rightTrack, leftTrack, division, from, to, barTicks) {
  const sixteenth = division / 4;
  const tag = (track, hand) => track.notes.filter((n) => n.tick >= from && n.tick < to).map((n) => ({ ...n, hand }));
  const sorted = [...tag(rightTrack, 'right'), ...tag(leftTrack, 'left')].sort((a, b) => a.tick - b.tick);
  const groups = [];
  for (const n of sorted) {
    const last = groups[groups.length - 1];
    if (last && n.tick - last.tick <= TOLERANCE) last.notes.push(n);
    else groups.push({ tick: n.tick, notes: [n] });
  }
  return groups.map((g, i) => {
    const next = groups[i + 1];
    const barEnd = from + (Math.floor((g.tick - from) / barTicks) + 1) * barTicks;
    const until = Math.min(next ? next.tick : barEnd, barEnd);
    const of = (hand) => [...new Set(g.notes.filter((n) => n.hand === hand).map((n) => n.pitch))].sort((a, b) => a - b);
    const right = of('right'), left = of('left');
    return {
      tick: g.tick,
      bar: Math.floor((g.tick - from) / barTicks),
      pitches: [...new Set([...right, ...left])].sort((a, b) => a - b),
      right, left,
      sixteenths: Math.max(1, Math.round((until - g.tick) / sixteenth)),
    };
  });
}

/** One part per bar; a long bar is split in two or more; very short parts join the previous part. */
function chunkStartsOf(steps) {
  const parts = [];
  for (let i = 0; i < steps.length;) {
    let j = i;
    while (j < steps.length && steps[j].bar === steps[i].bar) j++;
    const n = j - i, pieces = n > SPLIT_ABOVE ? Math.ceil(n / 8) : 1;
    for (let k = 0; k < pieces; k++) parts.push([i + Math.round((k * n) / pieces), i + Math.round(((k + 1) * n) / pieces)]);
    i = j;
  }
  const starts = [];
  parts.forEach(([a, b], idx) => {
    if (b - a <= TINY && starts.length) return; // joins the previous part
    starts.push(a);
    void idx;
  });
  return starts;
}

const range = (a, b) => (a === b ? `Bars ${a}` : `Bars ${a}–${b}`);

const PIECES = [
  {
    id: 'bach-fugue',
    title: 'Toccata and Fugue in D minor, BWV 565: the fugue',
    composer: 'J. S. Bach',
    key: 'Dm',
    timeSig: [4, 4],
    source: 'Mutopia Project (public domain), organ edition from the Bach-Gesellschaft Ausgabe',
    note: 'Bars 1–20 of the fugue (bar 1 starts with a sixteenth rest). The left hand plays alone in bars 1–2; the right hand enters in bar 3.',
    file: 'ToccataFugue.mid',
    barTicks: 1536,
    // The fugue's bar 1 begins one sixteenth before the first note, which is at bar 30.5625 (4/4 bars counted from 1).
    segments: [{ scoreBar: 1, tick: (30.5625 - 1) * 1536 - 96, bars: 20 }],
    // [section starts at score bar, ends at score bar]
    passages: [[1, 4], [5, 8], [9, 12], [13, 16], [17, 20]],
    hands: [
      { group: 'Right hand', clef: 'treble', track: 1, id: 'rh' },
      { group: 'Left hand', clef: 'treble', track: 2, id: 'lh' },
    ],
  },
  {
    id: 'maple-leaf-rag',
    title: 'Maple Leaf Rag: bars 1–60',
    composer: 'Scott Joplin',
    key: 'Ab',
    timeSig: [2, 4],
    source: 'Mutopia Project (public domain), from the 1899 edition',
    note: 'Bars as printed, repeats not played twice. Bars 33–48 repeat bars 1–16, so they have no passage of their own. Bars 49–60 are the start of the C section.',
    file: 'maple.mid',
    barTicks: 768,
    // The MIDI plays every repeat out: A A B B A C C D D. These are the printed bars, in order.
    segments: [
      { scoreBar: 1, tick: 0, bars: 16 }, // A
      { scoreBar: 17, tick: 32 * 768, bars: 16 }, // B
      { scoreBar: 49, tick: 80 * 768, bars: 12 }, // C (bars 33-48 repeat A)
    ],
    passages: [[1, 8], [9, 16], [17, 24], [25, 32], [49, 56], [57, 60]],
    hands: [
      { group: 'Right hand', clef: 'treble', track: 1, id: 'rh' },
      { group: 'Left hand', clef: 'bass', track: 2, id: 'lh' },
    ],
  },
];

const out = PIECES.map((piece) => {
  const midi = parseMidi(readFileSync(join(root, 'songs', 'mutopia-source', piece.file)));
  const sections = [];
  for (const hand of piece.hands) {
    for (const [a, b] of piece.passages) {
      const seg = piece.segments.find((s) => a >= s.scoreBar && b < s.scoreBar + s.bars);
      if (!seg) throw new Error(`bars ${a}-${b} are not inside one segment of ${piece.id}`);
      const from = seg.tick + (a - seg.scoreBar) * piece.barTicks;
      const to = seg.tick + (b - seg.scoreBar + 1) * piece.barTicks;
      const steps = stepsOf(midi.tracks[hand.track], midi.division, from, to, piece.barTicks);
      if (!steps.length) continue; // this hand is silent for the whole passage
      sections.push({
        id: `${hand.id}-${a}-${b}`, group: hand.group, title: range(a, b), clef: hand.clef,
        chunkStarts: chunkStartsOf(steps),
        steps: steps.map(({ pitches, sixteenths }) => ({ pitches, sixteenths })),
      });
    }
  }
  // Both hands together, for the same passages. Listed last.
  const [rightHand, leftHand] = piece.hands;
  for (const [a, b] of piece.passages) {
    const seg = piece.segments.find((s) => a >= s.scoreBar && b < s.scoreBar + s.bars);
    const from = seg.tick + (a - seg.scoreBar) * piece.barTicks;
    const to = seg.tick + (b - seg.scoreBar + 1) * piece.barTicks;
    const steps = stepsBoth(midi.tracks[rightHand.track], midi.tracks[leftHand.track], midi.division, from, to, piece.barTicks);
    if (!steps.length) continue;
    sections.push({
      id: `both-${a}-${b}`, group: 'Both hands', title: range(a, b), clef: 'grand',
      chunkStarts: chunkStartsOf(steps),
      steps: steps.map(({ pitches, right, left, sixteenths }) => ({ pitches, right, left, sixteenths })),
    });
  }
  return {
    id: piece.id, title: piece.title, composer: piece.composer, key: piece.key, timeSig: piece.timeSig,
    source: piece.source, note: piece.note, sections,
  };
});

for (const piece of out) {
  for (const s of piece.sections) console.log(piece.id, s.group, s.title, `${s.steps.length} steps, ${s.chunkStarts.length} parts`);
}

writeFileSync(
  join(root, 'src', 'songs', 'pieces.ts'),
  `// GENERATED by scripts/make_songs.mjs from public-domain MIDI files. Do not edit by hand.\nimport type { Piece } from './songs';\n\nexport const PIECES: Piece[] = ${JSON.stringify(out, null, 1).replace(/\n\s+/g, ' ')};\n`,
);
