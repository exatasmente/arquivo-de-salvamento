// The sounds of fighting, hurting and mending: one-shots on the kit (tone, noise, tick, metal), merged into the
// audio's table by index.js. Soft on purpose: a calm game, a blow is a thud and a flinch, never a shriek.

/** ({ K, t, r }) -> length in seconds. */
export const FIGHT_ONE = {
  golpe: ({ K, t, r }) => { K.noise(t, 0.22, { kind: 'pink', type: 'bandpass', f0: 500, f1: 1800 + r() * 300, q: 0.9, g: 0.2, att: 0.02 }); return 0.28; },
  acerto: ({ K, t }) => { K.tone(t, 0.14, { type: 'triangle', f0: 170, f1: 80, g: 0.3, lp: 700 }); K.tick(t, { g: 0.2, f0: 1400 }); K.noise(t, 0.12, { kind: 'brown', type: 'lowpass', f0: 600, g: 0.3, att: 0.003 }); return 0.25; },
  ferida: ({ K, t }) => { K.tone(t, 0.3, { type: 'sine', f0: 190, f1: 95, g: 0.28 }); K.noise(t, 0.2, { kind: 'brown', type: 'lowpass', f0: 420, g: 0.35, att: 0.004 }); return 0.4; },
  cai: ({ K, t }) => { K.tone(t, 1.1, { type: 'sine', f0: 220, f1: 70, g: 0.2, att: 0.05 }); K.noise(t + 0.1, 0.5, { kind: 'brown', type: 'lowpass', f0: 300, g: 0.3, att: 0.01 }); return 1.2; },
  levanta: ({ K, t }) => { for (const [i, f] of [262, 330, 392].entries()) K.tone(t + i * 0.16, 0.5, { type: 'sine', f0: f, g: 0.09, att: 0.05 }); return 1; },
  canhao: ({ K, t }) => { K.noise(t, 0.6, { kind: 'brown', type: 'lowpass', f0: 500, f1: 120, g: 0.7, att: 0.004 }); K.tone(t, 0.4, { type: 'sine', f0: 110, f1: 40, g: 0.4 }); K.noise(t + 0.05, 0.3, { kind: 'white', type: 'bandpass', f0: 1400, q: 0.5, g: 0.12, att: 0.003 }); return 0.9; },
  arpao: ({ K, t }) => { K.tone(t, 0.18, { type: 'sawtooth', f0: 330, f1: 120, g: 0.12, lp: 900 }); K.noise(t, 0.3, { kind: 'pink', type: 'bandpass', f0: 1200, f1: 500, q: 0.8, g: 0.18, att: 0.01 }); return 0.4; },
  buzio: ({ K, t }) => { K.tone(t, 1.6, { type: 'triangle', f0: 196, f1: 205, g: 0.2, lp: 900, att: 0.12 }); K.tone(t + 0.02, 1.6, { type: 'sine', f0: 392, f1: 400, g: 0.05, att: 0.15 }); return 1.8; },
  lanterna: ({ K, t }) => { K.metal(t, 880, [[1, 0.2, 0.6], [2.7, 0.08, 0.4]]); return 0.9; },
  rosnado: ({ K, t, r }) => { K.tone(t, 0.7, { type: 'sawtooth', f0: 95 + r() * 20, f1: 70, g: 0.1, lp: 380, att: 0.15 }); K.noise(t, 0.6, { kind: 'brown', type: 'lowpass', f0: 260, g: 0.12, att: 0.2 }); return 0.8; },
  tabua: ({ K, t, r }) => { for (let i = 0; i < 3; i++) { K.tick(t + i * 0.18, { g: 0.3, f0: 900 + r() * 200 }); K.tone(t + i * 0.18, 0.08, { type: 'triangle', f0: 200, f1: 120, g: 0.18, lp: 700 }); } return 0.7; },
  sinalizar: ({ K, t }) => { K.noise(t, 1.2, { kind: 'white', type: 'bandpass', f0: 700, f1: 2600, q: 0.7, g: 0.2, att: 0.05 }); K.tone(t + 1, 0.5, { type: 'sine', f0: 880, g: 0.07, att: 0.05 }); return 1.5; },
  comer: ({ K, t }) => { for (let i = 0; i < 3; i++) K.noise(t + i * 0.14, 0.08, { kind: 'pink', type: 'bandpass', f0: 1100 + i * 150, q: 1, g: 0.14, att: 0.004 }); return 0.5; },
  vela: ({ K, t }) => { K.tone(t, 0.5, { type: 'sine', f0: 523, g: 0.07, att: 0.04 }); K.tone(t + 0.22, 0.6, { type: 'sine', f0: 392, g: 0.07, att: 0.04 }); K.tone(t + 0.5, 0.9, { type: 'sine', f0: 330, g: 0.06, att: 0.05 }); return 1.4; },
  reboque: ({ K, t }) => { K.tone(t, 0.9, { type: 'triangle', f0: 147, f1: 150, g: 0.2, lp: 700, att: 0.1 }); K.tone(t + 0.1, 0.9, { type: 'triangle', f0: 220, f1: 225, g: 0.1, lp: 800, att: 0.1 }); return 1.1; },
};
