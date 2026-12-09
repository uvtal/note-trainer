import type { LessonRecord } from '../domain/lessons';

function Line({ title, values, format, max }: { title: string; values: number[]; format: (v: number) => string; max: number }) {
  const x = (i: number) => 4 + (i * 292) / Math.max(1, values.length - 1);
  const y = (v: number) => 56 - (v / max) * 48;
  return (
    <figure className="chart">
      <figcaption><span>{title}</span><b>{format(values[values.length - 1])}</b></figcaption>
      <svg viewBox="0 0 300 60" role="img" aria-label={`${title}, last ${values.length} lessons`}>
        <line x1="0" x2="300" y1="56" y2="56" className="axis" />
        <polyline points={values.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        {values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" />)}
      </svg>
    </figure>
  );
}

/** Last 20 lessons. */
export function Progress({ lessons }: { lessons: LessonRecord[] }) {
  const recent = lessons.slice(-20);
  if (!recent.length) return <section className="card"><h2>Progress</h2><p>Finish a lesson to see your progress here.</p></section>;
  const times = recent.map((l) => l.median / 1000);
  return (
    <section className="card">
      <h2>Progress</h2>
      <Line title="Typical time per lesson (lower is better)" values={times} max={Math.max(...times) * 1.1} format={(v) => `${v.toFixed(2)} sec`} />
      <Line title="Correct per lesson" values={recent.map((l) => (l.total ? (100 * l.correct) / l.total : 0))} max={100} format={(v) => `${Math.round(v)}%`} />
    </section>
  );
}
