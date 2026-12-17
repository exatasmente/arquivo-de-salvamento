// Sounds of the liminal expansion: the Promoters (part 2, design 5.3). Same contract as ../oneshots.js (fn({ K, t, r, o }) -> seconds); the
// aggregator (./index.js) merges them into the engine's tables. No voice, nothing is a bang: a sheet of cardboard that moved, somewhere.
// Everything is a function of the seed and of time.
//   papel_range    the cue of a jump: a stiff sheet dragged and settling, a dry rustle with the low knock of its foot. The game plays it at the
//                  stop the cutout landed on (directional), only within 25 m, with a far reach (ref 4, rolloff 0.8).
//   papelao_pega   the player lifts a cutout: the board flexes, a soft creak of the fluted edge.
//   papelao_poe    a cutout set down (on the floor, or back in the iron rack: o.ferro adds the tick of the rail).
import { vary } from '../util.js';

export const PROMOTORES_ONESHOTS = {
  papel_range({ K, t, r, o }) {
    const p = vary(r, 0.12);
    // the drag: two or three overlapping scrapes of dry paper, bright and short
    let tt = t;
    const n = 2 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const d = 0.09 + r() * 0.12;
      K.noise(tt, d, { type: 'bandpass', f0: 2300 * p, f1: 3600 * p, q: 1.0, g: 0.11, att: 0.02, off: r() });
      K.noise(tt + d * 0.3, d * 0.8, { type: 'bandpass', f0: 1200 * p, q: 1.3, g: 0.07, att: 0.01, off: r() });
      tt += d * (0.55 + r() * 0.3);
    }
    // the board's foot finding the floor, and a last flutter of the sheet
    K.tone(tt + 0.02, 0.07, { f0: 120 * p, f1: 70, g: 0.12, att: 0.003 });
    K.noise(tt + 0.02, 0.05, { kind: 'brown', type: 'lowpass', f0: 500, q: 0.7, g: 0.16, att: 0.002, off: r() });
    K.noise(tt + 0.1, 0.16, { type: 'bandpass', f0: 3000 * p, q: 1.6, g: 0.035, att: 0.04, am: { rate: 22, depth: 0.6 }, off: r() });
    return tt - t + (o.tail ?? 0.4);
  },
  papelao_pega({ K, t, r }) {
    const p = vary(r, 0.1);
    K.noise(t, 0.22, { type: 'bandpass', f0: 900 * p, f1: 1500 * p, q: 1.2, g: 0.1, att: 0.03, am: { rate: 31, depth: 0.5 }, off: r() });
    K.tone(t + 0.05, 0.16, { type: 'sawtooth', f0: 160 * p, f1: 210 * p, g: 0.016, att: 0.04, lp: 900, vib: { rate: 31, depth: 18 } });
    K.noise(t + 0.18, 0.12, { type: 'bandpass', f0: 2600 * p, q: 1.4, g: 0.05, att: 0.01, off: r() });
    return 0.45;
  },
  papelao_poe({ K, t, r, o }) {
    const p = vary(r, 0.1);
    K.noise(t, 0.1, { type: 'bandpass', f0: 1700 * p, q: 1.1, g: 0.08, att: 0.01, off: r() });
    K.tone(t + 0.06, 0.08, { f0: 110 * p, f1: 65, g: 0.14, att: 0.003 });
    K.noise(t + 0.06, 0.06, { kind: 'brown', type: 'lowpass', f0: 420, q: 0.7, g: 0.15, att: 0.002, off: r() });
    if (o.ferro) K.tick(t + 0.09, { f0: 3100, g: 0.1 });
    return 0.4;
  },
};
export const PROMOTORES_LOOPS = {};
export const PROMOTORES_TRIM = { papel_range: -2, papelao_pega: 2, papelao_poe: 1 };      // dB, as TRIM_DB in ../index.js
export const PROMOTORES_WET = { papel_range: 0.6, papelao_poe: 0.4 };                       // 0..1 send to the room's reverb, as WET in ../index.js
export const PROMOTORES_NAMES = [...Object.keys(PROMOTORES_ONESHOTS), ...Object.keys(PROMOTORES_LOOPS)];
