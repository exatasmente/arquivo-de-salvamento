// The rules of a sea, as one pure function: apply(state, seat, op) gives the next state or says why not. The
// game runs it to answer at once, and the server runs the same file to decide for both. No clock and no chance in
// here: the same state and the same op give the same sea on every device.
import { STARTERS, STYLES, MAX_LEVELS, MAX_CELLS, REACH, HOME_YARD, useSea, islands, areas, mooringOf, anchorageOf, baseLevel, buildable, groundY, depthAt, keyOf, cellOf, wrapX, wrapDx } from './island.js';
import { afloat, DINGHY, BOAT } from './sail.js';
import { STARTER, PARTS, CELL_COST, FUEL_LASTS, flaw, shipOf, costBetween, withEngine } from './ship.js';
import { PLAN_BY_ID, compose } from './plans.js';
import * as explore from './explore.js';
import * as fight from './fight.js';
import * as air from './air.js';
import * as events from './events.js';
import { forward } from './island.js';
import { ITEMS, RECIPE_BY_ID, ROOM_COST, START, CARRY, HOLD, STASH, countIn, has, take, give } from './craft.js';
import { atOf } from './fightbase.js';
import { aboardAt } from './health.js';
import { NODE_KINDS, nodeById, yieldOf, isBack } from './nodes.js';
import { VALUE, PURSE, MAX_CARGO, BOARD_EVERY, portOf, canFound, islandAt, atPort, pierHead, PORT_REACH, portYard, offerOf, cargoIn, settle, enrich, quote, goodsOf, capOf, routeKey } from './trade.js';

export const VERSION = 10;
// The modules that add state and ops of their own (each: init(), upgrade(s), OPS). An op rules.js does not know is theirs.
const MORE = [explore, fight, air, events];
const MORE_OPS = Object.assign({}, ...MORE.map((m) => m.OPS));
/** How near the boat the dinghy must be to be lowered from it or hoisted back aboard. */
export const ALONGSIDE = 9;
/** Seconds between two fish for one person. */
export const FISH_EVERY = 20;
/** Whether a new sea starts with rooms costing nothing. */
export const FREE_AT_FIRST = false;
export const SEATS = ['a', 'b'];

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const other = (seat) => (seat === 'a' ? 'b' : 'a');
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const int = (v) => Number.isInteger(v) && Math.abs(v) < 12000;
const round = (v, k = 100) => Math.round(v * k) / k;

// ---- volume: what stands on the islands ------------------------------------------------------------------------

const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/** True when a cell stands on something: its column's ground, or a cell under it. */
const stands = (built, [gx, l, gz]) => l === baseLevel(gx, gz) || Boolean(built[keyOf([gx, l - 1, gz])]);
/**
 * True when the cell at `c` (already in `built`) is carried: it stands on something, or within REACH steps
 * sideways, through cells of its own storey, there is one that does. That is what lets a room jut out, a
 * passage open under a room, and a bridge join two houses.
 */
export function carried(built, c) {
  let ring = [c];
  const seen = new Set([keyOf(c)]);
  for (let step = 0; step <= REACH; step++) {
    const next = [];
    for (const cell of ring) {
      if (stands(built, cell)) return true;
      for (const [dx, dz] of SIDES) {
        const n = [cell[0] + dx, cell[1], cell[2] + dz], k = keyOf(n);
        if (!seen.has(k) && built[k]) { seen.add(k); next.push(n); }
      }
    }
    ring = next;
  }
  return false;
}
/** Takes away, storey by storey from the ground up, every cell that nothing carries any more. Returns how many. */
export function prune(built) {
  const cells = Object.keys(built).map(cellOf).sort((p, q) => p[1] - q[1]);
  let gone = 0;
  for (const c of cells) if (built[keyOf(c)] && !carried(built, c)) { delete built[keyOf(c)]; gone++; }
  return gone;
}

/** Why a room may not be put at `c`, or null when it may. `state` is of the sea in use (useSea). */
export function canBuild(state, c) {
  if (!Array.isArray(c) || c.length !== 3 || !c.every(int)) return 'cell';
  const [gx, l, gz] = c, built = state.built, key = keyOf(c);
  if (!buildable(gx, gz)) return 'ground';
  const base = baseLevel(gx, gz);
  if (l < base || l >= base + MAX_LEVELS) return 'height';
  if (built[key]) return 'taken';
  if (Object.keys(built).length >= MAX_CELLS) return 'full';
  if (l === base || built[keyOf([gx, l - 1, gz])]) return null;
  // In the air: it needs a neighbour of its storey that is carried from near enough.
  built[key] = 1;
  const ok = carried(built, c);
  delete built[key];
  return ok ? null : 'air';
}
export const countOf = (state) => Object.keys(state.built).length;

// ---- the sea ---------------------------------------------------------------------------------------------------

