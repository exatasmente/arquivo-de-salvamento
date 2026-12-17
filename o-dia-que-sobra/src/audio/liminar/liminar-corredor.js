// Sounds of the liminal expansion: the punch card corridor (space B, systems/liminar/space-b.js). Same contract as ../oneshots.js and ../loops.js
// (fn({ K, t, r, o }) -> seconds; a loop is fn(L)). Synthesized live, a function of the seed and of time. Nothing is a bang.
//   corredor_clac      the punch clock stamping a card: the lever's ratchet, the solenoid's thump, the little bell of the hour
//   corredor_sirene    the shift siren of a factory, short: a motor siren that climbs, holds and falls (the game plays it twice)
//   corredor_macaneta  a handle tried on a door that does not open: the latch rattles against the strike, nothing gives
//   corredor_ar        the air of a long closed corridor coming through a door that opens: a low hush and the tubes heard far
//   corredor_tubo      (loop) the corridor's tubes: a steady ballast hum, one tube that ticks now and then, the far rumble of a fan
import { vary } from '../util.js';

const gain = (ctx, v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const filt = (ctx, type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };

export const CORREDOR_ONESHOTS = {
  corredor_clac({ K, t, r }) {
    const p = vary(r, 0.08);
    for (let i = 0; i < 4; i++) K.tick(t + i * 0.028, { f0: 2400 + i * 180, g: 0.14 });                  // the lever's ratchet
    const hit = t + 0.13;
    K.noise(hit, 0.09, { kind: 'brown', type: 'lowpass', f0: 900 * p, f1: 200, g: 0.5, att: 0.001 });       // the solenoid's thump on the card
    K.tone(hit, 0.12, { f0: 120 * p, f1: 60, g: 0.35, att: 0.001 });
    K.metal(hit + 0.005, 1850 * p, [[1, 0.07, 0.25], [2.76, 0.03, 0.15], [5.4, 0.015, 0.08]]);             // the type wheel's ring
    K.tick(hit + 0.2, { f0: 1600, g: 0.12 });                                                             // the lever comes back
    K.metal(hit + 0.24, 2600 * p, [[1, 0.05, 0.5], [2.1, 0.02, 0.35]]);                                  // a small bell
    return 0.95;
  },
  corredor_sirene({ K, t, r, o }) {
    const d = o.dur ?? 1.5, p = vary(r, 0.03);
    const up = d * 0.35, hold = d * 0.35, down = d - up - hold;
    // the motor siren: a sawtooth through a low-pass, its pitch rising with the rotor and falling as it slows
    K.tone(t, up + 0.02, { type: 'sawtooth', f0: 180 * p, f1: 620 * p, fdur: up, g: 0.11, att: up * 0.6, lp: 1800 });
    K.tone(t + up, hold, { type: 'sawtooth', f0: 620 * p, f1: 640 * p, g: 0.11, att: 0.01, sus: 0.02, lp: 1800, vib: { rate: 5, depth: 6 } });
    K.tone(t + up + hold, down, { type: 'sawtooth', f0: 640 * p, f1: 170 * p, g: 0.11, att: 0.005, sus: down * 0.9, lp: 1500 });
    K.tone(t, d, { f0: 312 * p, f1: 320 * p, g: 0.035, att: up, sus: down, lp: 900 });                    // the body under it
    K.noise(t, d, { type: 'bandpass', f0: 1200, q: 2, g: 0.025, att: up, sus: down, am: { rate: 31, depth: 0.5 }, off: r() });   // the rotor's chop
    return d + 0.4;
  },
  corredor_macaneta({ K, t, r }) {
    const p = vary(r, 0.12);
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.11 + r() * 0.02;
      K.tick(tt, { f0: 2100 * p, g: 0.16 });
      K.tone(tt, 0.05, { f0: 330 * p, f1: 240, g: 0.12, att: 0.001 });
      K.metal(tt + 0.004, 1300 * p, [[1, 0.035, 0.07], [2.3, 0.02, 0.05]]);
    }
    K.noise(t + 0.36, 0.08, { kind: 'brown', f0: 500, g: 0.12, att: 0.002 });                             // the latch falls back
    return 0.55;
  },
  corredor_ar({ K, t, r }) {
    K.noise(t, 1.6, { kind: 'pink', type: 'lowpass', f0: 320, f1: 520, g: 0.12, att: 0.4, sus: 0.9, off: r() });
    K.tone(t + 0.2, 1.3, { f0: 120, g: 0.03, att: 0.5, sus: 0.6, lp: 700 });
    K.tone(t + 0.2, 1.3, { f0: 240, g: 0.015, att: 0.5, sus: 0.6 });
    return 1.8;
  },
};

export const CORREDOR_LOOPS = {
  corredor_tubo(L) {
    const { ctx, r } = L, hum = gain(ctx, 1);
    hum.connect(L.out);
    for (const [f, g] of [[120, 0.7], [240, 0.32], [360, 0.15], [480, 0.08]]) L.osc('sine', f * vary(r, 0.001)).connect(gain(ctx, g * 0.1)).connect(hum);
    L.lfo('sine', 0.11, 0.06, hum.gain);
    const fan = L.src('brown', r()), lp = filt(ctx, 'lowpass', 140, 0.9), fg = gain(ctx, 0.05);
    fan.connect(lp).connect(fg).connect(L.out);
    L.lfo('sine', 0.37, 0.015, fg.gain);
    const buzz = L.src('white', r()), bp = filt(ctx, 'bandpass', 3100, 1.6), bg = gain(ctx, 0.005);
    buzz.connect(bp).connect(bg).connect(L.out);
    let cursor = L.t0 + 3 + r() * 3;
    L.every((to, ok) => {
      while (cursor < to) {
        const t = cursor;
        if (ok(t)) { L.K.tick(t, { f0: 2900, g: 0.12 }); if (r() < 0.4) { hum.gain.setValueAtTime(1, t); hum.gain.linearRampToValueAtTime(0.4, t + 0.03); hum.gain.linearRampToValueAtTime(1, t + 0.12); } }
        cursor += 5 + r() * 9;
      }
    });
  },
};
export const CORREDOR_TRIM = { corredor_tubo: -12, corredor_sirene: -3, corredor_ar: -4 };      // dB, as TRIM_DB in ../index.js
export const CORREDOR_WET = { corredor_sirene: 0.9, corredor_clac: 0.6, corredor_macaneta: 0.5, corredor_ar: 0.7 };   // 0..1 send to the room's reverb
