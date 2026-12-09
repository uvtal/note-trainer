import { useEffect, useRef, useState } from 'react';
import type { useMic } from '../audio/useMic';
import type { useMidi } from '../audio/useMidi';
import { noteWeight } from '../domain/adaptive';
import {
  dayStreak, finishLesson, LESSON_SECONDS, minAnswers, partAt, PASS, pickForPart, planLesson, STAGES, unlockedStage,
  type LessonPlan, type LessonRecord, type Part,
} from '../domain/lessons';
import { getPosition, noteName, positionLabel } from '../domain/notes';
import { byPosition, formatPercent } from '../domain/stats';
import { formatSec } from '../domain/timing';
import type { Attempt, Settings } from '../domain/types';
import { Practice } from './Practice';

/** "?lesson=40" in the address shortens lessons; used by the automated test. */
const URL_LENGTH = Number(new URLSearchParams(location.search).get('lesson')) || 0;

interface Props {
  settings: Settings;
  attempts: Attempt[];
  lessons: LessonRecord[];
  fontReady: boolean;
  mic: ReturnType<typeof useMic>;
  midi: ReturnType<typeof useMidi>;
  onAnswer: (a: Attempt) => void;
  onFinished: (r: LessonRecord) => void;
  /** Hide the tabs while a lesson is on. */
  onBusy: (busy: boolean) => void;
}

interface Summary { record: LessonRecord; missing: string[]; lines: [string, string][] }

