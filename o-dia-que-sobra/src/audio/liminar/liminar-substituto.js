// Sounds of the liminal expansion: the Substitute (design 4.1). He is silent; what the player hears is what he leaves: a few short steps going away
// from the place of the work, and the click of the punch machine that stamps the task he "did". Each sound is a function ({ K, t, r, o }) like the ones in ../oneshots.js.
//   substituto_passos  {n, away}  the soft steps of somebody going away (n steps, each a little weaker than the last)
//   substituto_cartao             the card of the punch clock: a key, the drawer's spring, a small metal clack
import { pick, vary } from '../util.js';

const METAL_CARD = [[1, 0.5, 0.8], [2.4, 0.3, 0.5], [5.1, 0.16, 0.3]];

export const SUBSTITUTO_ONESHOTS = {
  substituto_passos({ K, t, r, o }) {
    const n = o.n ?? 5;
    let tt = t;
    for (let i = 0; i < n; i++) {
      const p = vary(r, 0.22), fade = Math.max(0.15, 1 - i * 0.16);      // going away: each step is a little quieter and duller
      K.noise(tt, 0.1, { f0: (520 + pick(r, 3) * 40) * p * (1 - i * 0.05), f1: 150, q: 0.7, g: 0.4 * fade, off: r() });
      K.tone(tt, 0.08, { f0: 96 * p, f1: 52, g: 0.26 * fade });
      tt += 0.4 + r() * 0.07 + i * 0.012;
    }
    return tt - t + 0.2;
  },
  substituto_cartao({ K, t, r }) {
    const p = vary(r, 0.06);
    K.tick(t, { f0: 1900 * p, g: 0.42 });
    K.tone(t, 0.05, { type: 'square', f0: 940 * p, f1: 620, g: 0.1, att: 0.001 });
    K.noise(t + 0.02, 0.07, { type: 'bandpass', f0: 2600, q: 1.4, g: 0.16, att: 0.001, off: r() });
    K.metal(t + 0.1, 760 * p, METAL_CARD, { g: 0.24, decay: 0.6 });
    K.tick(t + 0.11, { f0: 3600, g: 0.1 });
    return 0.9;
  },
};
export const SUBSTITUTO_LOOPS = {};
export const SUBSTITUTO_TRIM = { substituto_passos: -4, substituto_cartao: -2 };      // dB, as TRIM_DB in ../index.js
export const SUBSTITUTO_WET = { substituto_passos: 0.55, substituto_cartao: 0.45 };   // 0..1 send to the room's reverb, as WET in ../index.js
