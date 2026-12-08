// The game's sound, on the engine's kit and master chain (vendor/engine/sound.js): every sound is made from
// oscillators and noise, nothing recorded, and goes through the era chain (a PS1's band and grain).
//
//   const audio = createAudio(ctx);                         // ctx: an AudioContext (or an OfflineAudioContext)
//   audio.play('passo', { pos: [x, y, z], gain: 0.8 });     // -> its length in seconds
//   audio.start('ambiente', { gain: 0.5 }) -> { gain(v), stop() }   // a loop the game keeps
//
// The video's renderer plays these offline: play(name, { at, dur }), and NAMES lists them. Add a sound: a function in ONE (a one-shot) or LOOPS (it keeps going), then its name.
import { makeKit, makeNoise, createChain, rng, hash, isOffline } from '../../vendor/engine/sound.js';
import { FIGHT_ONE } from './fight.js';

/** One-shots: ({ K, t, r, o }) -> length in seconds. K is the kit (tone, noise, tick, metal), r a seeded random. */
const ONE = {
  passo: ({ K, t, r }) => { K.noise(t, 0.09, { kind: 'brown', type: 'lowpass', f0: 500 + r() * 200, g: 0.5, att: 0.002 }); K.tick(t, { g: 0.08 }); return 0.12; },
  porta: ({ K, t, r }) => { K.noise(t, 0.5, { kind: 'pink', type: 'bandpass', f0: 380 + r() * 60, q: 3, g: 0.25 }); K.tone(t + 0.4, 0.12, { type: 'square', f0: 90, f1: 60, g: 0.25, lp: 600 }); return 0.6; },
  bip: ({ K, t }) => { K.tone(t, 0.08, { type: 'square', f0: 880, g: 0.12, lp: 3000 }); return 0.1; },
  // The camera's shutter: two soft clicks and a little hollow body.
  obturador: ({ K, t }) => { K.tick(t, { g: 0.35, f0: 2000 }); K.tone(t, 0.06, { type: 'square', f0: 220, f1: 120, g: 0.12, lp: 900 }); K.tick(t + 0.09, { g: 0.25, f0: 1500 }); K.tone(t + 0.09, 0.08, { type: 'square', f0: 160, f1: 90, g: 0.1, lp: 700 }); return 0.25; },
  // The tin of rolls: a metal lid and a roll dropping in.
  lata: ({ K, t }) => { K.metal(t, 340, [[1, 0.3, 0.5], [2.4, 0.18, 0.35], [3.9, 0.1, 0.25]]); K.noise(t + 0.02, 0.15, { kind: 'brown', type: 'lowpass', f0: 600, g: 0.3 }); K.metal(t + 0.25, 260, [[1, 0.2, 0.35], [2.7, 0.1, 0.2]]); return 0.9; },
  // Water moving in the tray, a short slosh (played again while the paper is held).
  agua: ({ K, t, r }) => { K.noise(t, 0.9, { kind: 'pink', type: 'bandpass', f0: 500 + r() * 200, f1: 1100 + r() * 400, q: 0.8, g: 0.16, att: 0.25 }); return 0.95; },
  // A print comes out of the bath and goes on the line.
  foto: ({ K, t }) => { K.noise(t, 0.3, { kind: 'white', type: 'bandpass', f0: 2600, q: 0.7, g: 0.1, att: 0.05 }); K.tone(t + 0.1, 0.2, { type: 'sine', f0: 300, f1: 360, g: 0.05 }); return 0.4; },
  // A light comes back: a soft tone that opens and fades.
  luz: ({ K, t }) => { for (const [i, f] of [392, 523, 784].entries()) K.tone(t + i * 0.18, 1.8, { type: 'sine', f0: f, g: 0.09, att: 0.25 }); return 2.4; },
  // A block put down, and taken away: a soft wooden knock, low and higher.
  bloco: ({ K, t }) => { K.tone(t, 0.12, { type: 'triangle', f0: 180, f1: 120, g: 0.2, lp: 900 }); K.tick(t, { g: 0.1, f0: 1500 }); return 0.2; },
  tirar: ({ K, t }) => { K.tone(t, 0.1, { type: 'triangle', f0: 130, f1: 220, g: 0.12, lp: 900 }); return 0.15; },
  // Gathering: a thud and a rustle.
  colher: ({ K, t }) => { K.tone(t, 0.1, { type: 'triangle', f0: 150, f1: 90, g: 0.22, lp: 700 }); K.noise(t, 0.18, { kind: 'pink', type: 'bandpass', f0: 1800, q: 0.8, g: 0.1, att: 0.01 }); return 0.25; },
  pescar: ({ K, t }) => { K.noise(t, 0.35, { kind: 'pink', type: 'bandpass', f0: 900, f1: 400, q: 0.8, g: 0.18, att: 0.02 }); K.tone(t + 0.1, 0.15, { type: 'sine', f0: 500, f1: 260, g: 0.08 }); return 0.5; },
  // Distant thunder: a low roll that comes up slowly and dies away, never a crack.
  trovao: ({ K, t, r }) => {
    K.noise(t, 3.6, { kind: 'brown', type: 'lowpass', f0: 140 + r() * 40, f1: 55, g: 0.42, att: 0.5 });
    K.noise(t + 0.7 + r() * 0.5, 2.4, { kind: 'brown', type: 'lowpass', f0: 110, f1: 50, g: 0.3, att: 0.4 });
    K.tone(t, 2.8, { type: 'sine', f0: 48, f1: 34, g: 0.12, att: 0.5 });
    return 3.8;
  },
  // The wheel's creak while it is turned.
  ranger: ({ K, t, r }) => { K.tone(t, 0.35, { type: 'sawtooth', f0: 170 + r() * 30, f1: 140, g: 0.04, lp: 500, att: 0.05 }); return 0.4; },
  chegou: ({ K, t }) => { K.tone(t, 0.5, { type: 'sine', f0: 330, g: 0.08, att: 0.1 }); K.tone(t + 0.2, 0.7, { type: 'sine', f0: 440, g: 0.07, att: 0.1 }); return 1; },
  // Into the water: a heavy plop and a spray of drops; a stroke while swimming; and the drip of climbing out.
  mergulho: ({ K, t, r }) => { K.noise(t, 0.7, { kind: 'brown', type: 'lowpass', f0: 700, f1: 200, g: 0.5, att: 0.01 }); K.noise(t + 0.03, 0.5, { kind: 'pink', type: 'bandpass', f0: 1400 + r() * 300, f1: 600, q: 0.7, g: 0.22, att: 0.02 }); K.tone(t, 0.18, { type: 'sine', f0: 240, f1: 90, g: 0.14 }); return 0.8; },
  braco: ({ K, t, r }) => { K.noise(t, 0.55, { kind: 'pink', type: 'bandpass', f0: 450 + r() * 150, f1: 1000, q: 0.9, g: 0.13, att: 0.18 }); return 0.6; },
  sair: ({ K, t, r }) => { K.noise(t, 0.8, { kind: 'pink', type: 'bandpass', f0: 1000, f1: 500, q: 0.8, g: 0.2, att: 0.05 }); for (let i = 0; i < 4; i++) K.tone(t + 0.25 + i * 0.12 + r() * 0.05, 0.06, { type: 'sine', f0: 900 + r() * 500, f1: 500, g: 0.04 }); return 1; },
  // The pack: the balloon's valve (a hiss and the gas filling cloth), the wing snapping open, the landing and the tumble.
  inflar: ({ K, t, r }) => { K.noise(t, 1.5, { kind: 'white', type: 'bandpass', f0: 1800, f1: 700, q: 0.6, g: 0.2, att: 0.1 }); K.noise(t, 1.5, { kind: 'pink', type: 'lowpass', f0: 300, f1: 600, g: 0.22, att: 0.3 }); K.tone(t + 1.3, 0.2, { type: 'triangle', f0: 120 + r() * 10, f1: 80, g: 0.16, lp: 500 }); return 1.7; },
  abrir: ({ K, t, r }) => { K.noise(t, 0.14, { kind: 'white', type: 'bandpass', f0: 1400, q: 0.5, g: 0.3, att: 0.003 }); K.tone(t + 0.02, 0.2, { type: 'triangle', f0: 200, f1: 90, g: 0.2, lp: 700 }); for (let i = 0; i < 4; i++) K.noise(t + 0.15 + i * 0.09 + r() * 0.03, 0.08, { kind: 'pink', type: 'bandpass', f0: 700 + r() * 500, q: 0.8, g: 0.12, att: 0.005 }); return 0.7; },
  pouso: ({ K, t, r }) => { K.noise(t, 0.2, { kind: 'brown', type: 'lowpass', f0: 500, g: 0.4, att: 0.004 }); K.tick(t, { g: 0.1 }); K.noise(t + 0.12, 0.6, { kind: 'pink', type: 'bandpass', f0: 600 + r() * 100, f1: 300, q: 0.8, g: 0.14, att: 0.08 }); return 0.8; },
  tombo: ({ K, t, r }) => { for (let i = 0; i < 3; i++) { K.noise(t + i * 0.22, 0.18, { kind: 'brown', type: 'lowpass', f0: 420 - i * 80, g: 0.5 - i * 0.12, att: 0.004 }); K.tone(t + i * 0.22, 0.14, { type: 'triangle', f0: 120 - i * 20, f1: 70, g: 0.16, lp: 500 }); } K.noise(t + 0.2, 0.9, { kind: 'pink', type: 'bandpass', f0: 800 + r() * 200, f1: 300, q: 0.6, g: 0.12, att: 0.1 }); return 1.2; },
  // The wing's stall: a soft double beep that does not nag.
  alerta: ({ K, t }) => { K.tone(t, 0.09, { type: 'sine', f0: 660, g: 0.1, att: 0.01 }); K.tone(t + 0.14, 0.09, { type: 'sine', f0: 560, g: 0.1, att: 0.01 }); return 0.3; },
  acenar: ({ K, t }) => { K.tone(t, 0.25, { type: 'sine', f0: 600, f1: 760, g: 0.06, att: 0.05 }); return 0.3; },
};
Object.assign(ONE, FIGHT_ONE);
/** Loops: ({ K, t, r, o, dur }) -> nothing; o.dur is the length asked for (offline, for the video). */
const LOOPS = {
  // The sea as a low bed: brown noise, with a slow swell laid on top every few seconds.
  ambiente: ({ K, t, dur }) => {
    K.noise(t, dur, { kind: 'brown', type: 'lowpass', f0: 180, g: 0.16, att: 0.6, sus: 1 }); K.tone(t, dur, { type: 'sine', f0: 55, g: 0.035, att: 0.6, sus: 1 });
    for (let x = 1; x < dur - 3; x += 6.5) K.noise(t + x, 4.5, { kind: 'pink', type: 'lowpass', f0: 320, f1: 900, g: 0.07, att: 2 });
  },
};

