import { useEffect, useRef, useState } from 'react';
import { useMic } from './audio/useMic';
import { useMidi } from './audio/useMidi';
import { Lessons } from './components/Lessons';
import { Practice } from './components/Practice';
import { Progress } from './components/Progress';
import { SettingsScreen } from './components/SettingsScreen';
import { Stats } from './components/Stats';
import { Songs } from './songs/SongsScreen';
import type { Attempt, Settings } from './domain/types';
import { deserialize, emptyData, load, save, serialize, STORAGE_KEY, type AppData } from './storage';

type Tab = 'lessons' | 'practice' | 'songs' | 'stats' | 'settings';
type Confirm = 'reset' | 'session' | 'restore' | null;
const TAB_NAMES: Record<Tab, string> = { lessons: 'Lessons', practice: 'Practice', songs: 'Songs', stats: 'Statistics', settings: 'Settings' };

function useFontReady(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let timer = 0;
    const check = () => {
      const loaded = [...document.fonts].some((f) => f.family.includes('Bravura') && f.status === 'loaded');
      if (loaded) setReady(true);
      else timer = window.setTimeout(check, 50);
    };
    check();
    return () => clearTimeout(timer);
  }, []);
  return ready;
}

export default function App() {
  const [data, setData] = useState<AppData>(load);
  const [tab, setTab] = useState<Tab>('lessons');
  const [busy, setBusy] = useState(false); // a lesson is on
  const [restored, setRestored] = useState<AppData | null>(null);
  const [notice, setNotice] = useState('');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fontReady = useFontReady();
  const mic = useMic(data.settings.answerMode === 'piano');
  // Songs always use the piano's MIDI, whatever the answer setting is.
  const midi = useMidi(data.settings.answerMode === 'midi' || tab === 'songs');

  // Save after every change, but never merely because the app was opened.
  const lastSaved = useRef(data);
  useEffect(() => {
    if (lastSaved.current === data) return;
    lastSaved.current = data;
    setSaveFailed(!save(data));
  }, [data]);

  // Another open tab or window saved: take its data instead of overwriting it later.
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const next = load();
      lastSaved.current = next;
      setData(next);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  useEffect(() => {
    const { theme } = data.settings;
    if (theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [data.settings.theme]);

  useEffect(() => {
    if (confirm) dialog.current?.showModal();
  }, [confirm]);

  const addAttempt = (a: Attempt) => setData((d) => ({ ...d, attempts: [...d.attempts, a] }));
  const changeSettings = (patch: Partial<Settings>) => setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));

  const confirmed = () => {
    if (confirm === 'reset') setData((d) => ({ ...emptyData(), settings: d.settings }));
    if (confirm === 'restore' && restored) {
      setData(restored);
      setNotice('Backup restored.');
    }
    if (confirm === 'session') setData((d) => ({ ...d, sessionStart: d.attempts.length }));
    dialog.current?.close();
  };

  const backup = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([serialize(data)], { type: 'application/json' }));
    link.download = `note-trainer-backup-${new Date().toLocaleDateString('en-CA')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setNotice(`Saved ${link.download} to your downloads.`);
  };

  const chooseBackup = async (file: File) => {
    try {
      setRestored(deserialize(await file.text()));
      setNotice('');
      setConfirm('restore');
    } catch {
      setNotice('That file is not a Note Trainer backup.');
    }
  };

  const { settings, attempts, sessionStart, lessons } = data;

  return (
    <div className="app">
      {!busy && (
        <nav>
          {(Object.keys(TAB_NAMES) as Tab[]).map((t) => (
            <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
              {TAB_NAMES[t]}
            </button>
          ))}
        </nav>
      )}
      {saveFailed && <p className="warning" role="alert">Progress could not be saved on this device.</p>}

      {tab === 'lessons' && (
        <Lessons settings={settings} attempts={attempts} lessons={lessons} fontReady={fontReady} mic={mic} midi={midi}
          onAnswer={addAttempt} onBusy={setBusy}
          onFinished={(record) => setData((d) => ({ ...d, lessons: [...d.lessons, record] }))} />
      )}
      {tab === 'practice' && (
        <Practice
          // A change of clef or note set starts a clean question.
          key={`${settings.clef}-${settings.positionSet}`}
          settings={settings}
          attempts={attempts}
          sessionAttempts={attempts.slice(sessionStart)}
          fontReady={fontReady}
          mic={mic}
          midi={midi}
          onAnswer={addAttempt}
        />
      )}
      {tab === 'songs' && (
        <Songs songs={data.songs} fontReady={fontReady} midi={midi} onBusy={setBusy}
          onProgress={(key, progress) => setData((d) => ({ ...d, songs: { ...d.songs, [key]: progress } }))} />
      )}
      {tab === 'stats' && <Stats settings={settings} attempts={attempts} top={<Progress lessons={lessons} />} />}
      {tab === 'settings' && (
        <SettingsScreen settings={settings} onChange={changeSettings}
          onNewSession={() => setConfirm('session')} onReset={() => setConfirm('reset')}
          onBackup={backup} onRestore={chooseBackup} notice={notice} />
      )}

      <dialog ref={dialog} onClose={() => setConfirm(null)}>
        <p>
          {confirm === 'reset' ? 'Delete ALL statistics, lessons, song progress and history? This cannot be undone. Settings are kept.'
            : confirm === 'restore' ? `Replace everything here with the backup (${restored?.attempts.length} answers, ${restored?.lessons.length} lessons)?`
            : 'Start a new session? Lifetime statistics are kept.'}
        </p>
        <div className="segments">
          <button onClick={() => dialog.current?.close()}>Cancel</button>
          <button className={confirm === 'reset' ? 'danger' : ''} onClick={confirmed}>
            {confirm === 'reset' ? 'Delete' : confirm === 'restore' ? 'Restore' : 'Start'}
          </button>
        </div>
      </dialog>
    </div>
  );
}