export function Lessons(props: Props) {
  const { attempts, lessons, onBusy } = props;
  const [plan, setPlan] = useState<LessonPlan | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const unlocked = unlockedStage(lessons);
  const length = URL_LENGTH || (props.settings.lessonMinutes || LESSON_SECONDS / 60) * 60;

  useEffect(() => {
    onBusy(plan !== null);
    return () => onBusy(false);
  }, [plan !== null]);

  const start = (stageId: number) => {
    setSummary(null);
    setPlan(planLesson(STAGES[stageId - 1], byPosition(attempts)));
  };

  if (plan) {
    return (
      <Running {...props} plan={plan} length={length}
        onEnd={(result) => {
          setPlan(null);
          setSummary(result);
          if (result) props.onFinished(result.record);
        }} />
    );
  }

  if (summary) {
    const { record, missing, lines } = summary;
    const next = record.passed ? Math.min(STAGES.length, record.stage + 1) : record.stage;
    return (
      <main className="page" data-testid="summary">
        <section className="card">
          <h2>{record.passed ? '🎉 Stage passed!' : record.correct / (record.total || 1) >= 0.8 ? 'Good work 👏' : 'Lesson done 👍'}</h2>
          {lines.map(([label, value]) => <div className="row" key={label}><span>{label}</span><b>{value}</b></div>)}
          {!record.passed && <p>To pass this stage you still need: {missing.join(', ')}.</p>}
        </section>
        <button className="wide ready" onClick={() => start(next)}>
          {record.passed && next !== record.stage ? `Next: ${STAGES[next - 1].title}` : 'Another lesson'}
        </button>
        <button className="wide" onClick={() => setSummary(null)}>Done for now</button>
      </main>
    );
  }

  const streak = dayStreak(lessons, Date.now());
  return (
    <main className="page">
      <section className="card">
        <div className="row"><span>Practice days in a row</span><b>🔥 {streak}</b></div>
        <div className="row"><span>Lessons completed</span><b>{lessons.length}</b></div>
        <div className="row"><span>Best challenge streak</span><b>{Math.max(0, ...lessons.map((l) => l.streak))}</b></div>
      </section>
      <button className="wide ready" onClick={() => start(unlocked)}>Start {Math.round(length / 60) || 1}-minute lesson</button>
      <p className="hint">Pass: {PASS.accuracy * 100}% correct, a typical time up to {PASS.medianMs / 1000} seconds, and at least {minAnswers(length)} answers. Lesson length is set in Settings.</p>
      <ol className="stages">
        {STAGES.map((s) => {
          const passed = lessons.some((l) => l.stage === s.id && l.passed);
          return (
            <li key={s.id}>
              <button onClick={() => start(s.id)} aria-current={s.id === unlocked ? 'step' : undefined}>
                <span>{passed ? '✅' : '▶'} {s.id}. {s.title}</span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="hint">Any lesson can be started. ✅ = passed.</p>
    </main>
  );
}

function Running({ plan, length, onEnd, ...props }: Props & { plan: LessonPlan; length: number; onEnd: (s: Summary | null) => void }) {
  const { settings, attempts, lessons } = props;
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const clock = useRef({ done: 0, since: null as number | null });
  const answers = useRef<Attempt[]>([]);
  const challenge = useRef<Attempt[]>([]);
  const part = useRef<Part>('Warm-up');
  const before = useRef(byPosition(attempts));

  const now = () => clock.current.done + (clock.current.since === null ? 0 : (performance.now() - clock.current.since) / 1000);

  // The lesson clock runs only while the lesson is running (not paused).
  useEffect(() => {
    if (!running) return;
    clock.current.since = performance.now();
    const timer = window.setInterval(() => setElapsed(now()), 250);
    return () => {
      clearInterval(timer);
      clock.current.done = now();
      clock.current.since = null;
    };
  }, [running]);

  const finish = () => {
    const history = byPosition(attempts);
    const { record, missing } = finishLesson(plan.stage, answers.current, challenge.current, history, Date.now(), length);
    const name = (id: string) => {
      const p = getPosition(id)!;
      return `${noteName(p.letter, settings.naming)} (${positionLabel(p).replace(/^\w+ clef, /, `${p.clef} `)})`;
    };
    const rate = (list: Attempt[]) => list.filter((a) => a.correct).length / list.length;
    const mine = byPosition(answers.current);
    // Most improved: biggest gain in correct share compared with before this lesson, then speed.
    let best: { id: string; score: number } | null = null;
    for (const [id, list] of mine) {
      const old = before.current.get(id)?.slice(-10);
      if (!old?.length || list.length < 2) continue;
      const average = (v: Attempt[]) => v.reduce((s, a) => s + a.ms, 0) / v.length;
      const score = rate(list) - rate(old) + (average(old) - average(list)) / 5000;
      if (score > 0 && (!best || score > best.score)) best = { id, score };
    }
    const weakest = [...mine.keys()].sort(
      (a, b) => noteWeight(history.get(b) ?? [], settings.targetSec) - noteWeight(history.get(a) ?? [], settings.targetSec),
    )[0];
    const last = [...lessons].reverse().find((l) => l.stage === record.stage);
    const change = last ? (last.median - record.median) / 1000 : null;
    const lines: [string, string][] = [
      ['Answers', `${record.total}`],
      ['Correct', formatPercent(record.total ? record.correct / record.total : null)],
      ['Typical time', formatSec(record.median)],
      ...(change === null ? [] : [['Since last lesson', Math.abs(change) < 0.05 ? 'same speed' : `${Math.abs(change).toFixed(2)} sec ${change > 0 ? 'faster' : 'slower'}`] as [string, string]]),
      ['Challenge streak', `${record.streak}${record.streak > Math.max(0, ...lessons.map((l) => l.streak)) ? ' 🏆 new record' : ''}`],
      ...(best ? [['Improved most', name(best.id)] as [string, string]] : []),
      ...(weakest ? [['Practise next', name(weakest)] as [string, string]] : []),
    ];
    onEnd({ record, missing, lines });
  };

  const current = partAt(elapsed, length, plan.added.length > 0) ?? 'Challenge';
  const left = Math.max(0, Math.ceil(length * 0.95 - elapsed));

  return (
    <div className="lesson">
      <Practice
        settings={settings} attempts={attempts} sessionAttempts={[]} fontReady={props.fontReady}
        mic={props.mic} midi={props.midi}
        onAnswer={(a) => {
          answers.current.push(a);
          if (part.current === 'Challenge') challenge.current.push(a);
          props.onAnswer(a);
        }}
        drill={{
          pool: plan.stage.pool,
          pick: (shown) => {
            part.current = partAt(now(), length, plan.added.length > 0) ?? 'Challenge';
            return pickForPart(plan, part.current, byPosition(attempts), settings.targetSec, shown);
          },
          isOver: () => partAt(now(), length, true) === null,
          onOver: finish,
          onRunning: setRunning,
          header: (
            <div className="lessonbar">
              <b>{current}</b>
              <span>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span>
              <button onClick={() => onEnd(null)}>End lesson</button>
              <progress max={length * 0.95} value={Math.min(elapsed, length * 0.95)} />
              {current === 'New notes' && (
                <small>New: {plan.added.map((id) => positionLabel(getPosition(id)!).replace(/^\w+ clef, /, '')).join(', ')}</small>
              )}
            </div>
          ),
        }}
      />
    </div>
  );
}
