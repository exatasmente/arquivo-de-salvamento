// How a foe behaves, small and readable. Pure (no three, no DOM): the page that keeps a foe steps it every frame and
// sends where it is; the rules (src/world/foes.js) hold only what it is and where it keeps to. A fight is meant to be
// seen coming: a foe NOTICES with a tell and a pause (time to turn away), CHASES inside its range and gives up
// beyond it, WINDS UP before a blow (time to step or sail out of its reach), then rests; it FLEES when frightened, or
// when it is badly hurt — but a wounded one holds its ground for a moment first (HESITATE), so the fight can be
// finished. Ships close, turn broadside, take a long aim and fire at intervals, and break off when hurt or when the
// target runs for the home waters or a port.
//
// Wire encoding (the net's `[id, x, z, h, m, u]`): m 0 idle, 1 chase (or notice), 2 attack (or wind-up), 3 flee, 4 down;
// u its speed, and u < 0 while it is only telling (noticing, winding up, aiming) so the other page can draw the tell.
import { wrapDx, wrapX } from '../world/island.js';

export const TELL = { land: 1.5, sea: 2.2, ship: 3.2 };
export const AIM_TIME = 1.8;
/** Seconds a wounded beast holds its ground before it turns and runs. Longer than the space between two blows of a
 * cutlass (0.7 s), so a fight fought to the end can be ended: the moment it is badly hurt is the moment to close in. */
export const HESITATE = 2.5;
/** Metres the body of each kind takes up (for being reached by a blow and aimed at). */
export const SIZE = { raia: 1.2, aguaviva: 2, tubarao: 1.6, serpente: 3, lula: 6, leviata: 12, javali: 0.9, onca: 0.9, urso: 1.2, morcegos: 1.5, guardiao: 1.6, pirata: 0.6, capitao: 0.6, veleiro: 5, bergantim: 7 };
const WIND = { sea: 1.0, beast: 0.8, guard: 0.9, pirate: 0.7 };
/** The spread of a cannon ball's fall (metres, at 100 m of range) and a ball's speed. */
export const SIGMA = 8, BALL_SPEED = 70, HULL_REACH = 6;

const dist = (a, b) => Math.hypot(wrapDx(a.x - b.x), a.z - b.z);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const toward = (from, to) => { const dx = wrapDx(to.x - from.x), dz = to.z - from.z; return Math.atan2(-dx, -dz); };   // yaw 0 looks to -z

/** How much of a foe is still fighting: its hull 0 … 1, whole at 1. */
export const wearOf = (def) => Math.max(0, Math.min(1, def.hp ?? 1));
/** A hurt ship sails slower: whole at full speed, down to half speed as its hull goes. */
export const speedFactorOf = (def) => 0.5 + 0.5 * wearOf(def);
/** A hurt crew reloads slower: the volley interval grows to twice its whole-ship length. */
export const reloadOf = (def) => (def.every ?? 6) * (2 - wearOf(def));
/** Balls in one broadside: half the guns, fewer as guns are shot away — always at least one while it still fights. */
export const shotsPerBroadside = (def) => Math.max(1, Math.round(((def.guns ?? 2) / 2) * (0.4 + 0.6 * wearOf(def))));
/** Balls a pirate ship carries: six per gun, twelve broadsides at full strength. */
export const AMMO_PER_GUN = 6;
export const ammoOf = (def) => (def.guns ?? 2) * AMMO_PER_GUN;

/**
 * How the wind bears on a ship heading `h`: running before it the ship keeps full way, on the beam it keeps seven
 * tenths, and pointed into it four tenths — a sail still draws, but barely. `wind` is the vector the air moves
 * along; calm air is no hindrance.
 */
export function windFactorOf(h, wind) {
  const sp = Math.hypot(wind[0], wind[1]);
  if (sp < 0.5) return 1;
  const along = (-Math.sin(h) * wind[0] - Math.cos(h) * wind[1]) / sp;   // 1 running, -1 in irons
  return 0.4 + 0.6 * (1 + along) / 2;
}

/**
 * Where a ball must be aimed to meet a moving target: the target's place when the ball comes down, the flight time
 * being the range over the ball's speed. A still target is aimed at where it sits.
 */