/** The seed of the sea an id names. */
export const seedOf = (id) => hash(String(id));
/** A new sea: its islands come from its seed; the home island has a few houses, and the boat lies at its pier. */
export function createIsland(id) {
  const seed = hash(String(id));
  const home = useSea(seed)[0], built = {};
  for (const [gx, gz, w, d, h, lift, style] of STARTERS) {
    let base = 0;
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) base = Math.max(base, baseLevel(gx + x, gz + z) ?? 0);
    for (let x = 0; x < w; x++) for (let z = 0; z < d; z++) {
      if (!buildable(gx + x, gz + z)) continue;
      // On the ground a column goes down to its own ground; carried, it sits `lift` storeys above the highest.
      const from = lift ? base + lift : baseLevel(gx + x, gz + z);
      for (let l = from; l < base + lift + h; l++) built[keyOf([gx + x, l, gz + z])] = style;
    }
  }
  prune(built);
  const m = mooringOf(home);
  return {
    v: VERSION, id: String(id), seed, rev: 0,
    seats: { a: null, b: null },
    built,
    boat: { x: round(m.x), z: round(m.z), h: round(m.h, 1000), sail: 0, helm: null, under: null, at: 0, design: null, hull: 1 },
    dinghy: { on: 'boat', x: 0, z: 0, h: 0, oars: null },
    slip: null,
    rest: { a: null, b: null },
    found: { 0: 1 },
    areas: { 0: 1 },
    ...things(),
    ...trading(),
    ...Object.assign({}, ...MORE.map((m) => m.init())),
  };
}

/** What a sea holds of resources on its first day: empty bags, the home fire, nothing gathered yet. */
const things = () => ({
  // A few sacks of charcoal in the hold: the first boat's engine runs from the first day.
  inv: { a: {}, b: {} }, hold: { charcoal: 6 }, stash: {},
  // The home fire, and a shipyard by the home pier: the two arrive beside it.
  stations: [{ id: 1, kind: 'fire', x: 0, z: 6.5, yaw: 0 }, { id: 2, kind: 'yard', ...HOME_YARD }],
  gone: {}, fished: { a: 0, b: 0 }, free: FREE_AT_FIRST, next: { station: 3 },
});
/** What a sea holds of trade on its first day: a few coins, no freight, no port touched, no route. */
const trading = () => ({ coins: PURSE, ports: {}, routes: {}, cargo: [], taken: {} });
const ROOM = { me: CARRY, hold: HOLD, stash: STASH };

// ---- the ship as built, and the yard --------------------------------------------------------------------------

/** The boat's design: what it was built as, or the sloop every sea starts with. */
export const designOf = (state) => state.boat.design ?? STARTER;
/** What the boat's physics take for this sea's boat (sail.js `make`): the first boat's, or its design's. */
export const makeOf = (state) => ({ ...BOAT, ...shipOf(designOf(state)).make });
/** How much the boat's hold takes: the first boat's is what it always was. */
export const holdOf = (state) => (state.boat.design ? shipOf(state.boat.design).hold : HOLD);
/** How much more the boat's hold takes: what is not filled by the two's own things nor by freight. */
export const holdRoom = (state) => holdOf(state) - countIn(state.hold) - cargoIn(state);
/**
 * How far in front of a yard the ship stands on its slip (at the water's edge, out of the water), how far out the
 * slip lets it go when it is launched, and how near the boat must lie to be hauled out.
 */
export const SLIP = 7, LAUNCH = 22, HAUL = 45;
/** Where a yard's slip is: the middle of the ship that lies on it, and the way its bow points. */
export function berthOf(yard) { const f = forward(yard.yaw); return { x: round(yard.x + f[0] * SLIP), z: round(yard.z + f[2] * SLIP), h: yard.yaw }; }
/**
 * Where a ship launched from a yard floats off its slip: out in the water the slip runs down into. A yard takes a
 * ship of any size; one too long for the slip's end to clear the shore (give its `design`) floats that much further out.
 */
export function launchOf(yard, design) {
  const f = forward(yard.yaw), out = design ? Math.max(LAUNCH, SLIP + shipOf(design).length / 2 + 2) : LAUNCH;
  return { x: round(yard.x + f[0] * out), z: round(yard.z + f[2] * out), h: yard.yaw };
}
/** True where a yard may stand: dry ground under it, and water deep enough for a ship where its slip ends. */
export function yardFits(x, z, yaw) { const f = forward(yaw); return groundY(x, z) !== null && depthAt(x + f[0] * LAUNCH, z + f[2] * LAUNCH) >= 2.2; }
/**
 * The yard a slip or an op names: a built one by its station id, a port's own by 'p<island>' (as `fight.yardsOf` names
 * them), as { id, x, z, yaw, port }; null if there is none. A port that has no yard (too small) gives null too.
 */
export function yardOf(state, id) {
  if (typeof id === 'string') {
    const m = /^p(\d+)$/.exec(id);
    const y = m && portOf(state, Number(m[1])) ? portYard(state, Number(m[1])) : null;
    return y ? { id, x: y.x, z: y.z, yaw: y.yaw ?? 0, port: true } : null;
  }
  const st = (state.stations ?? []).find((q) => q.id === id && q.kind === 'yard');
  return st ? { id: st.id, x: st.x, z: st.z, yaw: st.yaw, port: false } : null;
}
/**
 * The yard whose berth is nearest (x, z) and within `reach` (the haul's, by default), built or a port's: the one a
 * person or a ship is at. { id, x, z, yaw, port, island (the port's island id, else null), d } or null.
 */
