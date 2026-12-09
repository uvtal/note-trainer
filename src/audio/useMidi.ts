import { useCallback, useEffect, useRef, useState } from 'react';
import { midiName, type HeardNote } from './pitch';

export type MidiState = 'off' | 'starting' | 'listening' | 'nodevice' | 'failed';

/** The same key again this quickly is a repeated message, not a new press. */
const REPEAT_MS = 30;

/** Listens to a piano on a USB cable (Web MIDI) while `enabled`. start() must be called from a click. */
export function useMidi(enabled: boolean) {
  const [state, setState] = useState<MidiState>('off');
  const listener = useRef<((n: HeardNote) => void) | null>(null);
  const access = useRef<MIDIAccess | null>(null);
  const wanted = useRef(enabled);
  wanted.current = enabled;

  const detach = useCallback(() => {
    if (access.current) {
      access.current.onstatechange = null;
      access.current.inputs.forEach((i) => (i.onmidimessage = null));
      access.current = null;
    }
    setState('off');
  }, []);

  const start = useCallback(async () => {
    setState('starting');
    try {
      const midi = await navigator.requestMIDIAccess();
      if (!wanted.current) return setState('off');
      access.current = midi;
      const lastOn = new Map<number, number>();
      const onMessage = (e: MIDIMessageEvent) => {
        const [status, key, strength] = e.data!;
        if ((status & 0xf0) !== 0x90 || strength === 0) return; // only key presses
        const repeat = e.timeStamp - (lastOn.get(key) ?? -Infinity) < REPEAT_MS;
        lastOn.set(key, e.timeStamp);
        if (!repeat) listener.current?.({ pitch: midiName(key), onset: e.timeStamp });
      };
      const attach = () => {
        const inputs = [...midi.inputs.values()].filter((i) => i.state === 'connected');
        inputs.forEach((i) => (i.onmidimessage = onMessage));
        setState(inputs.length ? 'listening' : 'nodevice');
      };
      midi.onstatechange = attach;
      attach();
    } catch {
      setState('failed');
    }
  }, []);

  useEffect(() => {
    if (!enabled) detach();
  }, [enabled, detach]);

  return { state, start, listener };
}