// The weather's voices: loops the game keeps and brings up and down (gain) by what the sky does where one is.
LOOPS.chuva = ({ K, t, dur }) => {
  K.noise(t, dur, { kind: 'white', type: 'highpass', f0: 2400, g: 0.1, att: 0.5, sus: 1 });
  K.noise(t, dur, { kind: 'pink', type: 'bandpass', f0: 1500, q: 0.5, g: 0.12, att: 0.5, sus: 1 });
};
LOOPS.vento = ({ K, t, dur }) => {
  K.noise(t, dur, { kind: 'pink', type: 'bandpass', f0: 360, q: 0.6, g: 0.22, att: 0.6, sus: 1 });
  for (let x = 0.5; x < dur - 3; x += 5.5) K.noise(t + x, 4.5, { kind: 'pink', type: 'bandpass', f0: 300, f1: 700, q: 0.7, g: 0.08, att: 2 });
};
LOOPS.rajada = ({ K, t, dur }) => { K.noise(t, dur, { kind: 'white', type: 'bandpass', f0: 1100, q: 0.9, g: 0.1, att: 0.6, sus: 1 }); };
LOOPS.ondas = ({ K, t, dur }) => {
  K.noise(t, dur, { kind: 'brown', type: 'lowpass', f0: 260, g: 0.3, att: 0.6, sus: 1 });
  for (let x = 0.5; x < dur - 3; x += 4.2) K.noise(t + x, 3.4, { kind: 'pink', type: 'lowpass', f0: 500, f1: 1400, g: 0.1, att: 1.4 });
};

