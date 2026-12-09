import type { ReactNode } from 'react';
import { mastery } from '../domain/mastery';
import { ALL_POSITIONS, activePositions, noteName, positionLabel } from '../domain/notes';
import { byPosition, formatPercent, summarize, RECENT_WINDOW } from '../domain/stats';
import { formatSec } from '../domain/timing';
import type { Attempt, Settings } from '../domain/types';

const Row = ({ label, value }: { label: string; value: string | number }) => (
  <div className="row"><span>{label}</span><b>{value}</b></div>
);

export function Stats({ settings, attempts, top }: { settings: Settings; attempts: Attempt[]; top: ReactNode }) {
  const all = summarize(attempts);
  const grouped = byPosition(attempts);
  const active = new Set(activePositions(settings.clef, settings.positionSet).map((p) => p.id));
  const positions = ALL_POSITIONS.filter((p) => active.has(p.id) || grouped.has(p.id));

  return (
    <main className="page">
      {top}
      <section className="card">
        <h2>Overall</h2>
        <Row label="Total questions" value={all.total} />
        <Row label="Correct" value={all.correct} />
        <Row label="Incorrect" value={all.incorrect} />
        <Row label="Accuracy" value={formatPercent(all.accuracy)} />
        <Row label="Average time" value={formatSec(all.average)} />
        <Row label="Median time" value={formatSec(all.median)} />
        <Row label="Best correct time" value={formatSec(all.best)} />
        <Row label="Average correct time" value={formatSec(all.averageCorrect)} />
        {all.under.map((u) => (
          <Row key={u.seconds} label={`Correct under ${u.seconds.toFixed(1)} sec`} value={`${u.count} (${formatPercent(u.share)})`} />
        ))}
      </section>

      <h2>By staff position</h2>
      {positions.map((p) => {
        const history = grouped.get(p.id) ?? [];
        const s = summarize(history);
        const recent = history.slice(-RECENT_WINDOW);
        const r = summarize(recent);
        const level = mastery(history, settings.targetSec);
        return (
          <section className="card" key={p.id} data-testid={p.id}>
            <h3>
              {noteName(p.letter, settings.naming)} <small>{positionLabel(p)}</small>
              <span className={`badge ${level.toLowerCase()}`}>{level}</span>
            </h3>
            <Row label="Attempts" value={s.total} />
            <Row label="Correct / incorrect" value={`${s.correct} / ${s.incorrect}`} />
            <Row label="Accuracy" value={formatPercent(s.accuracy)} />
            <Row label="Average" value={formatSec(s.average)} />
            <Row label="Median" value={formatSec(s.median)} />
            <Row label="Best" value={formatSec(s.best)} />
            <Row label="Under 1 sec" value={`${s.under[0].count} / ${s.total} (${formatPercent(s.under[0].share)})`} />
            <Row label={`Last ${recent.length}: accuracy, average`} value={`${formatPercent(r.accuracy)}, ${formatSec(r.average)}`} />
            <div className="dots" aria-label="Recent answers, oldest first">
              {recent.map((a, i) => (
                <i key={i} className={a.correct ? 'good' : 'bad'}>{a.correct ? '✓' : '✗'}</i>
              ))}
            </div>
          </section>
        );
      })}
    </main>
  );
}
