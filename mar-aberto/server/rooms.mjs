// The islands a server keeps, with no word about sockets or disks: who sits where, what each may do, what the
// other is told. A transport (server.mjs here; any other later) gives each connection a `send` and feeds it
// the messages; a store gives `load(id)` and `save(id, record)`. The rules are the game's own file.
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { createIsland, apply, readIsland, seedOf, SEATS } from '../src/world/rules.js';
import { useSea, wrapDx } from '../src/world/island.js';
import * as fight from '../src/world/fight.js';
import { shipOf, STARTER } from '../src/world/ship.js';
import { makeGlobe } from '../src/world/globe.js';

export const PROTOCOL = 1;
/** A globe whose text is longer than this goes to the page gzipped (base64 in the message). */
export const GLOBE_PLAIN = 100000;
/** The globe as the message carries it: itself when it is small, else { z: 'gzip', b64 } (the page undoes it with DecompressionStream). */
export function packGlobe(globe) {
  const text = JSON.stringify(globe);
  return text.length <= GLOBE_PLAIN ? globe : { z: 'gzip', b64: gzipSync(text).toString('base64') };
}
const ID = /^[a-z0-9]{8,24}$/, KEY = /^[a-z0-9]{16,48}$/;
const EMOTES = new Set(['wave', 'point', 'heart']);
const MAX_CONNECTIONS = 6;
/** Messages a connection may send in a second, by kind, before the rest of that second is dropped. */
const RATE = { op: 40, p: 30, e: 4, b: 30, f: 30 };
/** The ops of the fighting module: the server stamps their clock and where things are, and overwrites what the page sent. */
const FIGHT_OPS = new Set(Object.keys(fight.OPS));
/** Longest pose a page may send (x, y, z, yaw, pitch, flags, hand, mode, roll, tilt), the modes it may name, and how long a pose or a foe's place stays good (ms). */
const POSE_LEN = 10, POSE_MODES = 8, FRESH = 15000, FOE_FRESH = 2500;
/** Metres by which a person must be nearer a foe than the one who keeps it, to take it over. */
const HAND_OVER = 60;
const clock = () => Math.round(Date.now() / 100) / 10;

const digest = (key) => createHash('sha256').update(key).digest('hex');
const other = (seat) => (seat === 'a' ? 'b' : 'a');

/**
 * `load(id)` → the stored record or null; `save(id, record)`; `loadGlobe(id)` / `saveGlobe(id, globe)` keep a sea's
 * globe beside it (made on the server once, from the sea's seed, the first time the sea is opened); `allowNew(from)` →
 * false to refuse a new island (too many from one place). A record is { state, keys: { a, b }, last: { a, b } }: the island, the digest of
 * each seat's key, and the number of the last thing each seat did (so a thing sent twice is done once).
 */