// The sea and the sail under way: the bow's spray, the shore's surf, the cloth shaking when the sail luffs.
// The engine: a low beat of pistons over a brown rumble (the game brings it up with the throttle).
LOOPS.motor = ({ K, t, dur }) => {
  K.noise(t, dur, { kind: 'brown', type: 'lowpass', f0: 240, g: 0.22, att: 0.3, sus: 1 });
  K.tone(t, dur, { type: 'sawtooth', f0: 46, g: 0.07, lp: 160, att: 0.3, sus: 1 });
  for (let x = 0; x < dur - 0.3; x += 0.2) K.tick(t + x, { g: 0.05, f0: 180 });
};
LOOPS.respingo = ({ K, t, dur }) => { K.noise(t, dur, { kind: 'white', type: 'bandpass', f0: 2600, q: 0.6, g: 0.14, att: 0.4, sus: 1 }); };
LOOPS.rebentacao = ({ K, t, dur }) => {
  K.noise(t, dur, { kind: 'pink', type: 'lowpass', f0: 800, g: 0.2, att: 0.6, sus: 1 });
  for (let x = 0.4; x < dur - 3; x += 5) K.noise(t + x, 4, { kind: 'white', type: 'bandpass', f0: 1800, f1: 900, q: 0.5, g: 0.09, att: 1.6 });
};
LOOPS.raspar = ({ K, t, r, dur }) => { K.noise(t, dur, { kind: 'brown', type: 'bandpass', f0: 180, q: 0.9, g: 0.22, att: 0.3, sus: 1 }); for (let x = 0; x < dur - 0.3; x += 0.35 + 0.3 * r()) K.noise(t + x, 0.25, { kind: 'pink', type: 'lowpass', f0: 500, g: 0.12, att: 0.05 }); };
LOOPS.panejar = ({ K, t, r, dur }) => { for (let x = 0; x < dur - 0.2; x += 0.1 + 0.07 * r()) K.noise(t + x, 0.06, { kind: 'white', type: 'bandpass', f0: 800 + 500 * r(), q: 0.8, g: 0.14, att: 0.004 }); };

