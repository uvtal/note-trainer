# Note Trainer

Treble-clef line-note reading trainer. React 19, TypeScript, VexFlow 5, Vite 8. No backend.

## Run (needs Node.js 22.12 or newer)

    npm install
    npm run dev          # development, http://localhost:5173
    npm run build        # production PWA in dist/
    npm run preview      # serve dist/, http://localhost:4173
    npm test             # logic tests
    npm run build:single # one self-contained HTML file in dist-single/ (no PWA)

Browser test (Python Playwright; run while `npm run preview` is running):

    pip install playwright && playwright install chromium
    python tests/browser_test.py

## Open and install on Android

Installing as a PWA with offline use needs HTTPS (or localhost).

**Option A: static HTTPS hosting (simplest).** Drag the `dist` folder to https://app.netlify.com/drop.
Without signing in, the site gets a temporary password, so sign up (free) and claim it. If the
project is private by default, make it public. Any other static HTTPS host also works.
Then open the URL in Chrome on the phone, open the ⋮ menu and choose "Install app" or
"Add to Home screen" (the wording depends on the Chrome version).

**Option B: USB, no hosting.** Run `npm run preview` on the computer, enable USB debugging on the
phone, connect it, open `chrome://inspect/#devices` on the computer, set Port forwarding
`4173 -> localhost:4173`, then open http://localhost:4173 on the phone and install.

**Quick look on the same Wi-Fi:** open http://COMPUTER-IP:4173. This is plain HTTP, so no install
and no offline use.

Progress is stored in the browser for that exact address. A different address starts empty, and
clearing Chrome's site data deletes it. After uploading a new version, close the app fully and
reopen it (possibly twice) to get the update.

## Where things are

| What | File |
|---|---|
| Reaction-time logic | `src/domain/timing.ts`; start/stop wiring in `src/components/Practice.tsx` |
| Note definitions | `src/domain/notes.ts` |
| Adaptive selection | `src/domain/adaptive.ts` |
| Mastery levels | `src/domain/mastery.ts` |
| Statistics | `src/domain/stats.ts` |
| Saving | `src/storage.ts` |
| Staff drawing | `src/components/Staff.tsx` |
| Screens | `src/App.tsx`, `src/components/` |
| PWA | `public/manifest.webmanifest`, service worker generated in `vite.config.ts` |

## Levels and automatic mode

Settings > Note positions: Lines, Spaces, Lines + Spaces, Extended (adds C4, D4 below and G5, A5 above).
Settings > Next note: Automatic shows the next note 1 s after an answer (`AUTO_NEXT_MS` in
`Practice.tsx`); Start/Stop or Space controls it. Wait for Ready is the manual flow.

## Enable bass clef

Bass positions are already defined in `src/domain/notes.ts`:

    export const AVAILABLE_CLEFS: Clef[] = ['treble', 'bass'];

## Answering

Piano keyboard on screen (default), name buttons, or your own piano. The exact key counts.

## Answer with your own piano

Open `note-trainer.html` in Chrome or Edge, choose My piano (mic), press Start microphone. Code: `src/audio/`.

## Answer by cable (MIDI)

Settings > Answer with > My piano (cable), then Connect piano. Chrome or Edge. The first key pressed
is the answer; the clock stops at the key message's timestamp. Code: `src/audio/useMidi.ts`.

## Lessons

The Lessons tab runs lessons through 7 stages (`src/domain/lessons.ts`). Length is 1 to 5 minutes
(Settings > Lesson length, default 5). Parts of a 5-minute lesson: warm-up 60 s, strengthen 120 s,
new notes 60 s, challenge 45 s, then a summary; shorter lessons scale these in proportion. A stage is
passed when one lesson has enough answers (6 per minute: 30 for 5 minutes, 6 for 1 minute), 90% correct,
median time up to 2 s, and every note of the stage has been met 5+ times.
All lessons can be started at any time; passed stages show a checkmark. Free practice (Practice tab) has no locks.
Settings > Backup saves and restores all data as a file.

## Songs (memorizing a passage)