export function leadPoint(from, to, speed = BALL_SPEED) {
  const flight = Math.max(0.5, dist(from, to) / speed), v = to.v ?? 0, h = to.h ?? 0;
  return { x: to.x - Math.sin(h) * v * flight, z: to.z - Math.cos(h) * v * flight };
}

/** A sim for a foe def as the rules give it ({ id, kind, type, x, z, h, speed, notice, leash, reach, every, … }). */
export function makeSim(def, at = null) {
  return {
    id: def.id, def, kind: def.kind, type: def.type, x: at?.x ?? def.x, z: at?.z ?? def.z, h: at?.h ?? def.h ?? 0, mode: at?.m ?? 0, u: 0,
    home: { x: def.x, z: def.z }, ph: 'idle', phT: 0, cd: 1, stagger: 0, wander: null, wanderT: 0, hits: 0, flee: 0, aim: 0, volley: 0, weakT: 0,
    ammo: ammoOf(def), dry: false,
  };
}
const sizeOf = (s) => SIZE[s.kind] ?? 1;

function moveTo(s, tx, tz, spd, dt, can) {
  const dx = wrapDx(tx - s.x), dz = tz - s.z, d = Math.hypot(dx, dz);
  if (d < 1e-3) { s.u = 0; return 0; }
  const k = Math.min(spd * dt, d) / d, nx = wrapX(s.x + dx * k), nz = s.z + dz * k;
  s.h = Math.atan2(-dx, -dz);
  if (can(nx, nz)) { s.x = nx; s.z = nz; s.u = spd; return d; }
  if (can(nx, s.z)) { s.x = nx; s.u = spd * 0.6; return d; }
  if (can(s.x, nz)) { s.z = nz; s.u = spd * 0.6; return d; }
  s.u = 0; return d;
}
const faceTo = (s, p, dt, rate = 4) => { s.h += angleDiff(toward(s, p), s.h) * Math.min(1, dt * rate); };

/**
 * The nearest thing a creature or a person-sized foe goes for. W.people: [{ id, x, z, swim, down }], W.boat: { x, z, h, v, half, afloat } | null.
 * Sea foes go for the ship and for people in the water; the rest go for people; nobody who is down.
 */
function pickTarget(s, W) {
  let best = null;
  const take = (id, p, r) => { const d = dist(s, p) - r; if (!best || d < best.d) best = { id, x: p.x, z: p.z, d, r, p }; };
  for (const p of W.people) if (!p.down && (s.type !== 'sea' || p.swim)) take(p.id, p, 0.4);
  if (s.type === 'sea' && W.boat?.afloat && s.def.hull > 0) take('hull', W.boat, W.boat.half * 0.6);
  return best;
}