// The pack in the air: the balloon's gas and cloth, the wing's cloth (louder with speed), the motor in two layers (the
// game crossfades them with the throttle so it seems to rise), the wind's rush.
LOOPS.balao = ({ K, t, r, dur }) => {
  K.noise(t, dur, { kind: 'pink', type: 'bandpass', f0: 520, q: 0.7, g: 0.1, att: 0.4, sus: 1 });
  for (let x = 0.3; x < dur - 1; x += 2.2 + r()) K.tone(t + x, 0.5, { type: 'sawtooth', f0: 95 + r() * 25, f1: 80, g: 0.025, lp: 420, att: 0.1 });
};
LOOPS.panos = ({ K, t, r, dur }) => {
  K.noise(t, dur, { kind: 'pink', type: 'bandpass', f0: 1500, q: 0.5, g: 0.08, att: 0.3, sus: 1 });
  for (let x = 0; x < dur - 0.2; x += 0.07 + 0.06 * r()) K.noise(t + x, 0.05, { kind: 'white', type: 'bandpass', f0: 900 + 900 * r(), q: 0.9, g: 0.07, att: 0.004 });
};
LOOPS.motorasa = ({ K, t, dur }) => {
  K.noise(t, dur, { kind: 'brown', type: 'lowpass', f0: 300, g: 0.14, att: 0.3, sus: 1 });
  K.tone(t, dur, { type: 'sawtooth', f0: 58, g: 0.06, lp: 260, att: 0.3, sus: 1 });
  for (let x = 0; x < dur - 0.2; x += 0.14) K.tick(t + x, { g: 0.04, f0: 220 });
};
LOOPS.motorasa2 = ({ K, t, dur }) => {
  K.tone(t, dur, { type: 'sawtooth', f0: 118, g: 0.05, lp: 700, att: 0.3, sus: 1 });
  K.tone(t, dur, { type: 'square', f0: 237, g: 0.015, lp: 1200, att: 0.3, sus: 1 });
  K.noise(t, dur, { kind: 'pink', type: 'bandpass', f0: 900, q: 0.8, g: 0.06, att: 0.3, sus: 1 });
};
LOOPS.corrida = ({ K, t, dur }) => { K.noise(t, dur, { kind: 'white', type: 'bandpass', f0: 1000, q: 0.35, g: 0.12, att: 0.4, sus: 1 }); K.noise(t, dur, { kind: 'pink', type: 'lowpass', f0: 500, g: 0.12, att: 0.4, sus: 1 }); };

