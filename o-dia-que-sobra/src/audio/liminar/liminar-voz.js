// Sounds of the liminal expansion: the Voice (part 3). All synthesized on the engine's kit, like ../oneshots.js; nothing recorded.
//   interfone_toca     the intercom on the pump island buzzing: a short two-tone chime, twice (one-shot), and the loop that repeats it until answered
//   interfone_atende   the intercom's button pressed: a plastic click and the speaker popping open
//   linha_chiado       the line while a call is open (loop): band-limited hiss, the mains hum, now and then a crackle
//   linha_corte        the dry cut at the end of a call: a click, a short drop of the hum, then nothing
// The voice itself is the dialogue box's babble (audio/babble.js); only the line around it is here.

function chime({ K, t, o = {} }) {
  const rings = o.rings ?? 2, period = 0.62;
  for (let k = 0; k < rings; k++) {
    const t0 = t + k * period;
    // a cheap buzzer behind a grille: a square tone, a second a fourth below, gated fast, through a small cone
    K.tone(t0, 0.22, { type: 'square', f0: 988, g: 0.07, att: 0.004, sus: 0.12, lp: 2600, am: { rate: 32, depth: 0.55, type: 'square' } });
    K.tone(t0 + 0.24, 0.26, { type: 'square', f0: 740, g: 0.07, att: 0.004, sus: 0.14, lp: 2400, am: { rate: 32, depth: 0.55, type: 'square' } });
    K.noise(t0, 0.5, { type: 'bandpass', f0: 1200, q: 2, g: 0.02, att: 0.01, sus: 0.3 });     // the speaker's rattle
  }
  return rings * period + 0.25;
}

export const VOZ_ONESHOTS = {
  interfone_toca: chime,
  interfone_atende({ K, t, r }) {
    K.tick(t, { f0: 2200, g: 0.35 });
    K.tone(t, 0.04, { type: 'triangle', f0: 520, f1: 300, g: 0.25, att: 0.001 });
    K.noise(t + 0.05, 0.12, { type: 'bandpass', f0: 1600, q: 1.2, g: 0.08, att: 0.004, off: r() });   // the speaker opening
    K.tone(t + 0.06, 0.2, { f0: 120, g: 0.03, att: 0.02, sus: 0.08 });
    return 0.35;
  },
  linha_corte({ K, t, r }) {
    K.tick(t, { f0: 1700, g: 0.4, off: r() });
    K.tone(t, 0.08, { f0: 140, f1: 60, g: 0.25, att: 0.001 });
    K.noise(t, 0.05, { type: 'bandpass', f0: 2600, q: 1, g: 0.08, att: 0.001, off: r() });
    return 0.2;
  },
  /** For the catalog and the offline render: a few seconds of the open line. o.dur (default 3). */
  linha_chiado_curto({ K, t, r, o }) {
    const d = o.dur ?? 3;
    K.noise(t, d, { type: 'bandpass', f0: 2200, q: 0.8, g: 0.03, att: 0.1, sus: d * 0.4, off: r() });
    K.tone(t, d, { f0: 60, g: 0.02, att: 0.1, sus: d * 0.4, lp: 400 });
    for (let tt = t + 0.3; tt < t + d - 0.2; tt += 0.4 + r() * 0.9) K.tick(tt, { f0: 3000 + r() * 1500, g: 0.05 + r() * 0.06, off: r() });
    return d;
  },
};

export const VOZ_LOOPS = {
  /** The intercom ringing until someone answers: the chime, a pause. */
  interfone_toca(L) {
    const { r } = L; let cursor = L.t0;
    L.every((to, ok) => {
      while (cursor < to) { if (ok(cursor)) chime({ K: L.K, t: cursor, r, o: { rings: 2 } }); cursor += 3.6; }
    });
  },
  /** The open line: hiss narrowed to a telephone band, the hum of the mains, crackles now and then. */
  linha_chiado(L) {
    const { ctx, r } = L;
    const n = L.src('white', r()), bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2100; bp.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.value = 0.028; n.connect(bp).connect(g).connect(L.out);
    const hum = L.osc('sine', 60), hg = ctx.createGain(); hg.gain.value = 0.014; hum.connect(hg).connect(L.out);
    const h2 = L.osc('sine', 120), hg2 = ctx.createGain(); hg2.gain.value = 0.008; h2.connect(hg2).connect(L.out);
    L.lfo('sine', 0.35 + r() * 0.3, 0.008, g.gain);
    let cursor = L.t0 + 0.4;
    L.every((to, ok) => {
      while (cursor < to) { if (ok(cursor)) L.K.tick(cursor, { f0: 2800 + r() * 2000, g: 0.03 + r() * 0.05, off: r() }); cursor += 0.35 + r() * 1.4; }
    });
  },
};

export const VOZ_TRIM = { interfone_toca: -4, interfone_atende: -2, linha_corte: -2, linha_chiado: -6, linha_chiado_curto: -6 };
export const VOZ_WET = { interfone_toca: 0.5, interfone_atende: 0.2, linha_corte: 0.15, linha_chiado: 0.1, linha_chiado_curto: 0.1 };
export const VOZ_NAMES = [...Object.keys(VOZ_ONESHOTS), ...Object.keys(VOZ_LOOPS)];