/** Steps a foe that is not a ship. `W`: { people, boat, can(x, z), strike(sim, who, info), tell(sim) }. */
function stepBeast(s, dt, W) {
  const d = s.def, kind = d.type === 'sea' ? 'sea' : d.type === 'beast' || d.type === 'guard' || d.type === 'pirate' ? 'land' : 'land';
  s.phT += dt; s.cd = Math.max(0, s.cd - dt); s.u = 0;
  if (s.stagger > 0) { s.stagger -= dt; s.mode = 0; return; }
  const tg = pickTarget(s, W), atHome = dist(s, s.home);
  // A wounded beast holds its ground for HESITATE seconds before it turns and runs; one that was frightened off (the
  // búzio, the lanterna) bolts at once, which is what frightening it is for.
  const weak = d.hp < 0.25, scared = Boolean(d.fled);
  s.weakT = weak ? s.weakT + dt : 0;
  if ((scared || (weak && s.weakT >= HESITATE)) && tg && tg.d < d.notice * 1.4 && s.ph !== 'flee') { s.ph = 'flee'; s.phT = 0; }
  switch (s.ph) {
    case 'idle': {
      s.mode = 0;
      if (tg && tg.d < d.notice && !weak && atHome < d.leash) { s.ph = 'notice'; s.phT = 0; W.tell?.(s); break; }
      s.wanderT -= dt;
      if (s.wanderT <= 0) { const a = Math.random() * 6.283, r = Math.random() * (d.roam ?? (d.type === 'sea' ? 40 : 12)); s.wander = { x: s.home.x + Math.cos(a) * r, z: s.home.z + Math.sin(a) * r }; s.wanderT = 3 + Math.random() * 5; }
      if (s.wander && dist(s, s.wander) > 1.5) { moveTo(s, s.wander.x, s.wander.z, d.speed * 0.25, dt, W.can); s.mode = 0; }
      break;
    }
    case 'notice': {   // the tell: it turns to the target and stands, a long beat
      s.mode = 1; s.u = -1;
      if (tg) faceTo(s, tg, dt);
      if (!tg || tg.d > d.notice * 1.2) { s.ph = 'idle'; s.phT = 0; break; }
      if (s.phT >= TELL[kind]) { s.ph = 'chase'; s.phT = 0; }
      break;
    }
    case 'chase': {
      s.mode = 1;
      if (!tg || tg.d > d.notice * 1.7 || atHome > d.leash) { s.ph = 'return'; s.phT = 0; break; }
      if (tg.d <= d.reach * 0.9) { s.ph = 'wind'; s.phT = 0; s.u = -1; break; }
      moveTo(s, tg.x, tg.z, d.speed * 0.9, dt, W.can);
      break;
    }
    case 'wind': {   // it rears: out of reach in time, a step or a turn of the helm is enough
      s.mode = 2; s.u = -1;
      if (tg) faceTo(s, tg, dt, 6);
      if (s.phT >= (WIND[d.type] ?? 0.8) * (d.hpPts >= 150 ? 1.5 : 1)) {
        s.u = d.speed;
        for (const p of W.people) if (!p.down && dist(s, p) <= d.reach * 1.15 + sizeOf(s) * 0.5 && (d.type !== 'sea' || p.swim)) W.strike(s, p.id, p);
        if (d.type === 'sea' && d.hull > 0 && W.boat?.afloat && dist(s, W.boat) <= d.reach + W.boat.half) W.strike(s, 'hull', W.boat);
        s.ph = 'recover'; s.phT = 0;
      }
      break;
    }
    case 'recover': {   // a beat to breathe: it backs off a little, then comes again if still close
      s.mode = 1;
      if (tg) { const a = toward(s, tg) + Math.PI; moveTo(s, s.x - Math.sin(a) * 4, s.z - Math.cos(a) * 4, d.speed * 0.4, dt, W.can); }
      if (s.phT >= Math.max(0.6, d.every - 0.8)) { s.ph = tg && tg.d < d.notice ? 'chase' : 'idle'; s.phT = 0; }
      break;
    }
    case 'return': {
      s.mode = 1;
      moveTo(s, s.home.x, s.home.z, d.speed * 0.7, dt, W.can);
      if (atHome < 4) { s.ph = 'idle'; s.phT = 0; s.mode = 0; }
      break;
    }
    case 'flee': {
      s.mode = 3;
      if (tg) { const a = toward(s, tg) + Math.PI; moveTo(s, s.x - Math.sin(a) * 30, s.z - Math.cos(a) * 30, d.speed, dt, W.can); }
      if (!weak || !tg || tg.d > d.notice * 1.6 || s.phT > 25) { s.ph = 'return'; s.phT = 0; }
      break;
    }
    default: s.ph = 'idle';
  }
}

/**
 * Steps a pirate ship: it sails its lane (the rules' `x, z` is where the lane has it), notices a ship with a long tell,
 * closes to a standoff, turns broadside, takes a long aim, fires, and rests between volleys. `W.safe(boat)` is true
 * when the ship has run for the home waters or a port; `W.volley(sim, boat)` fires.
 */