The Songs tab teaches a passage by heart on your own piano. It needs MIDI (cable, or Bluetooth MIDI on
Android Chrome); there is no on-screen keyboard for songs yet. Code: `src/songs/`.

* Passages: bars 1-20 of the fugue of Bach's Toccata and Fugue in D minor (organ edition, passages of 4 bars),
  and bars 1-60 of Scott Joplin's Maple Leaf Rag (passages of 8 bars). Right and left hand separately.
  Both are public domain; the notes come from the Mutopia Project MIDI files in `songs/mutopia-source/`.
* The rag follows the printed bars: repeats are not played twice, and bars 33-48 repeat bars 1-16, so they have
  no passage. The MIDI file plays every repeat (144 bars); `scripts/make_songs.mjs` maps printed bars to it.
* Each passage has three versions: right hand, left hand, and "Both hands" (a grand staff, treble above bass).
  Learn each hand first, then put them together; nothing is locked.
* Both hands: every time either hand starts a note is one column. All notes of a column must be played, in any
  order (no timing check). A hand with no new note in a column shows nothing there. Note lengths in this view
  are the length of the column, so the rhythm is approximate.
* A passage is cut into parts, usually one per bar (a long bar is split in two). Silent bars have no part.
* Learning order: part 1, part 2, parts 1-2 together, part 3, parts 2-3, ... then the whole passage.
* Each part is played in rounds. The notes fade (random order, the first note last) until only the first note
  is shown, then none. A clean round moves on, 3 or more mistakes bring notes back. A wrong note shows only
  that note (red) and you play it to continue.
* "Random start" plays two parts from a random place. "Review" plays the whole passage from memory.
  Reviews come due 1, 3, 7, 14 and 30 days after learning; a failed review starts the cycle again.
* Progress is saved with the rest of your data (and in the backup file).
* Rhythm is shown from the gaps between notes, rounded to sixteenths; rests are not drawn, and timing is not
  judged (only the notes). Check the passage against your own score.
* Notes are spelled with a fixed table per key (D minor: B flat, C sharp, G sharp, ...), so a note can look
  like G sharp where your score has A flat. The key on the piano is the same.
* To change the bars or add a piece, edit `PIECES` in `scripts/make_songs.mjs`, put the `.mid` file in
  `songs/mutopia-source/`, and run `npm run songs`. It rewrites `src/songs/pieces.ts`. Changing a passage's
  id or bars starts its progress from zero (progress is saved per passage).
* Browser test: `python tests/songs_test.py` while `npm run preview` is running.

## Timing

* The note is drawn hidden. One animation frame reveals note and button labels together; the clock
  starts at the next frame, when that picture is on screen.
* It stops at the `pointerdown` event's own timestamp (finger touching, not lifting).
* Only the first answer counts. Leaving the app or the Practice tab discards the open question.
* The phone's touch and display latency cannot be measured from a web page, so treat times as
  consistent for comparing yourself, not as laboratory values.
* With random button order, finding the button is part of the measured time.
  Choose Fixed to reduce that.

## Adaptive algorithm

Weight per note, from its last 15 attempts (each older one counts 0.85 of the next newer):

    weight = 1 + 4 x error rate + 2 x slowness + 2 x lack of practice + 1.5 if last answer wrong

* slowness: correct answers only; 0 at the target time, 1 at three times the target.
* lack of practice: 1 with no attempts, 0 from 10 attempts.
* The next note is a weighted random pick. The previous note is excluded; the one before it counts half.
* The floor of 1 means mastered notes still appear.

## Mastery (target time T, default 1.0 s)

* Learning: fewer than 5 attempts, or under 80% correct in the last 10.
* Mastered: 12+ attempts, in the last 10 at least 90% correct and 80% correct under T, last 3 all correct.
* Fast: at least 60% of the last 10 correct under 1.25 x T.
* Improving: everything else.

## Definitions

* "Under N sec" counts answers that were correct and under N after rounding to 0.01 s.
  Its percentage is out of all questions.
* Average and median include wrong answers; "Best" counts correct answers only.
* The fixed "Under 1 sec" statistics do not change with the target setting.
* Mastery is recalculated from saved attempts, so it persists with them.
