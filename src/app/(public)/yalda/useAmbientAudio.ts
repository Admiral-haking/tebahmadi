"use client";
import { useCallback, useEffect, useRef, useState } from "react";

// Original, softly plucked tones. AudioContext is created only after a click.
export function useAmbientAudio(volume: number) {
  const context = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const stop = useCallback(() => {
    if (timer.current !== null) window.clearInterval(timer.current);
    timer.current = null;
    const current = context.current;
    context.current = null;
    if (current && current.state !== "closed") void current.close().catch(() => {});
    setPlaying(false);
  }, []);
  useEffect(() => {
    const visibility = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      if (timer.current !== null) window.clearInterval(timer.current);
      const current = context.current;
      context.current = null;
      if (current && current.state !== "closed") void current.close().catch(() => {});
    };
  }, [stop]);
  async function toggle() {
    if (context.current) { stop(); return; }
    const ctx = new AudioContext();
    context.current = ctx;
    try {
      await ctx.resume();
      if (context.current !== ctx) return;
      const phrase = () => {
        if (volume === 0) return;
        const start = ctx.currentTime + 0.04;
        [220, 247, 262, 330, 294, 262, 247, 220].forEach((frequency, index) => {
          const at = start + index * 0.9;
          const oscillator = ctx.createOscillator(), gain = ctx.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          const level = Math.max(0.0001, volume / 100 * 0.065);
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(level, at + 0.045);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.25);
          oscillator.connect(gain); gain.connect(ctx.destination);
          oscillator.start(at); oscillator.stop(at + 1.26);
        });
      };
      phrase();
      timer.current = window.setInterval(phrase, 7200);
      setPlaying(true);
    } catch (error) { stop(); throw error; }
  }
  return { playing, toggle };
}