export function yardAt(state, x, z, reach = HAUL) {
  const y = fight.yardNear(state, x, z, reach);
  return y ? { id: y.id, x: y.x, z: y.z, yaw: y.yaw, port: typeof y.id === 'string', island: typeof y.id === 'string' ? Number(y.id.slice(1)) : null, d: y.d } : null;
}
const shipKey = (c) => Array.isArray(c) && c.length === 3 && c.every((v) => Number.isInteger(v) && Math.abs(v) < 32) ? `${c[0]},${c[1]},${c[2]}` : null;
const bagOf = (s, seat, where) => (where === 'me' ? s.inv[seat] : where === 'hold' ? s.hold : where === 'stash' ? s.stash : null);
/** Why a room of that architecture cannot be paid by that seat, or null: { need } lists what is missing. */
export const roomCost = (style) => ROOM_COST[style];

const no = (error) => ({ ok: false, error });
/** The boat at anchor at `at`, sails down, nobody on watch; a place it could not float is not taken. */
function lieAt(boat, at) {
  if (pose(at) && afloat(at.x, at.z)) { boat.x = round(wrapX(at.x)); boat.z = round(at.z); boat.h = round(at.h, 1000); }
  boat.sail = 0; boat.under = null;
}
const pose = (p) => p && num(p.x) && num(p.z) && num(p.h) && Math.abs(p.x) < 62000 && Math.abs(p.z) < 12000;
/** Metres between two places on the round world: the shorter way in x. */
const apart = (a, b) => Math.hypot(wrapDx(a.x - b.x), a.z - b.z);

/**
 * One thing a seat does. Ops: join { avatar?, tone? } · build { c, style } · erase { c } (and what only it
 * carried) · helm { on: true } (take the wheel, if nobody has it, and the watch with it) · helm { on: false }
 * (let go: the boat sails on, wheel where it was) · watch (take the watch with nobody at the wheel) ·
 * anchor { at: { x, z, h } } (the boat stops there, sails down) · launch { at } (the dinghy goes down beside
 * the anchored boat) · stow (it is hoisted back aboard) · oars { on: true } / oars { on: false, at } (row it; leave
 * it afloat or on a beach) · rest { pos, yaw, aboard } (where I am, for next time) ·
 * find { island } (an island seen for the first time) · gather { node, t } · fish { t } · craft { recipe, n } ·
 * station { kind, at, yaw } (put one down) / station { id } (pick it up) · move { from, to, item, n } between
 * 'me', 'hold' (the boat's) and 'stash' (by the home fire) · mode { free } (rooms, ship work and stations cost
 * nothing) · haul { yard } (the anchored boat onto a yard's slip) · ship { add: { c, kind } | del: c | part:
 * { kind, at } | unpart: at | plan: id } (change it there, or put a ready plan in its place) · float (launch it) · fuel { t } (charcoal for the engine) ·
 * take { port, offer, t } (a freight off a port's board, into the hold) · deliver { id, t } (at its port: paid) ·
 * drop { id } · buy / sell { port, item, n, bag: 'me' | 'hold', t } (trade at a port) · station { kind: 'post' }
 * founds a settlement on an island that has no port.
 * `t` is the sea's clock in seconds; the server puts its own in. Returns { ok, state } or { ok: false, error }.
 */
