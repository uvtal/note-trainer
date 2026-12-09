import { useCallback, useEffect, useRef, useState } from 'react';
import { makeTracker, type HeardNote } from './pitch';

export type MicState = 'off' | 'starting' | 'listening' | 'failed';

/** Runs the microphone while `enabled`. start() must be called from a click. */
export function useMic(enabled: boolean) {
  const [state, setState] = useState<MicState>('off');
  const listener = useRef<((n: HeardNote) => void) | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const wanted = useRef(enabled);
  wanted.current = enabled;

  const shutDown = useCallback(() => {
    stop.current?.();
    stop.current = null;
    setState('off');
  }, []);

  const start = useCallback(async () => {
    if (stop.current) return;
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      const ctx = new AudioContext();
      await ctx.resume();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const feed = makeTracker((n) => listener.current?.(n));
      const timer = window.setInterval(() => {
        analyser.getFloatTimeDomainData(buf);
        feed(buf, ctx.sampleRate, performance.now());
      }, 20);
      stop.current = () => {
        clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
      };
      // The setting may have changed while the permission prompt was open.
      if (wanted.current) setState('listening');
      else shutDown();
    } catch {
      setState('failed');
    }
  }, [shutDown]);

  useEffect(() => {
    if (!enabled) shutDown();
  }, [enabled, shutDown]);

  return { state, start, listener };
}
