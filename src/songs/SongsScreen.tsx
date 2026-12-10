import { useEffect, useMemo, useRef, useState } from 'react';
import type { useMidi } from '../audio/useMidi';
import { PIECES } from './pieces';
import { SongStaff } from './SongStaff';
import {
  chunkCount, emptyProgress, fadeOrder, hiddenAt, isDue, learned, levelCounts, newRound, nextLevel, noteNumber,
  planTargets, press, progressKey, reviewed, targetSteps,
  type Piece, type Round, type Section, type SongProgress, type SongsData, type Target,
} from './songs';

interface Props {
  songs: SongsData;
  fontReady: boolean;
  midi: ReturnType<typeof useMidi>;
  onProgress: (key: string, progress: SongProgress) => void;
  /** Hide the tabs while a session is on. */
  onBusy: (busy: boolean) => void;
}

type Mode = 'learn' | 'review' | 'random';
interface Open { piece: Piece; section: Section; mode: Mode }

export function Songs({ songs, fontReady, midi, onProgress, onBusy }: Props) {
  const [open, setOpen] = useState<Open | null>(null);

  useEffect(() => {
    onBusy(open !== null);
    return () => onBusy(false);
  }, [open !== null]);

  if (open) {
    const key = progressKey(open.piece, open.section);
    return (
      <Session key={`${key}-${open.mode}`} {...open} progress={songs[key] ?? emptyProgress()} fontReady={fontReady} midi={midi}
        onProgress={(p) => onProgress(key, p)} onExit={() => setOpen(null)} />
    );
  }

  const now = Date.now();
  return (
    <main className="page">
      <p className="hint">
        Memorize a passage on your piano. Connect it by cable or Bluetooth MIDI. The notes fade until you play them from memory.
      </p>
      {PIECES.map((piece) => (
        <section className="card" key={piece.id}>
          <h2>{piece.title}</h2>
          <p className="hint">{piece.composer} · {piece.source}</p>
          {piece.note && <p className="hint">{piece.note}</p>}
          {piece.sections.map((section, i) => {
            const progress = songs[progressKey(piece, section)];
            const total = planTargets(chunkCount(section)).length;
            const done = progress?.done ?? 0;
            const complete = done >= total;
            return (
              <div className="songrow" key={section.id}>
                {section.group !== piece.sections[i - 1]?.group && <h3 className="songgroup">{section.group}</h3>}
                {section.clef === 'grand' && section.group !== piece.sections[i - 1]?.group && (
                  <p className="hint">Learn each hand first, then put them together.</p>
                )}
                <div>
                  <b>{section.title}</b>
                  <small>
                    {complete ? 'Learned' : `Step ${done} of ${total}`}
                    {isDue(progress, now) ? ' · 🔔 review due' : progress && progress.due > now ? ` · next review ${new Date(progress.due).toLocaleDateString()}` : ''}
                  </small>
                </div>
                <div className="segments">
                  <button disabled={!fontReady} onClick={() => setOpen({ piece, section, mode: 'learn' })}>
                    {done === 0 ? 'Start' : complete ? 'Practise' : 'Continue'}
                  </button>
                  {complete && <button className={isDue(progress, now) ? 'ready' : ''} onClick={() => setOpen({ piece, section, mode: 'review' })}>Review</button>}
                  {done >= 2 && <button onClick={() => setOpen({ piece, section, mode: 'random' })}>Random start</button>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </main>
  );
}

function levelText(hidden: number, n: number): string {
  if (hidden === 0) return 'All notes shown: play along';
  if (hidden >= n) return 'From memory: no notes shown';
  if (hidden === n - 1) return 'Only the first note is shown';
  return `${hidden} of ${n} notes hidden`;
}

const seedOf = (t: Target) => (t.from + 1) * 1000 + t.to * 7 + 13;

function Session({ piece, section, mode, progress, fontReady, midi, onProgress, onExit }: Open & {
  progress: SongProgress;
  fontReady: boolean;
  midi: ReturnType<typeof useMidi>;
  onProgress: (p: SongProgress) => void;
  onExit: () => void;
}) {
  const chunks = chunkCount(section);
  const plan = useMemo(() => planTargets(chunks), [chunks]);

  const pickStart = (): { target: Target; learnIdx: number } => {
    if (mode === 'review') return { target: { from: 0, to: chunks - 1, title: 'Whole passage' }, learnIdx: -1 };
    if (mode === 'random') {
      const j = Math.floor(Math.random() * chunks);
      return { target: { from: j, to: Math.min(chunks - 1, j + 1), title: `Random start: from part ${j + 1}` }, learnIdx: -1 };
    }
    const idx = progress.done >= plan.length ? 0 : progress.done;
    return { target: plan[idx], learnIdx: idx };
  };

  const [{ target, learnIdx }, setStart] = useState(pickStart);
  const steps = useMemo(() => targetSteps(section, target), [section, target]);
  const levels = useMemo(() => levelCounts(steps.length), [steps.length]);
  const order = useMemo(() => fadeOrder(steps.length, seedOf(target)), [steps.length, target]);

  const [level, setLevel] = useState(0);
  const [round, setRound] = useState<Round>(newRound);
  const [message, setMessage] = useState('');
  const [finished, setFinished] = useState<'target' | 'section' | 'review' | null>(null);
  const roundRef = useRef(round);
  roundRef.current = round;
  // Learning climbs level by level. Review and random start are always from memory (the last level).
  const safeLevel = mode === 'learn' ? Math.min(level, levels.length - 1) : levels.length - 1;
  const live = useRef({ steps, levels, level: safeLevel, finished, learnIdx, progress });
  live.current = { steps, levels, level: safeLevel, finished, learnIdx, progress };

  const setNewRound = () => {
    const r = newRound();
    roundRef.current = r;
    setRound(r);
  };

  const roundDone = (errors: number) => {
    const { levels: lv, level: cur, learnIdx: li, progress: prog } = live.current;
    const now = Date.now();
    if (mode === 'review') {
      onProgress(reviewed(prog, errors === 0, now));
      setMessage(errors === 0 ? '✓ Remembered. The next review is pushed further out.' : 'Not quite. You will review this again tomorrow.');
      setFinished('review');
      return;
    }
    const nl = nextLevel(cur, lv.length, errors);
    if (nl >= lv.length) {
      if (mode === 'learn') {
        const done = Math.max(prog.done, li + 1);
        onProgress(done >= plan.length ? learned(prog, now, plan.length) : { ...prog, done, lastAt: now });
        setFinished(done >= plan.length ? 'section' : 'target');
      } else setFinished('target');
      setMessage('✓ Played from memory!');
      return;
    }
    setLevel(nl);
    setMessage(
      errors === 0 ? 'Clean round. More notes fade.' : errors >= 3 ? 'Several mistakes: a few notes come back.' : 'Almost. Same level again.',
    );
    window.setTimeout(setNewRound, 900);
  };

  const onKey = (pitch: number) => {
    if (live.current.finished || pitch < 0) return;
    const out = press(roundRef.current, live.current.steps.map((s) => s.pitches), pitch);
    if (out.result === 'ignored') return;
    roundRef.current = out.round;
    setRound(out.round);
    if (out.result === 'wrong') setMessage('Wrong note. The right one is shown: play it to continue.');
    else if (out.result === 'step' || out.result === 'part') setMessage('');
    else if (out.result === 'done') roundDone(out.round.errors);
  };

  // The piano: every key press goes to this session.
  midi.listener.current = (n) => onKey(noteNumber(n.pitch));
  useEffect(() => () => { midi.listener.current = null; }, [midi.listener]);

  const nextTarget = () => {
    setFinished(null);
    setMessage('');
    if (mode === 'learn') {
      const idx = live.current.learnIdx + 1;
      setStart({ target: plan[idx], learnIdx: idx });
      setLevel(0);
    } else {
      setStart(pickStart());
    }
    setNewRound();
  };

  const hidden = hiddenAt(order, levels[safeLevel]);
  const connected = midi.state === 'listening';

  return (
    <main className="page songs">
      <div className="lessonbar">
        <b>{section.group} · {section.title}</b>
        <button onClick={onExit}>Exit</button>
        <small>{target.title} · {mode === 'review' ? 'review' : `level ${safeLevel + 1} of ${levels.length}`}</small>
      </div>

      <progress max={steps.length} value={round.index} aria-label="Progress through this part" />
      <SongStaff steps={steps} clef={section.clef} keyName={piece.key} hidden={hidden}
        revealed={round.revealed} current={round.index} />
      <p className="hint">{levelText(levels[safeLevel], steps.length)}</p>
      <p className="feedback" role="status" aria-live="polite">{message}</p>

      {!connected && (
        <>
          <p className="mic" role="status">
            {midi.state === 'nodevice' ? 'No piano found. Check the cable or Bluetooth connection and that the piano is on.'
              : midi.state === 'failed' ? 'No MIDI access. Use Chrome or Edge and allow it.'
              : 'Piano not connected'}
          </p>
          <button className="wide ready" disabled={!fontReady || midi.state === 'starting'} onClick={() => void midi.start()}>Connect piano</button>
        </>
      )}

      {finished === 'target' && <button className="wide ready" onClick={nextTarget}>{mode === 'learn' ? `Next: ${plan[learnIdx + 1]?.title}` : 'Another round'}</button>}
      {finished === 'section' && <p><b>🎉 Passage learned.</b> It comes back for review in 1 day, then 3, then 7.</p>}
      {finished === 'review' && mode === 'review' && <p className="hint">Done for now.</p>}
      {finished && <button className="wide" onClick={onExit}>Back to songs</button>}
    </main>
  );
}