export function apply(state, seat, op) {
  if (!SEATS.includes(seat)) return no('seat');
  if (!op || typeof op.k !== 'string') return no('op');
  useSea(state.seed);
  // A person who is down only looks; a ship that is sunk, in tow or disabled does not do what a ship does (fight.js).
  const barred = fight.guard(state, seat, op);
  if (barred) return no(barred);
  const s = structuredClone(state);
  switch (op.k) {
    case 'join': {
      // The first time someone sits down they get what one starts with.
      if (!s.seats[seat]) give(s.inv[seat], START);
      const cur = s.seats[seat] ?? { avatar: seat === 'a' ? 0 : 1, tone: 0 };
      if (Number.isInteger(op.avatar) && op.avatar >= 0 && op.avatar < 2) cur.avatar = op.avatar;
      if (Number.isInteger(op.tone) && op.tone >= 0 && op.tone < 6) cur.tone = op.tone;
      s.seats[seat] = cur;
      break;
    }
    case 'build': {
      if (!STYLES[op.style]) return no('style');
      const why = canBuild(s, op.c);
      if (why) return no(why);
      if (!s.free) { if (!has(s.inv[seat], ROOM_COST[op.style])) return no('need'); take(s.inv[seat], ROOM_COST[op.style]); }
      s.built[keyOf(op.c)] = op.style;
      break;
    }
    case 'erase': {
      const c = op.c;
      if (!Array.isArray(c) || c.length !== 3 || !c.every(int)) return no('cell');
      if (!s.built[keyOf(c)]) return no('empty');
      // Half of what the room cost comes back to the hands that took it, as far as they can carry.
      if (!s.free) {
        const back = {};
        for (const [k, n] of Object.entries(ROOM_COST[s.built[keyOf(c)]])) if (n >> 1) back[k] = n >> 1;
        if (countIn(s.inv[seat]) + countIn(back) <= CARRY) give(s.inv[seat], back);
      }
      delete s.built[keyOf(c)];
      prune(s.built);
      break;
    }
    case 'helm': {
      // The wheel is one thing: one pair of hands at a time. Taking it takes the watch too (the boat is then
      // sailed from this device). Letting go leaves the wheel where it is and the boat sailing on.
      if (op.on) {
        if (s.slip) return no('slip');
        if (s.boat.helm && s.boat.helm !== seat) return no('helm-taken');
        s.boat.helm = seat; s.boat.under = seat;
      } else {
        if (s.boat.helm !== seat) return no('helm');
        s.boat.helm = null;
        // Said with a place (`at`), letting go also drops the anchor there.
        if (op.at) lieAt(s.boat, op.at);
      }
      break;
    }
    case 'watch': {
      // Nobody at the wheel and the boat under way with its watch gone ashore or asleep: whoever is aboard takes it.
      if (s.slip) return no('slip');
      if (s.boat.helm && s.boat.helm !== seat) return no('helm-taken');
      s.boat.under = seat;
      break;
    }
    case 'anchor': {
      // The anchor goes down where the boat is: only the watch says where that is; with no watch it is where it lay.
      if (s.boat.under && s.boat.under !== seat && s.boat.helm !== seat) return no('watch');
      s.boat.helm = null;
      lieAt(s.boat, op.at);
      break;
    }
    case 'launch': {
      // The dinghy goes down beside the boat, which must be lying at anchor.
      if (s.dinghy.on !== 'boat') return no('launched');
      if (s.boat.under) return no('under-way');
      if (!pose(op.at) || apart(op.at, s.boat) > ALONGSIDE || !afloat(op.at.x, op.at.z, DINGHY)) return no('water');
      s.dinghy = { on: 'water', x: round(wrapX(op.at.x)), z: round(op.at.z), h: round(op.at.h, 1000), oars: null };
      break;
    }
    case 'stow': {
      if (s.dinghy.on !== 'water') return no('aboard');
      if (s.dinghy.oars && s.dinghy.oars !== seat) return no('oars-taken');
      if (s.boat.under) return no('under-way');
      const at = pose(op.at) ? op.at : s.dinghy;
      if (apart(at, s.boat) > ALONGSIDE) return no('far');
      s.dinghy = { on: 'boat', x: 0, z: 0, h: 0, oars: null };
      break;
    }
    case 'oars': {
      // One pair of hands on the oars; whoever rows moves the dinghy. Shipping them leaves it where it is: afloat,
      // or drawn up on a beach.
      if (s.dinghy.on !== 'water') return no('aboard');
      if (op.on) {
        if (s.dinghy.oars && s.dinghy.oars !== seat) return no('oars-taken');
        s.dinghy.oars = seat;
      } else {
        if (s.dinghy.oars !== seat) return no('oars');
        s.dinghy.oars = null;
        if (pose(op.at) && depthAt(op.at.x, op.at.z) > -0.2) { s.dinghy.x = round(wrapX(op.at.x)); s.dinghy.z = round(op.at.z); s.dinghy.h = round(op.at.h, 1000); }
      }
      break;
    }
    case 'haul': {
      // The boat, lying at anchor near a yard, is hauled out onto its slip to be worked on.
      // A built yard is named by its station id, a port's own by 'p<island>'.
      const yard = yardOf(s, op.yard);
      if (!yard) return no(typeof op.yard === 'string' && /^p\d+$/.test(op.yard) ? 'no-yard' : 'yard');
      if (s.slip) return no('slip');
      if (s.boat.under || s.boat.helm) return no('under-way');
      if (s.dinghy.on !== 'boat') return no('dinghy');
      const b = berthOf(yard);
      if (apart(s.boat, b) > HAUL) return no('far');
      s.slip = { yard: yard.id, design: structuredClone(designOf(s)) };
      Object.assign(s.boat, { x: b.x, z: b.z, h: round(b.h, 1000), sail: 0 });
      break;
    }
    case 'ship': {
      // On the slip the two change the ship: volume put and taken, parts stood on it. What is added is paid for;
      // nothing comes back for what is taken off.
      if (!s.slip) return no('slip');
      const d = s.slip.design, pay = (cost) => { if (s.free) return true; if (!has(s.inv[seat], cost)) return false; take(s.inv[seat], cost); return true; };
      if (op.plan !== undefined) {
        // A ready plan from the yard's book takes the place of what stands on the slip: what it has more is paid for.
        const plan = PLAN_BY_ID[op.plan];
        if (!plan) return no('plan');
        if (!pay(costBetween(d, plan.design))) return no('need');
        s.slip.design = structuredClone(plan.design);
      } else if (op.compose !== undefined) {
        // A ship mounted from the yard's book: the choice's parameters are composed here, on the rules' side, so
        // the slip only ever holds a design compose() itself built — what it has more is paid for, as a plan's.
        if (!op.compose || typeof op.compose !== 'object' || Array.isArray(op.compose)) return no('op');
        const design = compose(op.compose);
        if (!pay(costBetween(d, design))) return no('need');
        s.slip.design = structuredClone(design);
      } else if (op.add) {
        const k = shipKey(op.add.c);
        if (!k || !CELL_COST[op.add.kind] || op.add.c[1] < 0) return no('cell');
        if (d.cells[k]) return no('taken');
        if (!pay(CELL_COST[op.add.kind])) return no('need');
        d.cells[k] = op.add.kind;
      } else if (op.del) {
        const k = shipKey(op.del);
        if (!k || !d.cells[k]) return no('empty');
        delete d.cells[k];
        d.parts = d.parts.filter((p) => shipKey(p.at) !== k);
      } else if (op.part) {
        const k = shipKey(op.part.at);
        if (!k || !PARTS[op.part.kind] || !d.cells[k]) return no('part');
        if (d.parts.some((p) => shipKey(p.at) === k)) return no('taken');
        if (d.parts.filter((p) => p.kind === op.part.kind).length >= PARTS[op.part.kind].many) return no('many');
        if (!pay(PARTS[op.part.kind].cost)) return no('need');
        d.parts.push({ kind: op.part.kind, at: op.part.at.slice() });
      } else if (op.unpart) {
        const k = shipKey(op.unpart), n = d.parts.length;
        d.parts = d.parts.filter((p) => shipKey(p.at) !== k);
        if (d.parts.length === n) return no('empty');
      } else return no('op');
      break;
    }
    case 'float': {
      // Down the slip: the design must hold together, and there must be water enough for it where the slip ends.
      if (!s.slip) return no('slip');
      const why = flaw(s.slip.design);
      if (why) return no(why);
      const ship = shipOf(s.slip.design), yard = yardOf(s, s.slip.yard);
      const out = yard ? launchOf(yard, s.slip.design) : { x: s.boat.x, z: s.boat.z, h: s.boat.h };
      if (!afloat(out.x, out.z, { draft: ship.draft })) return no('shallow');
      if (countIn(s.hold) + cargoIn(s) > ship.hold) return no('hold');
      s.boat.design = s.slip.design;
      Object.assign(s.boat, { x: out.x, z: out.z, h: round(out.h, 1000) });
      s.slip = null;
      break;
    }
    case 'fuel': {
      // The watch feeds the engine: a sack of charcoal from the hold for each stretch it runs.
      if (!num(op.t)) return no('t');
      if (s.boat.under !== seat) return no('watch');
      if (!shipOf(designOf(s)).engines) return no('engine');
      if (op.t - (s.boat.fuelAt ?? 0) < FUEL_LASTS * 0.5) return no('wait');
      if (!s.free) { if (!(s.hold.charcoal > 0)) return no('need'); take(s.hold, { charcoal: 1 }); }
      s.boat.fuelAt = round(op.t, 10);
      break;
    }
    case 'rest': {
      const p = op.pos;
      if (!Array.isArray(p) || p.length !== 3 || !p.every(num) || p.some((v) => Math.abs(v) > 62000) || !num(op.yaw)) return no('pos');
      s.rest[seat] = { pos: [round(wrapX(p[0])), round(p[1]), round(p[2])], yaw: round(op.yaw, 1000), aboard: Boolean(op.aboard) };
      break;
    }
    case 'enter': {
      // The ship or a person is in an area for the first time: its name is the chart's from now on.
      if (!Number.isInteger(op.area) || !areas()[op.area]) return no('area');
      if (s.areas[op.area]) return no('known');
      s.areas[op.area] = 1;
      break;
    }
    case 'travel': {
      // The ship goes at once to a discovered port, arrives at anchor with its sails down, nobody at the wheel.
      if (s.slip) return no('slip');
      if ((s.boat.under && s.boat.under !== seat) || (s.boat.helm && s.boat.helm !== seat)) return no('watch');
      const isl = Number.isInteger(op.port) ? islands()[op.port] : null;
      if (!isl || !portOf(s, op.port) || !s.found[op.port]) return no('port');
      if (s.dinghy.on !== 'boat') return no('dinghy');
      const head = pierHead(isl);
      if (Math.hypot(wrapDx(s.boat.x - head.x), s.boat.z - head.z) <= (isl.harbour ? PORT_REACH.harbour : PORT_REACH.jetty)) return no('same');
      const where = anchorageOf(isl, makeOf(s).draft);
      if (!where) return no('shallow');
      // Whoever is aboard goes with the ship: what they rest at moves as the ship does.
      const dx = wrapDx(where.x - s.boat.x), dz = where.z - s.boat.z;
      for (const k of SEATS) { const rest = s.rest[k]; if (rest?.aboard) { rest.pos = [round(wrapX(rest.pos[0] + dx)), rest.pos[1], round(rest.pos[2] + dz)]; } }
      Object.assign(s.boat, { x: round(wrapX(where.x)), z: round(where.z), h: round(where.h, 1000), sail: 0, helm: null, under: null });
      break;
    }
    case 'find': {
      if (!Number.isInteger(op.island) || !islands()[op.island]) return no('island');
      if (s.found[op.island]) return no('known');
      s.found[op.island] = 1;
      break;
    }
    case 'gather': {
      const node = nodeById(op.node);
      if (!node || !num(op.t)) return no('node');
      const kind = NODE_KINDS[node.kind];
      if (!isBack(node, s.gone[node.id], op.t)) return no('gone');
      if (kind.tool && !s.inv[seat][kind.tool]) return no('tool');
      const got = yieldOf(node);
      if (countIn(s.inv[seat]) + countIn(got) > CARRY) return no('full');
      give(s.inv[seat], got);
      s.gone[node.id] = round(op.t, 10);
      // What has come back is forgotten, so the list stays as long as what is missing right now.
      for (const id of Object.keys(s.gone)) { const n = nodeById(id); if (!n || isBack(n, s.gone[id], op.t)) delete s.gone[id]; }
      break;
    }
    case 'fish': {
      if (!num(op.t)) return no('t');
      if (!s.inv[seat].rod) return no('tool');
      if (op.t - s.fished[seat] < FISH_EVERY) return no('wait');
      if (countIn(s.inv[seat]) + 1 > CARRY) return no('full');
      give(s.inv[seat], { fish: 1 });
      s.fished[seat] = round(op.t, 10);
      break;
    }
    case 'craft': {
      const r = RECIPE_BY_ID[op.recipe];
      if (!r) return no('recipe');
      const n = Number.isInteger(op.n) && op.n > 0 && op.n <= 20 ? op.n : 1;
      // A galley stove is a fire: aboard, by the galley, the fire recipes are made there. The page only sends
      // `galley` from the galley, and the sea checks the sitter is aboard; it cannot check which piece of
      // furniture the cook stands by, no more than it checks where by a bench one stands.
      if (r.at && !s.stations.some((st) => st.kind === r.at) && !(r.at === 'fire' && op.galley && aboardAt(s, atOf(op)))) return no('station');
      const inv = s.inv[seat], cost = {}, out = {};
      for (const k in r.in) cost[k] = r.in[k] * n;
      for (const k in r.out) out[k] = r.out[k] * n;
      // Planks pay for wood (and charcoal too, as fuel in the kiln), but never in the recipe that makes them. In a
      // free sea making costs nothing, as rooms and ship work do; the station is still where it is made.
      if (!s.free && !has(inv, cost, r.out, r.at)) return no('need');
      // One of each tool is enough.
      for (const k in out) if (ITEMS[k].kind === 'tool' && (inv[k] || out[k] > 1)) return no('have');
      if (countIn(inv) - (s.free ? 0 : countIn(cost)) + countIn(out) > CARRY) return no('full');
      if (!s.free) take(inv, cost, r.out, r.at);
      give(inv, out);
      break;
    }
    case 'station': {
      // Put down a station one carries, or (with `id`) pick one up again.
      if (op.id != null) {
        const i = s.stations.findIndex((st) => st.id === op.id);
        if (i < 0 || s.stations[i].kind === 'fire') return no('station');
        if (s.slip?.yard === op.id) return no('slip');
        if (s.stations[i].kind === 'post') {
          // A trading post that trade has reached is a town now, and stays; one nothing came to can be taken up.
          const at = Object.keys(s.ports).find((k) => s.ports[k].post === op.id);
          if (at != null) {
            if (s.ports[at].wealth > 0 || s.cargo.some((c) => c.to === Number(at) || c.from === Number(at))) return no('town');
            delete s.ports[at];
          }
        }
        if (countIn(s.inv[seat]) + 1 > CARRY) return no('full');
        give(s.inv[seat], { [s.stations[i].kind]: 1 });
        s.stations.splice(i, 1);
        break;
      }
      if (ITEMS[op.kind]?.kind !== 'station' || (!s.free && !s.inv[seat][op.kind])) return no('need');
      const at = Array.isArray(op.at) && op.at.length === 2 && op.at.every(num) ? [wrapX(op.at[0]), op.at[1]] : null;
      if (!at || groundY(at[0], at[1]) === null) return no('ground');
      // A yard stands at the water's edge, its slip running down into water a ship floats in.
      if (op.kind === 'yard' && !yardFits(at[0], at[1], num(op.yaw) ? op.yaw : 0)) return no('water');
      // A trading post founds a settlement on its island: one an island, and none where a port already is.
      let founds = null;
      if (op.kind === 'post') { founds = islandAt(at[0], at[1]); if (founds === null || !canFound(s, founds)) return no('port'); }
      if (s.stations.length >= 60) return no('full');
      if (s.inv[seat][op.kind]) take(s.inv[seat], { [op.kind]: 1 });
      s.stations.push({ id: s.next.station++, kind: op.kind, x: round(at[0]), z: round(at[1]), yaw: round(num(op.yaw) ? op.yaw : 0, 100) });
      if (founds !== null) s.ports[founds] = { post: s.next.station - 1, wealth: 0, level: 1, stock: {}, at: null };
      break;
    }
    case 'move': {
      const from = bagOf(s, seat, op.from), to = bagOf(s, seat, op.to);
      if (!from || !to || from === to || !ITEMS[op.item]) return no('bag');
      const n = Number.isInteger(op.n) && op.n > 0 ? Math.min(op.n, from[op.item] ?? 0) : 0;
      if (!n) return no('need');
      const fits = Math.min(n, op.to === 'hold' ? holdRoom(s) : ROOM[op.to] - countIn(to));
      if (fits <= 0) return no('full');
      take(from, { [op.item]: fits }); give(to, { [op.item]: fits });
      break;
    }
    case 'give': {
      // From one's own hands into the other's: as many as they can still carry.
      const to = other(seat);
      if (!s.seats[to]) return no('alone');
      if (!ITEMS[op.item]) return no('bag');
      const n = Number.isInteger(op.n) && op.n > 0 ? Math.min(op.n, s.inv[seat][op.item] ?? 0) : 0;
      if (!n) return no('need');
      const fits = Math.min(n, CARRY - countIn(s.inv[to]));
      if (fits <= 0) return no('full');
      take(s.inv[seat], { [op.item]: fits }); give(s.inv[to], { [op.item]: fits });
      break;
    }
    case 'take': {
      // A freight off a port's board: the port loads it into the hold, to be paid for where it is delivered.
      if (!num(op.t)) return no('t');
      if (!portOf(s, op.port)) return no('port');
      const offer = offerOf(s, op.port, op.offer, op.t);
      if (!offer) return no('offer');
      if (!atPort(s, op.port)) return no('far');
      if (s.cargo.length >= MAX_CARGO) return no('many');
      if (offer.n > holdRoom(s)) return no('full');
      s.cargo.push({ id: offer.id, from: offer.from, to: offer.to, item: offer.item, n: offer.n, pay: offer.pay });
      s.taken[offer.id] = 1;
      // Boards long turned are forgotten.
      const e = Math.floor(op.t / BOARD_EVERY);
      for (const k of Object.keys(s.taken)) if (Number(k.split('.')[1]) < e - 1) delete s.taken[k];
      break;
    }
    case 'deliver': {
      // The freight reaches its port: the purse is paid, the port is the richer for it, and the two ports are a
      // delivery nearer to being a route.
      if (!num(op.t)) return no('t');
      const i = s.cargo.findIndex((c) => c.id === op.id);
      if (i < 0) return no('cargo');
      const c = s.cargo[i], dest = portOf(s, c.to);
      if (!dest) return no('port');
      if (!atPort(s, c.to)) return no('far');
      s.cargo.splice(i, 1);
      s.coins += c.pay;
      const d = settle(s, c.to, op.t), worth = c.n * VALUE[c.item], from = portOf(s, c.from);
      if (from) settle(s, c.from, op.t);
      s.routes[routeKey(c.from, c.to)] = (s.routes[routeKey(c.from, c.to)] ?? 0) + 1;
      const g = goodsOf(dest, d.level), wanted = g.wants.includes(c.item);
      if (wanted || g.makes.includes(c.item)) d.stock[c.item] = Math.min(capOf(d.level), round((d.stock[c.item] ?? 0) + c.n, 10));
      enrich(s, c.to, worth * (wanted ? 1.5 : 1));
      if (from) enrich(s, c.from, worth * 0.25);
      break;
    }
    case 'drop': {
      // A freight given up: it goes over the side of the books, and that offer does not come back.
      const i = s.cargo.findIndex((c) => c.id === op.id);
      if (i < 0) return no('cargo');
      s.cargo.splice(i, 1);
      break;
    }
    case 'buy':
    case 'sell': {
      // Trade at a port, into or out of the hold (the boat lying there) or one's own bag: a port sells what it
      // makes and buys what it wants, dearer the barer its shelves.
      if (!num(op.t)) return no('t');
      const port = portOf(s, op.port);
      if (!port) return no('port');
      const hold = op.bag === 'hold', bag = hold ? s.hold : s.inv[seat], n = op.n, item = op.item;
      if (hold && !atPort(s, op.port)) return no('far');
      const d = settle(s, op.port, op.t), q = quote(port, d.level, d.stock[item] ?? 0, op.k, item, n);
      if (q.error) return no(q.error);
      if (op.k === 'buy') {
        if (s.coins < q.coins) return no('coins');
        if (n > (hold ? holdRoom(s) : CARRY - countIn(bag))) return no('full');
        s.coins -= q.coins; give(bag, { [item]: n });
        d.stock[item] = round(d.stock[item] - n, 10);
        enrich(s, op.port, q.coins * 0.25);
      } else {
        if ((bag[item] ?? 0) < n) return no('need');
        take(bag, { [item]: n }); s.coins += q.coins;
        d.stock[item] = round(d.stock[item] + n, 10);
        enrich(s, op.port, q.coins);
      }
      break;
    }
    case 'mode': s.free = Boolean(op.free); break;
    default: {
      const more = MORE_OPS[op.k];
      if (!more) return no('op');
      const error = more(s, seat, op);
      if (error) return no(error);
    }
  }
  s.rev++;
  return { ok: true, state: s };
}

