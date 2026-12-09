/**
 * REACTION-TIME LOGIC. All timestamps are on the performance.now() clock.
 */

/**
 * Reveals the note and reports when it became visible.
 * Frame 1: make it visible (the browser paints it at the end of this frame).
 * Frame 2: the first frame is now on screen, so the clock starts here.
 * Returns a cancel function.
 */
export function revealAndStartClock(reveal: () => void, onStart: (startMs: number) => void): () => void {
  let second = 0;
  const first = requestAnimationFrame(() => {
    reveal();
    second = requestAnimationFrame(() => onStart(performance.now()));
  });
  return () => {
    cancelAnimationFrame(first);
    cancelAnimationFrame(second);
  };
}

/**
 * The moment of the tap. event.timeStamp is when the browser received the touch,
 * which excludes any delay before our handler ran. Falls back to "now" if a
 * browser reports it on a different clock.
 */
export function tapTime(eventTimeStamp: number, now: number = performance.now()): number {
  const plausible = eventTimeStamp > 0 && eventTimeStamp <= now + 1 && now - eventTimeStamp < 1000;
  return plausible ? eventTimeStamp : now;
}

/** Round to what is displayed (0.01 s), so "1.00 sec" never counts as "under 1 sec". */
export function toCentiMs(ms: number): number {
  return Math.round(ms / 10) * 10;
}

export function isUnder(ms: number, seconds: number): boolean {
  return toCentiMs(ms) < Math.round(seconds * 1000);
}

export function formatSec(ms: number | null): string {
  return ms === null ? '–' : `${(toCentiMs(ms) / 1000).toFixed(2)} sec`;
}
