# Note Trainer — project context

Owner: Tal (Hebrew speaker; answer in Hebrew or English, never mix English words inside Hebrew sentences — put English terms on their own line).
Working style: when Tal says he is only consulting or asking, do NOT write or change code. Start coding only when he asks.

## Goal
Learn piano pieces by memory from a real piano (Kawai ES120, USB-B "USB to Host" + Bluetooth MIDI) instead of rewinding YouTube.
First pieces: opening of the fugue from Toccata and Fugue in D minor, Sting's Shape of My Heart, and Scott Joplin's Maple Leaf Rag.
Do not reproduce copyrighted scores; scores must come from the user (MusicXML import).

## Staged plan
- Stage 0 (done): MIDI test pages.
- Stage 1 (done): answering via MIDI / mic / on-screen keyboard.
- Stage 2 (done): lessons, 7 stages, progress, bass clef, backup/restore. All lessons are open (no locks); passed stages show a checkmark, the first unpassed one is suggested.
- Stage 3 (first version built, untested on a real piano): Songs tab (`src/songs/`). Fugue bars 1-20 (organ edition, user prefers it) and Maple Leaf Rag bars 1-60 as printed (repeats skipped; bars 33-48 = bars 1-16), each hand separately and "Both hands" together (aligned grand staff, one column per onset of either hand; `StepData.right/left`) in 4-bar / 8-bar passages, cut from Mutopia public-domain MIDI by `scripts/make_songs.mjs` (`npm run songs`). One hand, chunks, notes fade until only the first remains, wrong note reveals only that note, chaining, random start, review after 1/3/7/14/30 days. MIDI input only (no on-screen keyboard for songs yet: it has no black keys). Rhythm is approximate (gaps rounded to 16ths, no rests), timing not judged. Not yet: MusicXML import, more bars, Shape of My Heart, timing/rhythm judging, rests drawn.
- Stage 4: two hands and chords, MusicXML import. Maple Leaf Rag is a target here (syncopation, left-hand leaps).
- Stage 5: Shape of My Heart and Maple Leaf Rag from a score supplied by the user (Maple Leaf Rag is public domain; Shape of My Heart needs a legally obtained arrangement).

## Open observations from real use
- Tal finished the treble stages (avg under 1 s) but reading a real page of notes was slow: both naming the note and finding the key. Stepwise moves are easy for him, leaps are hard.
- Notes below middle C on the treble staff are NOT in the trainer (treble set stops at C4). Candidate fix: extend ledger lines below; or add an interval / leap training mode. Decide after Tal checks his piece's range.
- Android phone: BLE MIDI to Chrome Web MIDI works perfectly. App is deployed on GitHub Pages (HTTPS, installable PWA). iOS has no Web MIDI in Safari/Chrome.
- A full 5-minute lesson was never run end to end (tests used 60 s lessons: `?lesson=N`).
- Cosmetic: in the mixed stage, the middle C label overlaps the highlighted key.

## Tech
React 19, TypeScript, Vite 8, VexFlow 5 (`vexflow/bravura`), vitest. Single-file build via vite-plugin-singlefile.
- `npm install`, `npm run dev`, `npm test`, `npm run build`, `npm run build:single` (output dist-single/index.html, opens from file:// in Chrome/Edge).
- Browser tests are Python Playwright in `tests/*.py` (stage2_test.py takes ~25 min, `--short` skips the stage loop).
- Timing: `performance.now()`, note drawn hidden then revealed via double requestAnimationFrame; answer time from `event.timeStamp`.
- MIDI: only note-on with velocity > 0; repeats of the same key within 30 ms ignored; only first key of a chord counts.
- Data: localStorage key `note-trainer:v1`; attempts stored compactly `[time, positionId, selected, ms]`; stats computed from attempts; lessons stored in the same blob.
- Adaptive weight: `1 + 4·error + 2·slowness + 2·lack + 1.5 if last wrong`, last 15 attempts, 0.85 decay.
- Lessons: PASS = 30 answers, 90% accuracy, median 2000 ms, 5 per note; lesson = 300 s (60 warm-up, 120 strengthen, 60 new, 45 challenge). Lesson length is a setting, 1-5 min (`settings.lessonMinutes`); the 30-answer rule scales to 6 per minute (`minAnswers`).

## Layout
`src/domain/` (notes, types, timing, stats, mastery, adaptive, lessons), `src/storage.ts`, `src/audio/` (pitch YIN, useMic, useMidi), `src/components/` (Staff, Keyboard, Practice, Lessons, Progress, Stats, SettingsScreen), `src/songs/` (songs.ts logic, pieces.ts generated, SongStaff, SongsScreen), `scripts/make_songs.mjs`, `songs/mutopia-source/` (MIDI + LilyPond, public domain), `tests/`.
Windows is case-insensitive: do not name two files that differ only by case (songs.ts vs Songs.tsx broke the build once).
Local npm: plain `npm` here is a stale v6; run `node "C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js" ...` or delete `%APPDATA%\npm\node_modules\npm`.
