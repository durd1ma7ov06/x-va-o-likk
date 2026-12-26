import { useState } from 'react';
import { tg } from './net.ts';
let on = localStorage.getItem('sound') !== '0';
let ctx: AudioContext | null = null;
const NOTES = { move: [[330, 0]], opp: [[440, 0]], win: [[523, 0], [659, 0.12], [784, 0.24]], lose: [[392, 0], [294, 0.16]], draw: [[440, 0], [440, 0.16]] };
export function sound(k: keyof typeof NOTES) {
  try { if (k !== 'move' && k !== 'opp') tg?.HapticFeedback?.notificationOccurred(k === 'win' ? 'success' : 'warning'); } catch { /* eski versiya */ }
  if (!on) return;
  try {
    const c = (ctx ??= new AudioContext());
    void c.resume();
    for (const [freq, at] of NOTES[k]) {
      const o = c.createOscillator(), v = c.createGain(), t0 = c.currentTime + at;
      o.frequency.value = freq;
      v.gain.setValueAtTime(0.12, t0);
      v.gain.exponentialRampToValueAtTime(0.001, t0 + 0.13);
      o.connect(v).connect(c.destination);
      o.start(t0); o.stop(t0 + 0.14);
    }
  } catch { /* ovozsiz qurilma */ }
}
export function useSound() {
  const [v, set] = useState(on);
  return [v, () => { on = !on; localStorage.setItem('sound', on ? '1' : '0'); set(on); if (on) sound('move'); }] as const;
}
