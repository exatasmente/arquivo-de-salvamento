// Sailing, as arithmetic: what the wind does to a boat with a sail up, a sheet and a wheel. Pure: the same boat,
// the same hands and the same wind give the same next moment on every device. Whoever has the watch runs it; the
// other is shown where the boat is.
//
// The boat has weight: it gathers way slowly and carries it through a turn. The sail is a wing: it pulls by the
// angle it makes with the wind the boat feels (the true wind less the boat's own motion), stalls when sheeted too
// hard and shakes empty when let fly or pointed too high. The pull is mostly sideways close to the wind: the keel
// turns it into way, at the price of leaning over and slipping a little to leeward. The rudder only bites when
// water flows past it. Left alone with the wheel where it was put, the boat sails on. The water itself moves too:
// a current carries the boat over the ground on top of its way through the water, sail or no sail, wind or none.
//
// A boat is { x, z, h, u, w, r, heel, rudder, sail, sheet, boom, beta, v }: where it is; its heading (as a look's
// yaw: 0 points north, to -z); its speed ahead, its slip to starboard, its rate of turn to starboard; how far it
// leans (positive to starboard); where the rudder is (-1 hard to port .. 1 hard to starboard); how much sail is up
// (0..1); how far the sheet lets the boom out (0..1); and, for drawing, where the boom lies, the angle of the wind
// off the bow and the speed over the water.
// The hands are { wheel -1..1 (where the wheel is put: the rudder follows it and stays), sheet 0..1 or null to let
// the boat trim itself, sail 0..1, oars -1..1, throttle -0.5..1 (an engine, if the ship has one), vane: an angle off the felt wind to hold, on the side the wind is on
// now, or null }.
import { depthAt, pierAt, ICE } from './island.js';

/** The sailing boat: it draws 1.6 m, so it keeps to deep water, natural harbours and piers that stand in it. */
export const BOAT = { length: 9, beam: 3, draft: 1.6, top: 6.2, oars: 1.2, sail: 1, light: 1, stiff: 1, power: 0 };
/**
 * The dinghy the boat carries: rowed, three metres long, drawing a hand's width. It goes where the boat cannot:
 * over a bar, up a river, into a lagoon, onto a beach.
 */
export const DINGHY = { length: 3.2, beam: 1.3, draft: 0.22, top: 2.8, oars: 1.7, sail: 0, light: 3, beaches: true };
/** Water a keel needs under it besides its draft. */
const UNDER = 0.25;
/** How close to the wind a well sailed boat still makes way (radians off the bow), for the dial and the tests. */
export const NO_GO = 0.62;
/** The angle to the felt wind at which the sail pulls best. */
const BEST_ATTACK = 0.34;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const bowOf = (h) => [-Math.sin(h), -Math.cos(h)];
/** To starboard of a boat heading h. */
export const starboardOf = (h) => [Math.cos(h), -Math.sin(h)];

/** How hard a sail pulls across the wind (lift) and along it (drag), by its angle to the felt wind. */
export function wing(attack) {
  const a = Math.max(0, attack);
  // Rises to its best near 20 degrees, then stalls towards a flat plate.
  const lift = a < BEST_ATTACK ? 1.35 * Math.sin((a / BEST_ATTACK) * Math.PI / 2) : 1.35 * Math.max(0.28, Math.cos((a - BEST_ATTACK) * 0.95));
  const drag = 0.14 + 1.1 * Math.sin(a) ** 2;
  // A sail that shakes empty in the wind's eye pulls nothing and drags little.
  const full = Math.min(1, a / 0.1);
  return [a < 0.03 ? lift * (a / 0.03) : lift, drag * (0.3 + 0.7 * full)];
}

/**
 * How the wind meets a boat: { beta (the felt wind's angle off the bow: 0 dead ahead, π from astern), side (+1
 * wind from starboard, -1 from port), speed (felt, m/s) }. `wind` is the vector the air moves along. A boat's
 * u and w are its speed through the water, so the wind it feels is over the ground: `current` (the vector the
 * water moves along, [0, 0] when there is none) is added to its way before the wind is taken off it.
 */