export const NAMES = [...Object.keys(ONE), ...Object.keys(LOOPS)];
/** The names the scene editor offers for a sound source. */
export const SOUND_NAMES = NAMES;

export function createAudioContext() {
  const AC = window.AudioContext || window.webkitAudioContext;
  try { return new AC({ sampleRate: 22050, latencyHint: 'interactive' }); } catch { return new AC(); }
}

export function createAudio(ctx, opts = {}) {
  const offline = isOffline(ctx);
  const chain = createChain(ctx, { era: opts.era !== false, volume: opts.volume ?? 0.9, destination: opts.destination, rooms: { cenario: 0.18 } });
  const seed = (opts.seed ?? 1) >>> 0, counts = {}, noises = {};
  const A = { ctx, noise(kind) { return noises[kind] ??= makeNoise(ctx, kind, 4, hash('noise-' + kind, 5)); } };
  for (const k of ['white', 'pink', 'brown']) A.noise(k);
  /** A voice: gain -> (panner at o.pos) -> the chain, and a send to its reverb. */
  function voice(o) {
    const g = ctx.createGain(); g.gain.value = o.gain ?? 1;
    let tail = g;
    if (o.pos) {
      const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 2;
      if (p.positionX) { p.positionX.value = o.pos[0]; p.positionY.value = o.pos[1]; p.positionZ.value = o.pos[2]; } else p.setPosition(...o.pos);
      g.connect(p); tail = p;
    }
    tail.connect(chain.bus);
    const wet = ctx.createGain(); wet.gain.value = 0.3; tail.connect(wet).connect(chain.rev);
    return { g, dest: { node: g, spatial: Boolean(o.pos) }, free: () => { try { g.disconnect(); wet.disconnect(); } catch { /* gone */ } } };
  }
  const randOf = (name, o) => { const n = counts[name] = (counts[name] || 0) + 1; return rng(hash(name, o.seed !== undefined ? o.seed >>> 0 : seed * 977 + n)); };
  function play(name, o = {}) {
    const t = o.at ?? ctx.currentTime + (o.delay || 0) + 0.01;
    if (LOOPS[name]) {
      const dur = o.dur ?? 4, v = voice(o);
      LOOPS[name]({ K: makeKit(A, v.dest), t, r: randOf(name, o), o, dur });
      if (!offline) setTimeout(v.free, (dur + 1) * 1000);
      return dur;
    }
    const fx = ONE[name];
    if (!fx) { console.warn('audio: unknown sound', name); return 0; }
    const v = voice(o);
    const dur = fx({ K: makeKit(A, v.dest), t, r: randOf(name, o), o });
    if (!offline) setTimeout(v.free, (dur + 0.6) * 1000);
    return dur;
  }
  /** A loop the game keeps (the engine's sound sources too): gain(v) fades it, stop() ends it. */
  function start(name, o = {}) {
    if (!LOOPS[name]) { play(name, o); return { gain() {}, stop() {} }; }
    const v = voice(o), t = ctx.currentTime + 0.01;
    // A live loop is laid down in long stretches, the next one before this one ends.
    let until = t, timer = null, stopped = false;
    const more = () => { if (stopped) return; LOOPS[name]({ K: makeKit(A, v.dest), t: until, r: randOf(name, o), o, dur: 8.2 }); until += 8; };
    more();
    timer = setInterval(() => { if (until - ctx.currentTime < 3) more(); }, 1000);
    return {
      gain(x) { v.g.gain.setTargetAtTime(x, ctx.currentTime, 0.1); },
      stop() { stopped = true; clearInterval(timer); v.g.gain.setTargetAtTime(0, ctx.currentTime, 0.15); setTimeout(v.free, 800); },
    };
  }
  return {
    play, start, names: NAMES,
    setVolume: chain.setVolume, setEra: chain.setEra,
    resume() { return ctx.state === 'suspended' && ctx.resume ? ctx.resume() : Promise.resolve(); },
  };
}