/** Where a seat starts when it comes back: where it rested, if that is still ground or the boat. */
export function restOf(state, seat) {
  useSea(state.seed);
  const r = state.rest[seat];
  if (!r) return null;
  return r.aboard || groundY(r.pos[0], r.pos[2]) !== null ? r : null;
}

/** A stored sea read back and brought to this version, or null. */
export function readIsland(d) {
  const s = readOld(d);
  if (!s) return null;
  if (s.v === VERSION && d.v === VERSION) {
    // Even a sea of this version may lack a module added since it was stored: the modules add what it lacks,
    // and nothing else changes (the upgrades only fill what is missing).
    const u = s === d ? structuredClone(s) : s;
    useSea(u.seed);
    for (const m of MORE) m.upgrade(u);
    return u;
  }
  // Whatever version it came from, the modules add what it lacks.
  const u = s === d ? structuredClone(s) : s;
  useSea(u.seed);
  for (const m of MORE) m.upgrade(u);
  u.v = VERSION;
  return u;
}
function readOld(d) {
  if (!d || typeof d.id !== 'string' || !d.seats || !d.built || !d.boat) return null;
  if (d.v === VERSION || d.v === 9) return d.inv && d.stations && d.dinghy && d.ports && d.cargo && d.areas ? d : null;
  // A sea from before the globe: it gains the chart's areas (the home waters and whatever its found islands look out on).
  if (d.v === 8) return d.inv && d.stations && d.dinghy && d.ports && d.cargo ? withAreas(structuredClone(d)) : null;
  // A sea from before every ship had an engine: the ship that was built, and the one on the slip, gain theirs.
  if (d.v === 7) return d.inv && d.stations && d.dinghy && d.ports && d.cargo ? withYard(structuredClone(d)) : null;
  // A sea from before the home island had its yard gains it, and the two arrive beside it next time.
  if (d.v === 6) return d.inv && d.stations && d.dinghy && d.ports && d.cargo ? withYard(structuredClone(d)) : null;
  // A sea from before there were ports gains a purse and empty books; nothing else of it changes.
  if (d.v === 5) { if (!(d.inv && d.stations && d.dinghy)) return null; const s = { ...structuredClone(d), ...trading() }; if (s.slip === undefined) s.slip = null; if (s.boat.design === undefined) s.boat.design = null; return withYard(s); }
  if (d.v !== 3 && d.v !== 4) return null;
  // A sea of an earlier day is brought forward: it gains what it lacked, and what the new sea bottom put under
  // water or out of reach is set right, nothing built on good ground being touched.
  const s = structuredClone(d);
  if (d.v === 3) {
    Object.assign(s, things());
    for (const seat of SEATS) if (s.seats[seat]) give(s.inv[seat], START);
  }
  useSea(s.seed);
  if (s.boat.under === undefined) s.boat.under = null;
  s.dinghy = { on: 'boat', x: 0, z: 0, h: 0, oars: null };
  for (const key of Object.keys(s.built)) { const [gx, , gz] = cellOf(key); if (!buildable(gx, gz)) delete s.built[key]; }
  prune(s.built);
  // A station left where there is no dry ground any more goes to the stash by the home fire.
  s.stations = s.stations.filter((st) => { if (st.kind === 'fire' || groundY(st.x, st.z) !== null) return true; give(s.stash, { [st.kind]: 1 }); return false; });
  if (!afloat(s.boat.x, s.boat.z)) { const m = mooringOf(islands()[0]); s.boat.x = round(m.x); s.boat.z = round(m.z); s.boat.h = round(m.h, 1000); }
  s.boat.helm = null; s.boat.under = null; s.boat.sail = 0;
  for (const id of Object.keys(s.found)) if (!islands()[id]) delete s.found[id];
  for (const id of Object.keys(s.gone)) delete s.gone[id];
  if (s.slip === undefined) s.slip = null;
  if (s.boat.design === undefined) s.boat.design = null;
  Object.assign(s, trading());
  return withYard(s);
}
/** A sea of version 8 brought to 9: it has the home area and the areas its found islands give. Nothing else of it changes. */
function withAreas(s) {
  useSea(s.seed);
  s.areas = { 0: 1 };
  for (const id of Object.keys(s.found)) { const isl = islands()[id]; if (isl?.area != null) s.areas[isl.area] = 1; }
  s.v = VERSION;
  return s;
}
/** Brings a sea to this version: the yard by the home pier, if none stands there, and both arriving beside it. */
function withYard(s) {
  if (!s.stations.some((st) => st.kind === 'yard' && Math.hypot(st.x - HOME_YARD.x, st.z - HOME_YARD.z) < 30)) s.stations.push({ id: s.next.station++, kind: 'yard', ...HOME_YARD });
  s.rest = { a: null, b: null };
  if (s.boat.design) s.boat.design = withEngine(s.boat.design);
  if (s.slip?.design) s.slip.design = withEngine(s.slip.design);
  return withAreas(s);
}
export { other };