export function meet(boat, wind, current = [0, 0]) {
  const [bx, bz] = bowOf(boat.h), [sx, sz] = starboardOf(boat.h), u = boat.u ?? boat.v ?? 0, w = boat.w ?? 0;
  const cur = current ?? [0, 0], ug = u + bx * cur[0] + bz * cur[1], wg = w + sx * cur[0] + sz * cur[1];
  const ax = wind[0] - (bx * ug + sx * wg), az = wind[1] - (bz * ug + sz * wg), speed = Math.hypot(ax, az);
  if (speed < 1e-6) return { beta: Math.PI, side: 1, speed: 0 };
  const fx = -ax / speed, fz = -az / speed;   // where it comes from
  const beta = Math.acos(clamp(bx * fx + bz * fz, -1, 1));
  return { beta, side: sx * fx + sz * fz >= 0 ? 1 : -1, speed };
}

/** True where a boat of that make floats: water deep enough for its draft, clear of a pier's piles, short of the ice. The world goes round: there is no edge east or west. */
export function afloat(x, z, make = BOAT) {
  if (Math.abs(z) > ICE) return false;
  if (pierAt(x, z)) return false;
  return depthAt(x, z) >= make.draft + UNDER;
}
/** The water under a boat's keel at (x, z), in metres (0 or less: it touches). */
export const underKeel = (x, z, make = BOAT) => depthAt(x, z) - make.draft;

/** A boat lying still at (x, z) heading h, sail down, wheel amidships. */
export const moored = (x, z, h) => ({ x, z, h, u: 0, w: 0, r: 0, heel: 0, rudder: 0, sail: 0, sheet: 0.5, boom: 0, beta: Math.PI, v: 0, throttle: 0 });

// The boat's make: how much the sail's pull moves it, how the hull resists, how it turns and leans. Chosen so a
// 9 m boat in a 7 m/s breeze makes 4 to 5 m/s reaching, about 3 close-hauled, and takes ten seconds to get there.
const K = {
  sail: 0.0068,        // the sail's force for each (m/s)² of felt wind, for the whole sail, by the boat's weight
  windage: 0.00055,    // what the wind does to the hull and the rig, sail or no sail
  dragU: 0.045, dragU2: 0.011, wall: 0.9,   // the hull's drag ahead; `wall` rises steeply near hull speed
  keel0: 1.6, keel1: 1.3, keel2: 2.2,       // what resists slipping sideways: standing still, with way on, and the faster it slips
  rudder: 0.052, yawDamp: 0.55, yawDampU: 0.3, inertia: 1.5, turnDrag: 0.1,
  weather: 0.012,      // leaning over carries the bow up to the wind, slowly
  stiff: 1.6, heelLag: 0.9,                 // how hard it is to lean it, and how long it takes
  rudderRate: 0.9,     // the rudder follows the wheel, a full swing in about two seconds
  minBoom: 0.14,       // the boom never comes closer to the centreline than this
};
/** The hull's drag ahead, for whoever sizes an engine to a ship (ship.js): what holds a hull back at a speed, for its weight. */
export const resistAt = (u, top, drag = 1) => (K.dragU * u + K.dragU2 * u * u) * drag + K.wall * Math.max(0, u - top * 0.82) ** 2;

