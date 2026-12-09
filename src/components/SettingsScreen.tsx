import { AVAILABLE_CLEFS, AVAILABLE_SETS, type Clef, type PositionSet } from '../domain/notes';
import type { Settings } from '../domain/types';

interface Option<T> { value: T; label: string; disabled?: boolean }

function Choice<T extends string | boolean | number>({ title, value, options, onChange }: {
  title: string; value: T; options: Option<T>[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset className="card">
      <legend>{title}</legend>
      <div className="segments">
        {options.map((o) => (
          <button key={String(o.value)} aria-pressed={value === o.value} disabled={o.disabled} onClick={() => onChange(o.value)}>
            {o.label}{o.disabled && <small>Coming soon</small>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function SettingsScreen({ settings, onChange, onNewSession, onReset, onBackup, onRestore, notice }: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onNewSession: () => void;
  onReset: () => void;
  onBackup: () => void;
  onRestore: (file: File) => void;
  notice: string;
}) {
  const clef = (value: Clef, label: string) => ({ value, label, disabled: !AVAILABLE_CLEFS.includes(value) });
  const set = (value: PositionSet, label: string) => ({ value, label, disabled: !AVAILABLE_SETS.includes(value) });
  const step = (delta: number) =>
    onChange({ targetSec: Math.min(5, Math.max(0.5, Math.round((settings.targetSec + delta) * 10) / 10)) });

  return (
    <main className="page">
      <Choice title="Note naming system" value={settings.naming} onChange={(naming) => onChange({ naming })}
        options={[{ value: 'solfege', label: 'Solfège' }, { value: 'letters', label: 'Letter names' }]} />
      <Choice title="Clef" value={settings.clef} onChange={(c) => onChange({ clef: c })}
        options={[clef('treble', 'Treble'), clef('bass', 'Bass')]} />
      <Choice title="Note positions" value={settings.positionSet} onChange={(positionSet) => onChange({ positionSet })}
        options={[set('lines', 'Lines'), set('spaces', 'Spaces'), set('both', 'Lines + Spaces'), set('extended', 'Extended')]} />
      <Choice title="Next note" value={settings.autoNext} onChange={(autoNext) => onChange({ autoNext })}
        options={[{ value: true, label: 'Automatic (1 s)' }, { value: false, label: 'Wait for Ready' }]} />
      <fieldset className="card">
        <legend>Target response time</legend>
        <div className="stepper">
          <button aria-label="Decrease target time" onClick={() => step(-0.1)}>−</button>
          <output>{settings.targetSec.toFixed(1)} sec</output>
          <button aria-label="Increase target time" onClick={() => step(0.1)}>+</button>
        </div>
      </fieldset>
      <Choice title="Lesson length" value={settings.lessonMinutes} onChange={(lessonMinutes) => onChange({ lessonMinutes })}
        options={[1, 2, 3, 4, 5].map((m) => ({ value: m, label: `${m} min` }))} />
      <Choice title="Answer with" value={settings.answerMode} onChange={(answerMode) => onChange({ answerMode })}
        options={[{ value: 'keyboard', label: 'Screen keys' }, { value: 'buttons', label: 'Name buttons' }, { value: 'midi', label: 'My piano (cable)' }, { value: 'piano', label: 'My piano (mic)' }]} />
      <Choice title="Name button order" value={settings.buttonOrder} onChange={(buttonOrder) => onChange({ buttonOrder })}
        options={[{ value: 'random', label: 'Random' }, { value: 'fixed', label: 'Fixed' }]} />
      <Choice title="Sound" value={settings.sound} onChange={(sound) => onChange({ sound })}
        options={[{ value: true, label: 'On' }, { value: false, label: 'Off' }]} />
      <Choice title="Theme" value={settings.theme} onChange={(theme) => onChange({ theme })}
        options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      <fieldset className="card">
        <legend>Backup</legend>
        <button className="wide" onClick={onBackup}>Save backup file</button>
        <label className="wide file">
          Restore from backup file
          <input type="file" accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onRestore(file);
            }} />
        </label>
        {notice && <p role="status">{notice}</p>}
      </fieldset>
      <button className="wide" onClick={onNewSession}>Start new session</button>
      <button className="wide danger" onClick={onReset}>Reset statistics</button>
    </main>
  );
}
