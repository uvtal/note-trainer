/** PIANO LISTENING: YIN pitch detection and one event per key press. */
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function detectPitch(buf: Float32Array, rate: number, minHz = 55, maxHz = 2100): number | null {
  const tauMax = Math.min(Math.floor(rate / minHz), buf.length >> 1);
  const tauMin = Math.floor(rate / maxHz);
  const size = buf.length - tauMax;
  const d = new Float32Array(tauMax + 1);
  d[0] = 1;
  let sum = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let diff = 0;
    for (let i = 0; i < size; i++) {
      const x = buf[i] - buf[i + tau];
      diff += x * x;
    }
    sum += diff;
    d[tau] = sum ? (diff * tau) / sum : 1;
  }
  for (let tau = Math.max(2, tauMin); tau < tauMax; tau++) {
    if (d[tau] >= 0.15) continue;
    while (tau + 1 < tauMax && d[tau + 1] < d[tau]) tau++;
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const bend = a - 2 * b + c;
    return rate / (tau + (bend ? (a - c) / (2 * bend) : 0));
  }
  return null;
}

/** Nearest key (A4 = 440 Hz), written like "F#4". */
export function pitchName(hz: number): string {
  return midiName(Math.round(69 + 12 * Math.log2(hz / 440)));
}

/** MIDI key number to name: 60 = "C4" (middle C). */
export function midiName(midi: number): string {
  return `${SHARP_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

export interface HeardNote {
  pitch: string;
  /** When the key was struck (performance.now() clock), not when it was recognised. */
  onset: number;
}

const GATE = 0.01;
const BLOCK = 128;

const rms = (buf: Float32Array, from: number, length: number) => {
  let e = 0;
  for (let i = from; i < from + length; i++) e += buf[i] * buf[i];
  return Math.sqrt(e / length);
};

export function makeTracker(onNote: (n: HeardNote) => void) {
  let onset: number | null = null;
  let candidate = '';
  let count = 0;
  let reported = false;
  let floor = Infinity;

  return (buf: Float32Array, rate: number, now: number): number => {
    const level = rms(buf, buf.length - 1024, 1024);
    if (level < GATE) {
      onset = null;
      reported = false;
      count = 0;
      return level;
    }
    const settling = onset !== null && now - onset < 100;
    const struck = onset === null || (!settling && level > floor * 1.8);
    if (struck) {
      // Find where in the window the sound started.
      const threshold = onset === null ? GATE : floor * 1.8;
      let i = buf.length - 2048;
      while (i < buf.length - BLOCK && rms(buf, i, BLOCK) < threshold) i += BLOCK;
      onset = now - ((buf.length - i) / rate) * 1000;
      reported = false;
      count = 0;
      floor = level;
    }
    floor = settling ? level : Math.min(floor, level);
    if (reported) return level;

    const hz = detectPitch(buf, rate);
    if (!hz) {
      count = 0;
      return level;
    }
    const pitch = pitchName(hz);
    count = pitch === candidate ? count + 1 : 1;
    candidate = pitch;
    if (count >= 4) {
      reported = true;
      onNote({ pitch, onset: onset! });
    }
    return level;
  };
}