function stepShip(s, dt, W) {
  const d = s.def, b = W.boat;
  s.phT += dt; s.cd = Math.max(0, s.cd - dt); s.u = 0;
  const target = b?.afloat ? b : null, range = target ? dist(s, target) : Infinity, atHome = dist(s, s.home);
  const safe = target && W.safe?.(target);
  if ((d.hp < 0.35 || d.fled || safe) && target && range < d.notice * 1.6 && s.ph !== 'flee') { s.ph = 'flee'; s.phT = 0; }
  // A hurt ship fights worse: it sails and turns slower, and its crew reloads slower. The wind bears on it too: it
  // keeps full way running before the wind and barely makes way pointed into it.
  const spd = speedFactorOf(d), wind = W.windAt?.(s.x, s.z), wf = wind ? windFactorOf(s.h, wind) : 1;
  const sail = (tx, tz, f) => { moveTo(s, tx, tz, d.speed * f * spd * wf, dt, W.can); };
  switch (s.ph) {
    case 'idle': case 'sail': {
      s.ph = 'sail'; s.mode = 0;
      if (dist(s, s.home) > 12) sail(s.home.x, s.home.z, 0.85);
      if (target && range < d.notice && !safe && !s.dry && d.hp >= 0.35) { s.ph = 'hail'; s.phT = 0; W.tell?.(s); }
      break;
    }
    case 'hail': {   // a sail seen: it holds its course a long beat, showing a flag, before it turns on the ship
      s.mode = 1; s.u = -1;
      sail(s.home.x, s.home.z, 0.5);
      if (!target || range > d.notice * 1.3) { s.ph = 'sail'; s.phT = 0; break; }
      if (s.phT >= TELL.ship) { s.ph = 'close'; s.phT = 0; }
      break;
    }
    case 'close': {
      s.mode = 1;
      if (!target || range > d.notice * 1.7 || atHome > d.leash || s.dry) { s.ph = 'sail'; s.phT = 0; break; }
      if (range <= d.reach * 0.8) { s.ph = 'broad'; s.phT = 0; break; }
      sail(target.x, target.z, 0.92);
      break;
    }
    case 'broad': {
      s.mode = 1;
      if (!target || range > d.reach * 1.5 || atHome > d.leash || s.dry) { s.ph = range < d.notice * 1.7 && target ? 'close' : 'sail'; s.phT = 0; break; }
      const brg = toward(s, target), want = brg + (angleDiff(s.h, brg) >= 0 ? Math.PI / 2 : -Math.PI / 2), off = angleDiff(want, s.h);
      s.h += Math.max(-0.5 * spd * dt, Math.min(0.5 * spd * dt, off));
      const f = 0.45; s.x = wrapX(s.x - Math.sin(s.h) * d.speed * f * spd * wf * dt); s.z -= Math.cos(s.h) * d.speed * f * spd * wf * dt; s.u = d.speed * f * spd * wf;
      if (Math.abs(off) < 0.3 && s.cd <= 0 && range <= d.reach) { s.ph = 'aim'; s.phT = 0; }
      break;
    }
    case 'aim': {   // the gunners' long aim: the ship can still turn away
      s.mode = 2; s.u = -1;
      if (!target || range > d.reach * 1.3) { s.ph = 'close'; s.phT = 0; break; }
      if (s.phT >= AIM_TIME) {
        if (s.ammo <= 0) { s.dry = true; s.ph = 'sail'; s.phT = 0; break; }   // out of shot: it breaks off, and stays off
        W.volley(s, target); s.ammo = Math.max(0, s.ammo - shotsPerBroadside(d)); s.ph = 'reload'; s.phT = 0; s.cd = reloadOf(d); s.volley++;
      }
      break;
    }
    case 'reload': {
      s.mode = 1; s.u = 0;
      if (s.phT > 0.8) { s.ph = target && range < d.notice * 1.7 ? 'broad' : 'sail'; s.phT = 0; }
      break;
    }
    case 'flee': {
      s.mode = 3;
      if (target) { const a = toward(s, target) + Math.PI; sail(s.x - Math.sin(a) * 200, s.z - Math.cos(a) * 200, 1); } else sail(s.home.x, s.home.z, 0.8);
      if ((!target || range > d.notice * 1.6 || s.phT > 40) && !(d.hp < 0.35)) { s.ph = 'sail'; s.phT = 0; }
      break;
    }
    default: s.ph = 'sail';
  }
}

export function stepFoe(s, dt, W) { if (s.def.type === 'ship') stepShip(s, dt, W); else stepBeast(s, dt, W); }

/** Where a ball falls: the aim point plus a spread that grows with the range, `n1` and `n2` two standard normals. */
export function ballFall(from, to, n1, n2) {
  const sig = SIGMA * Math.max(0.5, dist(from, to) / 100);
  return { x: to.x + n1 * sig, z: to.z + n2 * sig };
}
/** The wire entry of a sim for `net.foes`. */
export const wire = (s) => [s.id, s.x, s.z, s.h, s.mode, s.u];
