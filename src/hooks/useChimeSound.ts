import { useCallback, useEffect, useRef } from 'react';

type AudioContextConstructor = typeof AudioContext;

function getAudioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & { webkitAudioContext?: AudioContextConstructor };
  return window.AudioContext || win.webkitAudioContext || null;
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startTime: number,
  duration: number,
  peakGain: number
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'sine';
  osc.frequency.setValueAtTime(frequency, startTime);

  // Add a very gentle second harmonic so the chime sounds bell-like on TV speakers
  const overtone = ctx.createOscillator();
  const overtoneGain = ctx.createGain();
  overtone.type = 'triangle';
  overtone.frequency.setValueAtTime(frequency * 2, startTime);
  overtoneGain.gain.setValueAtTime(0.12, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gain);
  overtone.connect(overtoneGain);
  overtoneGain.connect(gain);
  gain.connect(ctx.destination);

  osc.start(startTime);
  overtone.start(startTime);
  osc.stop(startTime + duration + 0.02);
  overtone.stop(startTime + duration + 0.02);
}

/**
 * Plays a pleasant two-tone "ding-dong" chime via Web Audio API.
 * Requires no external audio files and works on legacy Chromium WebViews.
 */
export function useChimeSound() {
  const audioCtxRef = useRef<AudioContext | null>(null);

  const ensureContext = useCallback((): AudioContext | null => {
    const AudioCtx = getAudioContextConstructor();
    if (!AudioCtx) return null;

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      try {
        audioCtxRef.current = new AudioCtx();
      } catch {
        return null;
      }
    }

    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay restriction errors until a user gesture occurs
      });
    }
    return ctx;
  }, []);

  // Automatically unlock AudioContext on the first user interaction
  useEffect(() => {
    const unlock = () => {
      ensureContext();
    };

    document.addEventListener('pointerdown', unlock, { passive: true });
    document.addEventListener('keydown', unlock, { passive: true });
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {
          // ignore
        });
      }
    };
  }, [ensureContext]);

  const playChime = useCallback(() => {
    try {
      const ctx = ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime + 0.02;
      // Classic two-tone retail doorbell: E5 (ding) -> C5 (dong)
      scheduleTone(ctx, 659.25, now, 0.58, 0.32);
      scheduleTone(ctx, 523.25, now + 0.24, 0.85, 0.28);
    } catch {
      // Safely ignore audio failures on restricted signage hardware
    }
  }, [ensureContext]);

  return { playChime };
}