export function createRooms({ load, save, loadGlobe = async () => null, saveGlobe = async () => {}, allowNew = () => true, log = () => {} }) {
  const rooms = new Map();   // id → { record, conns: Set }

  const readableSeed = (stored) => Boolean(stored?.state && typeof stored.state.id === 'string');
  /** Names the room's sea (and its globe) before the rules decide anything about it. */
  const use = (room) => useSea(room.record.state.seed, room.globe);

  async function roomOf(id, from) {
    const open = rooms.get(id);
    if (open) return open;
    const stored = await load(id);
    if (!(stored && readableSeed(stored))) { if (!allowNew(from)) return null; }
    // The sea's world beyond the home waters: kept beside it, made the first time it is opened, never again.
    const seed = Number.isInteger(stored?.state?.seed) ? stored.state.seed : seedOf(id);
    let globe = await loadGlobe(id);
    if (!globe || globe.seed !== seed) { globe = makeGlobe(seed); await saveGlobe(id, globe); log('globe', id, globe.islands.length, 'lands'); }
    useSea(seed, globe);
    const state = readIsland(stored?.state);
    let room;
    if (state) room = { record: { state, keys: { a: null, b: null, ...stored.keys }, last: { a: 0, b: 0, ...stored.last } }, conns: new Set() };
    else {
      room = { record: { state: createIsland(id), keys: { a: null, b: null }, last: { a: 0, b: 0 } }, conns: new Set() };
      log('island', id, 'new');
    }
    room.globe = globe; room.packed = packGlobe(globe);
    room.pose = {}; room.foesLive = new Map(); room.keepers = new Map();
    // Two connections may have asked at once: the first room made is the room.
    if (rooms.has(id)) return rooms.get(id);
    rooms.set(id, room);
    return room;
  }
  const seated = (room, seat) => [...room.conns].some((c) => c.seat === seat);
  const tell = (room, seat, msg) => { for (const c of room.conns) if (c.seat === seat) c.send(msg); };
  const tellAll = (room, msg) => { for (const c of room.conns) c.send(msg); };

  // ---- where the two are, for the fighting ops ----
  /** Where a seat stands in the world, [x, z], from its last pose; null when it is not known (or is stale). */
  function worldOf(room, seat) {
    const p = room.pose[seat];
    if (!p || Date.now() - p.at > FRESH) return null;
    const d = p.d, flags = d[5] | 0, st = room.record.state;
    if (flags & 16) {
      const b = flags & 2048 ? (room.liveD ?? [st.dinghy.x, st.dinghy.z]) : (room.live ?? [st.boat.x, st.boat.z]);
      return [b[0], b[1]];
    }
    return [d[0], d[2]];
  }
  /** Metres between the two people (from the ship's middle when only one is aboard), or null. */
  function nearOf(room) {
    const A = room.pose.a, B = room.pose.b;
    if (!A || !B || Date.now() - A.at > FRESH || Date.now() - B.at > FRESH) return null;
    const fa = A.d[5] | 0, fb = B.d[5] | 0;
    if ((fa & 16) && (fb & 16) && (fa & 2048) === (fb & 2048)) return Math.hypot(A.d[0] - B.d[0], A.d[2] - B.d[2]);
    const wa = worldOf(room, 'a'), wb = worldOf(room, 'b');
    if (!wa || !wb) return null;
    const apart = Math.hypot(wrapDx(wa[0] - wb[0]), wa[1] - wb[1]);
    return (fa & 16) !== (fb & 16) ? Math.max(0, apart - shipOf(room.record.state.boat.design ?? STARTER).length / 2) : apart;
  }
  /** What the page said about where things are is thrown away; the server's own knowledge takes its place. */
  function stamp(room, seat, op) {
    const st = room.record.state, b = st.boat;
    delete op.at; delete op.live; delete op.near;
    op.t = clock();
    op.live = room.live ? [room.live[0], room.live[1], room.live[2] ?? b.h] : [b.x, b.z, b.h];
    const at = op.k === 'hurt' && op.who === 'hull' ? op.live.slice(0, 2) : worldOf(room, op.k === 'hurt' && (op.who === 'a' || op.who === 'b') ? op.who : seat);
    if (at) op.at = at;
    const near = nearOf(room);
    if (near !== null) op.near = Math.round(near * 10) / 10;
  }
  /** An op the server does itself (a tow that is over, a person coming to), told to both like any other. */
  async function commit(room, seat, op, id) {
    use(room);
    const r = apply(room.record.state, seat, op);
    if (!r.ok) return false;
    room.record.state = r.state;
    await save(id, room.record);
    tellAll(room, { t: 'did', by: seat, n: room.record.last[seat], op, rev: r.state.rev });
    return true;
  }
  /** What the clock has made due: a tow that is over, a person who is down for long enough to come to alone. */
  async function due(room, id) {
    for (let guard = 0; guard < 4; guard++) {
      const st = room.record.state, now = clock();
      if (st.tow && now >= st.tow.t1) { if (await commit(room, st.tow.by, { k: 'arrive', t: now }, id)) continue; }
      let did = false;
      for (const seat of SEATS) {
        if (st.down?.[seat] && now - st.down[seat].t >= fight.WAKE) {
          const at = worldOf(room, seat), op = { k: 'wake', t: now, ...(at ? { at } : {}) };
          if (await commit(room, seat, op, id)) did = true;
        }
      }
      if (!did) break;
    }
  }

  /** The foes whose place is known and fresh: [[id, x, z, h, mode, u, keeper]…]. */
  const liveFoes = (room) => [...room.foesLive].filter(([, f]) => Date.now() - f.at < FOE_FRESH).map(([k, f]) => [k, f.x, f.z, f.h, f.m, f.u, f.by]);

  /** A new connection. `send(object)` reaches it, `close()` drops it, `from` says where it comes from. */
  function connect({ send, close, from = '' }) {
    const conn = { send, seat: null };
    let room = null, id = null, greeted = false;
    let second = 0, counts = {};
    const within = (kind) => {
      const now = Math.floor(Date.now() / 1000);
      if (now !== second) { second = now; counts = {}; }
      counts[kind] = (counts[kind] ?? 0) + 1;
      return counts[kind] <= RATE[kind];
    };

    async function hello(m) {
      if (greeted) return;
      greeted = true;
      if (m.v !== PROTOCOL || !ID.test(m.island ?? '') || !KEY.test(m.key ?? '')) { send({ t: 'error', error: 'hello' }); return close(); }
      const r = await roomOf(m.island, from);
      if (!r) { send({ t: 'error', error: 'busy' }); return close(); }
      const { record } = r;
      const d = digest(m.key);
      let seat = SEATS.find((s) => record.keys[s] === d);
      if (!seat) {
        seat = SEATS.find((s) => !record.keys[s]);
        if (!seat) { send({ t: 'full' }); return close(); }
        record.keys[seat] = d;
        use(r);
        const joined = apply(record.state, seat, { k: 'join' });
        if (joined.ok) {
          record.state = joined.state;
          // Whoever is already there is told, so their sea stays in step.
          tellAll(r, { t: 'did', by: seat, n: 0, op: { k: 'join' }, rev: record.state.rev });
        }
        await save(m.island, record);
        log('island', m.island, 'seat', seat);
      }
      if (r.conns.size >= MAX_CONNECTIONS) { send({ t: 'error', error: 'busy' }); return close(); }
      room = r; id = m.island; conn.seat = seat;
      if (!room.timer) { const mine = room; room.timer = setInterval(() => { due(mine, m.island).catch(() => {}); }, 2000); room.timer.unref?.(); }
      const wasThere = seated(room, seat);
      room.conns.add(conn);
      // `now` lets both run the same clock (the wind, the lifts); `boat` is where the boat is while someone sails it.
      send({ t: 'welcome', seat, state: record.state, globe: room.packed, peer: seated(room, other(seat)), now: Date.now(), boat: room.live ?? null, dinghy: room.liveD ?? null, foes: liveFoes(room), keepers: [...room.keepers].map(([k, v]) => [k, v.seat]) });
      await due(room, m.island);
      if (!wasThere) tell(room, other(seat), { t: 'peer', on: true });
    }

    async function message(text) {
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m.t !== 'string') return;
      if (m.t === 'hello') return hello(m);
      if (m.t === 'ping') return send({ t: 'pong' });
      if (!room) return;
      // Asked by someone who lost step: the island whole.
      if (m.t === 'sync') { if (within('e')) send({ t: 'state', state: room.record.state, by: null, n: 0 }); return; }
      const { record } = room, seat = conn.seat;
      if (m.t === 'op') {
        if (!within('op') || !Number.isSafeInteger(m.n)) return;
        // Sent again after a drop: it was done already, and the island as it is answers it.
        if (m.n <= record.last[seat]) return send({ t: 'state', state: record.state, by: seat, n: record.last[seat] });
        // What depends on the time is decided on the server's clock, the same one both people are given.
        if (m.op && typeof m.op === 'object' && 't' in m.op) m.op.t = clock();
        use(room);
        if (m.op && typeof m.op === 'object' && FIGHT_OPS.has(m.op.k)) stamp(room, seat, m.op);
        const r = apply(record.state, seat, m.op);
        record.last[seat] = m.n;
        if (!r.ok) { await save(id, record); return send({ t: 'no', n: m.n, error: r.error, state: record.state }); }
        record.state = r.state;
        if (m.op?.k === 'anchor' || (m.op?.k === 'helm' && !m.op.on && m.op.at)) room.live = null;
        if (m.op?.k === 'stow' || (m.op?.k === 'oars' && !m.op.on)) room.liveD = null;
        await save(id, record);
        // Everyone runs the same rules: the thing done is enough for each to reach the same island.
        tellAll(room, { t: 'did', by: seat, n: m.n, op: m.op, rev: record.state.rev });
        await due(room, id);
      } else if (m.t === 'p') {
        if (!within('p') || !Array.isArray(m.d) || m.d.length > POSE_LEN || !m.d.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
        // The pack's mode (walking, swimming, balloon, glide, down) and two angles ride behind the old seven numbers.
        if (m.d.length > 7 && !(Number.isInteger(m.d[7]) && m.d[7] >= 0 && m.d[7] < POSE_MODES && m.d.slice(8).every((v) => Math.abs(v) < 10))) return;
        room.pose[seat] = { d: m.d, at: Date.now() };
        tell(room, other(seat), { t: 'p', s: seat, d: m.d });
      } else if (m.t === 'f') {
        foeMessage(m, seat);
      } else if (m.t === 'b') {
        // The boat as the one at the helm sails it: kept for whoever arrives, passed to the other.
        // Only the watch moves the boat, and only whoever rows moves the dinghy (`v: 'd'`).
        const boat = record.state.boat, dinghy = m.v === 'd';
        if (!within('b') || (dinghy ? record.state.dinghy?.oars : (boat?.under ?? boat?.helm)) !== seat) return;
        if (!Array.isArray(m.d) || m.d.length > 16 || !m.d.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
        if (dinghy) { room.liveD = m.d; tell(room, other(seat), { t: 'b', v: 'd', s: seat, d: m.d }); return; }
        room.live = m.d;
        tell(room, other(seat), { t: 'b', s: seat, d: m.d });
      } else if (m.t === 'e') {
        if (!within('e') || !EMOTES.has(m.k)) return;
        tell(room, other(seat), { t: 'e', s: seat, k: m.k });
      }
    }

    /** A foe's place as the page that keeps it runs it: kept for whoever arrives, passed to the other; bounded by where the foe can be. */
    function foeMessage(m, seat) {
      if (!within('f') || !Array.isArray(m.f) || m.f.length > 6) return;
      const now = Date.now(), t = clock(), good = [], st = room.record.state;
      use(room);
      for (const e of m.f) {
        if (!Array.isArray(e) || e.length < 5 || e.length > 8 || typeof e[0] !== 'string' || !e.slice(1).every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
        const [fid, x, z, h, mode, u = 0] = e;
        if (!(Number.isInteger(mode) && mode >= 0 && mode < 8)) continue;
        const foe = fight.foeById(st, fid, t);
        if (!foe || !foe.alive || Math.abs(z) > 12000 || fight.inHome(x, z) || Math.hypot(wrapDx(x - foe.x), z - foe.z) > foe.slack + 40) continue;
        const prev = room.foesLive.get(fid), dt = prev ? (now - prev.at) / 1000 : 0;
        // It cannot be carried faster than a foe moves.
        if (prev && prev.by === seat && dt > 0 && dt < 3 && Math.hypot(wrapDx(x - prev.x), z - prev.z) > (foe.speed * 2.5 + 8) * Math.max(dt, 0.2)) continue;
        // One page keeps each foe: the first to send, then the nearer of the two once it is clearly nearer.
        const keeper = room.keepers.get(fid), live = keeper && now - keeper.at < FOE_FRESH && seated(room, keeper.seat);
        const here = (s) => { const w = worldOf(room, s); return w ? Math.hypot(wrapDx(w[0] - x), w[1] - z) : Infinity; };
        if (live && keeper.seat !== seat) {
          if (!(here(seat) + HAND_OVER < here(keeper.seat))) continue;
          room.keepers.set(fid, { seat, at: now });
          tellAll(room, { t: 'fk', id: fid, by: seat, at: prev ? [prev.x, prev.z, prev.h, prev.m] : [x, z, h, mode] });
        } else if (!live) {
          room.keepers.set(fid, { seat, at: now });
          tellAll(room, { t: 'fk', id: fid, by: seat, at: prev ? [prev.x, prev.z, prev.h, prev.m] : [x, z, h, mode] });
        } else room.keepers.get(fid).at = now;
        room.foesLive.set(fid, { x, z, h, m: mode, u, by: seat, at: now });
        good.push([fid, x, z, h, mode, u]);
      }
      // Whatever is long unheard of is forgotten.
      if (room.foesLive.size > 40) for (const [k, f] of room.foesLive) if (now - f.at > 30000) { room.foesLive.delete(k); room.keepers.delete(k); }
      if (good.length) tell(room, other(seat), { t: 'f', s: seat, f: good });
    }

    function closed() {
      if (!room) return;
      room.conns.delete(conn);
      const gone = !seated(room, conn.seat);
      // A foe its page kept is let go, so the other can take it up where it was.
      if (gone) for (const [fid, k] of room.keepers) if (k.seat === conn.seat) { room.keepers.delete(fid); tell(room, other(conn.seat), { t: 'fk', id: fid, by: null }); }
      if (gone) tell(room, other(conn.seat), { t: 'peer', on: false });
      // Whoever leaves while the boat is theirs to sail drops its anchor: it stays where it was last seen.
      const { record } = room;
      const mine = record.state.boat && (record.state.boat.under === conn.seat || record.state.boat.helm === conn.seat);
      if (gone && mine) {
        const d = room.live, at = d ? { x: d[0], z: d[1], h: d[2] } : null;
        use(room);
        const r = apply(record.state, conn.seat, { k: 'anchor', at });
        if (r.ok) {
          record.state = r.state; room.live = null;
          save(id, record);
          tellAll(room, { t: 'did', by: conn.seat, n: record.last[conn.seat], op: { k: 'anchor', at }, rev: record.state.rev });
        }
      }
      // Whoever leaves with the oars in hand ships them: the dinghy stays where it was last seen.
      if (gone && room.record.state.dinghy?.oars === conn.seat) {
        const d = room.liveD, at = d ? { x: d[0], z: d[1], h: d[2] } : null;
        use(room);
        const r = apply(room.record.state, conn.seat, { k: 'oars', on: false, at });
        if (r.ok) {
          room.record.state = r.state; room.liveD = null;
          save(id, room.record);
          tellAll(room, { t: 'did', by: conn.seat, n: room.record.last[conn.seat], op: { k: 'oars', on: false, at }, rev: r.state.rev });
        }
      }
      // An island nobody is on leaves the memory; it stays in the store.
      if (!room.conns.size) { clearInterval(room.timer); rooms.delete(id); }
      room = null;
    }
    return { message, closed };
  }
  return { connect, get size() { return rooms.size; } };
}
