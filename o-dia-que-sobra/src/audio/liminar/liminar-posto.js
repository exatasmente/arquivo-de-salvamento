// Sounds of the liminal expansion: the promotion's station (space A, part 4a). Same contract as ../oneshots.js and ../loops.js
// (one-shots are fn({ K, t, r, o }) -> seconds; loops are fn(L)); the aggregator (./index.js) merges them into the engine's tables.
// The promotion has ONE sound of its own: a radio jingle of 1998, cheerful and thin, as if from a small set behind a counter. The rest
// are the hands of the visit (the drawer that only takes a coin, the cut of the door). Everything is a function of the seed and of time.

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12);       // a MIDI note number -> Hz

/** The jingle: two bars, a bouncy major tune over a plucked bass, cut to the band of a small radio. o.gain scales it. */
function jingle({ K, t, r, o = {} }) {
  const g = o.gain ?? 1, beat = 0.19 + r() * 0.01, drift = 1 + (r() - 0.5) * 0.008;      // (a radio never quite on pitch)
  // melody: [note, beats]
  const tune = [[72, 1], [76, 1], [79, 1], [84, 2], [81, 1], [79, 1], [76, 2], [77, 1], [76, 1], [74, 1], [72, 3]];
  let tt = t;
  for (const [n, b] of tune) {
    const f = NOTE(n) * drift, d = b * beat;
    K.tone(tt, d * 0.92, { type: 'square', f0: f, g: 0.045 * g, att: 0.006, sus: d * 0.5, lp: 2400, hp: 350, vib: { rate: 6, depth: f * 0.004 } });
    K.tone(tt, d * 0.8, { f0: f * 2, g: 0.018 * g, att: 0.004, sus: d * 0.3, lp: 2800 });
    tt += d;
  }
  // bass and a brushed beat under it
  const bass = [48, 55, 53, 55, 48, 55, 43, 48];
  for (let i = 0; i < bass.length; i++) {
    const tb = t + i * beat * 2;
    K.tone(tb, beat * 1.6, { type: 'triangle', f0: NOTE(bass[i]) * drift, g: 0.07 * g, att: 0.004, sus: beat * 0.4, lp: 900, hp: 110 });
    K.noise(tb + beat, 0.06, { type: 'bandpass', f0: 3000, q: 1.2, g: 0.02 * g, att: 0.002, off: r() });
  }
  // the radio: a hiss all the way and a crackle now and then
  const total = tt - t + 0.3;
  K.noise(t, total, { type: 'bandpass', f0: 1800, q: 0.6, g: 0.012 * g, att: 0.05, sus: total * 0.8, off: r() });
  for (let k = 0; k < 3; k++) K.tick(t + r() * total, { f0: 3200, g: 0.03 * g });
  return total;
}

export const POSTO_ONESHOTS = {
  promocao_jingle: jingle,
  // The register of 1998 taking a coin: the coin dropped in the slot, a bell, the drawer running out on its rails.
  promocao_gaveta({ K, t, r }) {
    K.metal(t, 4200, [[1, 0.06, 0.18], [2.7, 0.03, 0.1], [5.1, 0.015, 0.06]]);                     // the coin on metal
    K.metal(t + 0.09, 3100, [[1, 0.04, 0.12], [2.3, 0.02, 0.08]]);
    K.metal(t + 0.25, 1760, [[1, 0.14, 1.4], [2.76, 0.05, 0.7], [5.4, 0.02, 0.3]]);                 // the bell
    K.noise(t + 0.3, 0.35, { type: 'bandpass', f0: 900, f1: 600, q: 1.1, g: 0.08, att: 0.02, am: { rate: 30, depth: 0.5 }, off: r() });  // the rails
    K.tone(t + 0.64, 0.08, { f0: 140, f1: 90, g: 0.16, att: 0.003 });                              // the stop
    K.tick(t + 0.64, { f0: 1400, g: 0.12 });
    return 1.7;
  },
  // The cut of the door: the air of the room changes, a short pull down like a tape that slows. Quiet.
  promocao_corte({ K, t, r }) {
    K.tone(t, 0.45, { f0: 220, f1: 70, g: 0.05, att: 0.01, sus: 0.1, lp: 900 });
    K.noise(t, 0.45, { kind: 'pink', type: 'lowpass', f0: 1600, f1: 300, g: 0.05, att: 0.02, sus: 0.1, off: r() });
    return 0.5;
  },
};

export const POSTO_LOOPS = {
  // The jingle from far, over and over, with a little silence between, and the hiss of the set held under it. o.state.gap (seconds).
  promocao_radio(L) {
    const { r, ctx } = L; let cursor = L.t0 + 0.2;
    const hiss = L.src('pink', r()), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 0.5;
    const hg = ctx.createGain(); hg.gain.value = 0.01; hiss.connect(bp).connect(hg).connect(L.out);
    L.every((to, ok) => {
      while (cursor < to) {
        let d = 4;
        if (ok(cursor)) d = jingle({ K: L.K, t: cursor, r, o: {} }); else { r(); d = 4; }
        cursor += d + (L.st.gap ?? 2.6);
      }
    });
  },
};
export const POSTO_TRIM = { promocao_jingle: -4, promocao_radio: -6, promocao_gaveta: 0, promocao_corte: -4 };      // dB, as TRIM_DB in ../index.js
export const POSTO_WET = { promocao_radio: 0.6, promocao_jingle: 0.5, promocao_gaveta: 0.4 };                      // 0..1 send to the room's reverb, as WET in ../index.js
