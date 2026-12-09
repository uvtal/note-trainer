import { useCallback, useEffect, useRef, useState, type PointerEvent, type MouseEvent, type ReactNode } from 'react';
import type { useMic } from '../audio/useMic';
import type { useMidi } from '../audio/useMidi';
import { pickNext, shuffle } from '../domain/adaptive';
import { activePositions, answerLetters, noteName, type Letter, type StaffPosition } from '../domain/notes';
import { byPosition, formatPercent, summarize } from '../domain/stats';
import { formatSec, revealAndStartClock, tapTime } from '../domain/timing';
import type { Attempt, Settings } from '../domain/types';
import { makeAttempt } from '../storage';
import { beep } from '../sound';
import { Keyboard } from './Keyboard';
import { Staff } from './Staff';

/** idle: no note. arming: note drawn but hidden. live: timing. done: answered. */
type Phase = 'idle' | 'arming' | 'live' | 'done';

/** Ignore "Ready" this long after an answer, so a double tap cannot skip the feedback. */
const READY_GUARD_MS = 300;
/** In automatic mode: how long the feedback stays before the next note. */
const AUTO_NEXT_MS = 1000;

/** When set, Practice runs as part of a lesson: the lesson chooses the notes. */
export interface Drill {
  pool: StaffPosition[];
  pick: (shown: string[]) => string;
  isOver: () => boolean;
  onOver: () => void;
  onRunning: (running: boolean) => void;
  header: ReactNode;
}

interface Props {
  drill?: Drill;
  settings: Settings;
  attempts: Attempt[];
  sessionAttempts: Attempt[];
  fontReady: boolean;
  mic: ReturnType<typeof useMic>;
  midi: ReturnType<typeof useMidi>;
  onAnswer: (a: Attempt) => void;
}