function tick(b, hands, wind, dt, make, current = [0, 0]) {
  const cur = current ?? [0, 0];
  const ox = b.x, oz = b.z;
  b.sail = make.sail ? clamp(hands.sail ?? b.sail ?? 0, 0, 1) : 0;
  const m = meet(b, wind, cur);
  // The wheel: by hand, or by the vane that holds an angle to the wind.
  let wheel = clamp(hands.wheel ?? hands.rudder ?? b.rudder ?? 0, -1, 1);
  if (hands.vane != null && m.speed > 0.5) {
    // Pointing higher than asked (beta too small): bear away, which is turning from the wind's side.
    const want = clamp(Math.abs(hands.vane), 0.2, Math.PI), err = m.beta - want;
    wheel = clamp(m.side * err * 2.2 - b.r * 2.4, -1, 1);
  }
  b.rudder += clamp(wheel - b.rudder, -K.rudderRate * dt, K.rudderRate * dt);

  // The sail: the boom swings to leeward as far as the sheet lets it, never past where the wind would hold it.
  const sheet = hands.sheet == null ? null : clamp(hands.sheet, 0, 1);
  const boom = sheet == null ? clamp(m.beta - BEST_ATTACK, K.minBoom, 1.5) : Math.min(K.minBoom + sheet * (1.5 - K.minBoom), Math.max(K.minBoom, m.beta));
  b.sheet = sheet == null ? clamp((boom - K.minBoom) / (1.5 - K.minBoom), 0, 1) : sheet;
  const attack = Math.max(0, m.beta - boom);
  const [cl, cd] = wing(attack);
  // Leaning spills wind.
  const up = Math.cos(b.heel) ** 2;
  const q = K.sail * (make.sail ?? 1) * m.speed * m.speed * b.sail * up;
  const lift = q * cl, drag = q * cd;
  const air = K.windage * m.speed * m.speed;
  const fAhead = lift * Math.sin(m.beta) - (drag + air) * Math.cos(m.beta);
  const fSide = -m.side * (lift * Math.cos(m.beta) + (drag + air) * Math.sin(m.beta));   // to starboard

  // The hull.
  const speed = Math.abs(b.u), over = Math.max(0, speed - make.top * 0.82);
  const resist = (K.dragU * b.u + K.dragU2 * b.u * speed) * (make.drag ?? make.light) + K.wall * over * over * Math.sign(b.u) + K.turnDrag * Math.abs(b.r) * b.u;
  const oars = clamp(hands.oars ?? 0, -1, 1);
  // Oars pull towards their own pace: strong from a standstill, nothing once the boat outruns them.
  const row = oars ? 0.5 * make.light * (oars * make.oars - b.u) * (Math.abs(b.u) < make.oars * 1.4 ? 1 : 0) : 0;
  // An engine pushes as hard as it is opened: ahead, or half as hard astern. It needs no wind.
  b.throttle = make.power ? clamp(hands.throttle ?? b.throttle ?? 0, -0.5, 1) : 0;
  b.u += (fAhead - resist + row + (make.power ?? 0) * b.throttle) * dt;
  b.w += (fSide - (K.keel0 + K.keel1 * speed + K.keel2 * Math.abs(b.w)) * b.w) * dt;

  // Turning: the rudder bites by the water going past it (and backwards when the boat goes astern); the oars
  // give a little steerage at a standstill; leaning carries the bow up to the wind.
  const flow = b.u * speed + (oars ? 0.35 * Math.sign(oars || 1) : 0);
  const turn = K.rudder * make.light * flow * b.rudder + K.weather * m.side * Math.abs(b.heel) * Math.max(0, fAhead) * 6 - (K.yawDamp + K.yawDampU * speed) * b.r;
  b.r += (turn / K.inertia) * dt;
  b.h -= b.r * dt;
  if (b.h > Math.PI) b.h -= Math.PI * 2; else if (b.h < -Math.PI) b.h += Math.PI * 2;

  // Leaning: the side force up the mast against the hull's stiffness.
  const lean = Math.asin(clamp(fSide / (K.stiff * (make.stiff ?? 1)), -0.6, 0.6));
  b.heel += (lean - b.heel) * (1 - Math.exp(-dt / K.heelLag));

  const [bx, bz] = bowOf(b.h), [sx, sz] = starboardOf(b.h);
  // The boat's way through the water, plus the water's own way: its speed over the ground is the two together.
  // u and w stay the speed through the water — the hull's drag, the rudder and the sail all answer to that —
  // while the current carries the boat whether or not it has way on, sail up or wind at all.
  let vx = bx * b.u + sx * b.w + cur[0], vz = bz * b.u + sz * b.w + cur[1];
  // Shoaling water. Where the keel is about to touch, the boat is turned aside from the shallows, not stopped: what
  // of its way runs up the slope is taken off and the rest carries it along the shore; and the bottom nudges it
  // back towards deeper water, so it never sits stuck.
  const room = underKeel(b.x, b.z, make);
  b.depth = room + make.draft;
  b.touch = false;
  // A dinghy is not turned aside: it runs up to the sand and stops there, which is how one lands.
  if (room < 1.2 && !make.beaches) {
    const e = 1.5;
    let gx = depthAt(b.x + e, b.z) - depthAt(b.x - e, b.z), gz = depthAt(b.x, b.z + e) - depthAt(b.x, b.z - e);
    const g = Math.hypot(gx, gz);
    if (g > 1e-6) {
      gx /= g; gz /= g;                          // towards deeper water
      const close = clamp(1 - (room - UNDER) / (1.2 - UNDER), 0, 1), into = -(vx * gx + vz * gz);
      if (into > 0) { vx += gx * into * close; vz += gz * into * close; }
      if (room < UNDER + 0.15) { vx += gx * 0.45; vz += gz * 0.45; b.touch = true; }
      // The bottom turns the bow too: towards the side the deeper water is on, so the boat ends up running along
      // the shore instead of nosing at it.
      b.r += 0.9 * close * (gx * sx + gz * sz) * dt;
      // What was taken off is lost as way, a little: touching bottom slows a boat. The way taken off is the
      // way through the water, so the current is taken out before the turn and put back after it.
      const keep = 1 - 0.6 * close * dt;
      b.u = ((vx - cur[0]) * bx + (vz - cur[1]) * bz) * keep; b.w = ((vx - cur[0]) * sx + (vz - cur[1]) * sz) * keep;
      vx = bx * b.u + sx * b.w + cur[0]; vz = bz * b.u + sz * b.w + cur[1];
    }
  }
  const nx = b.x + vx * dt, nz = b.z + vz * dt;
  if (afloat(nx, nz, make)) { b.x = nx; b.z = nz; }
  else if (afloat(nx, b.z, make)) { b.x = nx; b.u *= 0.9; b.w *= 0.9; b.touch = true; }
  else if (afloat(b.x, nz, make)) { b.z = nz; b.u *= 0.9; b.w *= 0.9; b.touch = true; }
  else { b.u *= 0.5; b.w *= 0.5; b.touch = true; }

  b.boom = boom * -m.side;
  b.beta = m.beta;
  b.attack = attack;
  // Speed over the ground, as a log reads it: the way through the water and the current together. A boat
  // adrift in a current has way over the ground while its u and w — its speed through the water — are nil.
  b.v = Math.hypot(b.x - ox, b.z - oz) / dt;
}