export function Practice({ settings, attempts, sessionAttempts, fontReady, mic, midi, onAnswer, drill }: Props) {
  // A real instrument answers: by cable (MIDI) or by microphone.
  const cable = settings.answerMode === 'midi';
  const source = cable ? midi : settings.answerMode === 'piano' ? mic : null;
  const piano = source !== null;
  const needsPiano = piano && source.state !== 'listening';
  const pool = drill?.pool ?? activePositions(settings.clef, settings.positionSet);
  const [phase, setPhase] = useState<Phase>('idle');
  const [note, setNote] = useState<StaffPosition | null>(null);
  const [order, setOrder] = useState<Letter[]>(() => answerLetters(pool));
  const [result, setResult] = useState<Attempt | null>(null);
  const [running, setRunning] = useState(false); // automatic mode is going
  const auto = drill ? true : settings.autoNext;

  const rootRef = useRef<HTMLElement>(null); // gets .revealed: note + labels appear together
  // Refs change synchronously, so a second tap cannot slip in before React re-renders.
  const startRef = useRef<number | null>(null);
  const answeredAt = useRef(0);
  const shown = useRef<string[]>(attempts.slice(-1).map((a) => a.positionId));

  const ready = () => {
    if (needsPiano) {
      void source!.start();
      return;
    }
    if (phase === 'arming' || phase === 'live' || !fontReady) return;
    if (performance.now() - answeredAt.current < READY_GUARD_MS) return;
    const id = drill
      ? drill.pick(shown.current)
      : pickNext(pool.map((p) => p.id), byPosition(attempts), settings.targetSec, shown.current);
    shown.current = [...shown.current.slice(-1), id];
    const letters = answerLetters(pool);
    setOrder(settings.buttonOrder === 'random' ? shuffle(letters) : letters);
    setNote(pool.find((p) => p.id === id)!);
    setResult(null);
    startRef.current = null;
    rootRef.current?.classList.remove('revealed');
    setPhase('arming');
  };

  useEffect(() => {
    if (phase !== 'arming') return;
    return revealAndStartClock(
      () => rootRef.current?.classList.add('revealed'),
      (start) => {
        startRef.current = start;
        setPhase('live');
      },
    );
  }, [phase]);

  const discard = useCallback(() => {
    startRef.current = null;
    rootRef.current?.classList.remove('revealed');
    setNote(null);
    setResult(null);
    setPhase('idle');
    setRunning(false);
  }, []);

  // Leaving the app during a question would produce a meaningless time: drop it.
  useEffect(() => {
    const onHide = () => {
      if (!document.hidden) return;
      setRunning(false);
      if (phase === 'arming' || phase === 'live') discard();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [phase, discard]);

  const answer = (given: string, stoppedAt: number) => {
    const start = startRef.current;
    if (start === null || !note) return; // not visible yet, or already answered
    const stop = stoppedAt;
    if (stop < start) return; // tapped or played before the note was visible
    startRef.current = null; // lock
    answeredAt.current = performance.now();
    const attempt = makeAttempt(Date.now(), note.id, given, stop - start);
    setResult(attempt);
    setPhase('done');
    onAnswer(attempt);
    if (settings.sound) beep(attempt.correct);
  };

  const drillRef = useRef(drill);
  drillRef.current = drill;
  useEffect(() => drillRef.current?.onRunning(running), [running]);

  useEffect(() => {
    if (!auto || !running || phase !== 'done') return;
    const timer = window.setTimeout(() => {
      if (drillRef.current?.isOver()) drillRef.current.onOver();
      else readyRef.current();
    }, AUTO_NEXT_MS);
    return () => clearTimeout(timer);
  }, [auto, running, phase]);

  // The big button: Ready in manual mode, Start / Stop in automatic mode.
  const press = () => {
    if (!auto || needsPiano) return ready();
    if (running) {
      setRunning(false);
      if (phase === 'arming' || phase === 'live') discard();
    } else if (fontReady) {
      setRunning(true);
      ready();
    }
  };
  const pressRef = useRef(press);
  pressRef.current = press;

  // Real piano: the clock stops at the moment the key was struck.
  mic.listener.current = null;
  midi.listener.current = null;
  if (source) source.listener.current = (n) => answer(n.pitch, cable ? tapTime(n.onset) : n.onset);
  useEffect(() => () => {
    mic.listener.current = null;
    midi.listener.current = null;
  }, [mic.listener, midi.listener]);

  // Cable pulled out or piano switched off in the middle of a question: drop it.
  useEffect(() => {
    if (needsPiano && (phase === 'arming' || phase === 'live')) discard();
  }, [needsPiano, phase, discard]);

  // Space bar = the big button, so a hand can stay near the piano.
  const readyRef = useRef(ready);
  readyRef.current = ready;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      e.preventDefault();
      if (!e.repeat) pressRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const heard = result?.selectedOctave === undefined
    ? ''
    : `${noteName(result.selected, settings.naming)}${result.selectedSharp ? '♯' : ''} ${result.selectedOctave}`;

  const session = summarize(sessionAttempts);

  const wrongOctave = result && !result.correct && result.selected === result.correctNote;

  const answerClass = (letter: Letter) => {
    if (!result) return '';
    if (letter === result.correctNote) return 'is-correct';
    return letter === result.selected ? 'is-wrong' : '';
  };

  return (
    <main className="practice" ref={rootRef}>
      {drill ? drill.header : (
      <dl className="session" aria-label="This session">
        <div><dt>Questions</dt><dd data-testid="s-total">{session.total}</dd></div>
        <div><dt>Accuracy</dt><dd data-testid="s-accuracy">{formatPercent(session.accuracy)}</dd></div>
        <div><dt>Average</dt><dd data-testid="s-average">{formatSec(session.average)}</dd></div>
        <div><dt>Under 1 s</dt><dd data-testid="s-under">{session.under[0].count}</dd></div>
      </dl>
      )}

      <Staff clef={note?.clef ?? pool[0].clef} note={note} />

      <div className="feedback" aria-live="polite">
        {result && (
          <>
            <strong className={result.correct ? 'good' : 'bad'}>
              {result.correct
                ? '✓ Correct'
                : piano
                  ? `✗ Wrong — ${cable ? 'you played' : 'heard'} ${heard}, correct: ${noteName(result.correctNote, settings.naming)} ${note?.octave}`
                  : wrongOctave
                  ? `✗ Right name (${noteName(result.correctNote, settings.naming)}), wrong octave`
                  : `✗ Wrong — correct answer: ${noteName(result.correctNote, settings.naming)}`}
            </strong>
            <span className="time">{formatSec(result.ms)}</span>
          </>
        )}
      </div>

      {piano && (
        <p className="mic" role="status">
          {source.state === 'listening'
            ? `${cable ? '🎹 Piano connected' : '🎤 Microphone on'}${phase === 'live' ? ' — play the note' : ''}`
            : source.state === 'nodevice' ? 'No piano found. Check the cable and that the piano is on.'
            : source.state === 'failed' ? `No ${cable ? 'MIDI' : 'microphone'} access. Open the HTML file in Chrome or Edge and allow it.`
            : cable ? 'Piano not connected' : 'Microphone off'}
        </p>
      )}
      {settings.answerMode !== 'buttons' ? (
        <Keyboard pool={pool} naming={settings.naming} result={result} note={note}
          disabled={piano || phase === 'idle' || phase === 'done'}
          onKey={(letter, octave, time) => answer(`${letter}${octave}`, tapTime(time))} />
      ) : (
      <div className="answers" data-count={order.length}>
        {order.map((letter) => (
          <button
            key={letter}
            className={`answer ${answerClass(letter)}`}
            disabled={phase === 'idle' || phase === 'done'}
            data-letter={phase === 'idle' ? undefined : letter}
            onPointerDown={(e: PointerEvent) => {
              if (e.isPrimary && e.button === 0) answer(letter, tapTime(e.timeStamp));
            }}
            // Keyboard / screen-reader activation (a pointer click has detail > 0).
            onClick={(e: MouseEvent) => {
              if (e.detail === 0) answer(letter, tapTime(e.timeStamp));
            }}
          >
            <span className="label">{phase === 'idle' ? '' : noteName(letter, settings.naming)}</span>
          </button>
        ))}
      </div>
      )}

      <button className={`ready ${auto && running ? 'stop' : ''}`} onClick={press}
        disabled={!fontReady || source?.state === 'starting' || (!auto && (phase === 'arming' || phase === 'live'))}>
        {!fontReady ? 'Loading…'
          : needsPiano ? (cable ? 'Connect piano' : 'Start microphone')
          : auto ? (running ? (drill ? 'Pause' : 'Stop') : drill && answeredAt.current > 0 ? 'Resume' : 'Start')
          : phase === 'done' ? 'Ready for next note?' : phase === 'idle' ? 'Ready' : '…'}
      </button>
    </main>
  );
}