/**
 * The next moment of a boat: `dt` seconds later, with those hands on it and that wind (the vector the air moves
 * along, where the boat is). `make` is BOAT or DINGHY. `current` is the vector the water moves along where the
 * boat is, [0, 0] when there is none: it is added to the boat's way over the ground, whatever the boat does
 * through the water, so a boat with its sail down and no wind still drifts with it, and a boat under sail makes
 * its way through the water on top of it. A boat never goes hard aground: where the water shoals to its draft
 * it is turned along the shore and nudged back to deeper water (`touch` says it is touching, `depth` the water
 * it is in). `v` is the speed over the ground; u and w stay the speed through the water.
 */
export function step(boat, hands, wind, dt, make = BOAT, current = [0, 0]) {
  const b = { ...moored(boat.x, boat.z, boat.h), ...boat };
  if (boat.u == null && boat.v != null) b.u = boat.v;
  const cur = current ?? [0, 0];
  const n = Math.max(1, Math.ceil(dt / 0.02));
  for (let i = 0; i < n; i++) tick(b, hands, wind, dt / n, make, cur);
  return b;
}

/** How much of the wind a well trimmed sail turns into way at that angle off the bow, 0..1: for the dial. */
export function drive(beta) {
  const [cl, cd] = wing(Math.min(BEST_ATTACK, Math.max(0, beta - 0.05)));
  return clamp((cl * Math.sin(beta) - cd * Math.cos(beta)) / 1.35, 0, 1);
}
