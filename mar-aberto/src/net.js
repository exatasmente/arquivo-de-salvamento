// The island two people share, as this browser sees it. Online, the island lives in a small server that keeps
// it for whoever comes next and passes each person's steps to the other; what one does is applied here at once
// with the island's own rules (world/rules.js) and confirmed by the server, which runs the same rules. A
// connection that drops comes back by itself, and what was done meanwhile is sent again. Local, the island
// lives in this browser and one person may sit on both sides.
import { createIsland, apply, readIsland } from './world/rules.js';
import { useSea, globeOf } from './world/island.js';

const KEPT = 'mar-aberto.sea.v1';
const QUEUE = 'mar-aberto.queue.v1';
const LOCAL = 'mar-aberto.local.v1';
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
const ID = /^[a-z0-9]{8,24}$/, KEY = /^[a-z0-9]{16,48}$/;
const PROTOCOL = 1;

const store = () => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
const read = (k) => { try { return JSON.parse(store()?.getItem(k) ?? 'null'); } catch { return null; } };
const write = (k, v) => { try { store()?.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

function random(n) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  let s = '';
  for (const v of b) s += LETTERS[v % LETTERS.length];
  return s;
}
const keep = (island) => { write(KEPT, island); return island; };

/** A fresh island and this browser's key to it, kept here. */
export const newIsland = () => keep({ id: random(10), key: random(24) });

/** This browser's key for an island someone invited it to (the one it already has, when it is the same island). */
export function joinIsland(id) {
  if (!ID.test(id ?? '')) return null;
  const kept = read(KEPT);
  return kept && kept.id === id && KEY.test(kept.key ?? '') ? kept : keep({ id, key: random(24) });
}

/**
 * The island this page was opened on: `#id` (an invitation), `#id.key` (this same seat, brought from another
 * device), or the island this browser kept. The key leaves the address bar, so a copied address never carries it.
 */
export function islandFromLocation(loc = typeof location !== 'undefined' ? location : null) {
  const [id, key] = (loc?.hash ?? '').replace(/^#/, '').split('.');
  let island = null;
  if (ID.test(id ?? '')) island = KEY.test(key ?? '') ? keep({ id, key }) : joinIsland(id);
  else { const kept = read(KEPT); if (kept && ID.test(kept.id ?? '') && KEY.test(kept.key ?? '')) island = kept; }
  if (island && key && typeof history !== 'undefined') { try { history.replaceState(null, '', `${loc.pathname}${loc.search}#${island.id}`); } catch { /* the address stays */ } }
  return island;
}

/** Forgets the island this browser kept (the island itself stays where it lives). */
export const forgetIsland = () => { try { store()?.removeItem(KEPT); } catch { /* nothing kept */ } };

/** Where the island's server answers: `?server=wss://…`, or `ws` beside this page. */
export function serverUrl(loc = location) {
  const given = new URLSearchParams(loc.search).get('server');
  if (given && /^wss?:\/\//.test(given)) return given;
  const u = new URL('ws', loc.href.split(/[?#]/)[0]);
  u.protocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
  return u.href;
}

const pageUrl = (hash) => `${location.origin}${location.pathname}${location.search}#${hash}`;
const nothing = () => {};

/** The globe as the server sent it: the object itself, or `{ z: 'gzip', b64 }` that this undoes with the browser's own streams. */
export async function unpackGlobe(g) {
  if (!g || g.z !== 'gzip') return g ?? null;
  const bin = atob(g.b64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const text = await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  return JSON.parse(text);
}

/**
 * Opens an island. `local`: it lives in this browser, with no server. Callbacks: onState(state, { why }) with
 * why 'welcome' | 'mine' | 'theirs' | 'refused'; onPresence(seat, d) and onEmote(seat, kind) for the other seat;
 * onPeer(online); onStatus('connecting' | 'online' | 'offline' | 'full' | 'local'); onGlobe(globe) with the world beyond the
 * home waters (the server's, or in a local game the one made here), just before the first onState of a welcome: the
 * sea's rules have it installed already (`useSea(seed, globe)`), the page only draws on it.
 * Foes (world/foes.js): the page that keeps a foe (the server says which: onKeeper(id, seat), net.keeper(id)) runs its
 * movement and sends net.foes([[id, x, z, h, mode, speed]…]); the other gets onFoe(seat, list) with the same entries.
 * A pose (net.presence) is up to ten numbers: x, y, z, yaw, pitch, flags, hand, mode (0 walking, 1 swimming, 2 balloon,
 * 3 glide, 4 down), roll, tilt; the last three may be left out (an old page sends seven).
 */
export function openIsland({ id, key, local = false, server, onState = nothing, onPresence = nothing, onPeer = nothing, onEmote = nothing, onStatus = nothing, onBoat = nothing, onDinghy = nothing, onGlobe = nothing, onFoe = nothing, onKeeper = nothing, WebSocketImpl } = {}) {
  return local ? openLocal({ onState, onStatus, onGlobe }) : openOnline({ id, key, server, onState, onPresence, onPeer, onEmote, onStatus, onBoat, onDinghy, onGlobe, onFoe, onKeeper, WebSocketImpl });
}

function openLocal({ onState, onStatus, onGlobe }) {
  const kept = read(LOCAL);
  let state = readIsland(kept?.state) ?? createIsland('local');
  let seat = kept?.seat === 'b' ? 'b' : 'a';
  const save = () => write(LOCAL, { state, seat });
  for (const s of ['a', 'b']) if (!state.seats[s]) state = apply(state, s, { k: 'join' }).state;
  save();
  queueMicrotask(() => { onStatus('local'); useSea(state.seed); onGlobe(globeOf()); onState(state, { why: 'welcome' }); });
  return {
    mode: 'local',
    get seat() { return seat; },
    get state() { return state; },
    get peer() { return false; },
    get status() { return 'local'; },
    send(op) {
      const r = apply(state, seat, op);
      if (!r.ok) return r;
      state = r.state; save();
      onState(state, { why: 'mine' });
      return { ok: true };
    },
    presence() {},
    emote() {},
    foes() {},
    keeper: () => seat,
    boat() {},
    dinghy() {},
    /** The sea's clock, in seconds: here, this device's own. */
    clock: () => Date.now() / 1000,
    inviteLink: () => null,
    myLink: () => null,
    swapSeat() { seat = seat === 'a' ? 'b' : 'a'; save(); onState(state, { why: 'welcome' }); return seat; },
    /** Starts the local island over. */
    reset() { state = createIsland('local'); for (const s of ['a', 'b']) state = apply(state, s, { k: 'join' }).state; save(); onState(state, { why: 'welcome' }); },
    close() {},
  };
}

function openOnline({ id, key, server, onState, onPresence, onPeer, onEmote, onStatus, onBoat, onDinghy, onGlobe, onFoe, onKeeper, WebSocketImpl }) {
  const WS = WebSocketImpl ?? WebSocket;
  const url = server ?? serverUrl();
  let ws = null, seat = null, base = null, view = null, peer = false, status = 'connecting', closed = false;
  let chain = Promise.resolve();
  let retry = 0, timer = null, beat = null, lastSent = 0, lastPose = '', quiet = 0, ahead = 0, boatSent = 0, dinghySent = 0, foeSent = 0;
  // Who keeps each live foe (the server decides): id → seat.
  const keepers = new Map();
  // What this seat did and the server has not confirmed yet, kept across a reload: [{ n, op }].
  const kept = read(QUEUE);
  let pending = kept && kept.id === id && Array.isArray(kept.ops) ? kept.ops : [];
  let n = Math.max(Date.now(), ...pending.map((p) => p.n + 1));
  const saveQueue = () => write(QUEUE, { id, ops: pending });

  const setStatus = (s) => { if (s !== status) { status = s; onStatus(s); } };
  /** The server's island with what is still unconfirmed applied on top; an op that no longer fits is dropped. */
  function rebuild() {
    let s = base;
    const still = [];
    for (const p of pending) { const r = apply(s, seat, p.op); if (r.ok) { s = r.state; still.push(p); } }
    if (still.length !== pending.length) { pending = still; saveQueue(); }
    view = s;
  }
  const post = (m) => { if (ws && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; };

  function connect() {
    if (closed) return;
    setStatus(base ? 'offline' : 'connecting');
    try { ws = new WS(url); } catch { return again(); }
    const mine = ws;
    mine.onopen = () => post({ t: 'hello', v: PROTOCOL, island: id, key });
    // One message at a time, in the order they came (a welcome waits for its globe to be undone).
    mine.onmessage = (e) => { if (mine === ws) chain = chain.then(() => (mine === ws ? message(e.data) : null)).catch(() => {}); };
    mine.onclose = () => { if (mine === ws) { ws = null; clearInterval(beat); if (peer) { peer = false; onPeer(false); } if (status !== 'full') again(); } };
    mine.onerror = () => { try { mine.close(); } catch { /* already closed */ } };
  }
  function again() {
    if (closed) return;
    setStatus('offline');
    clearTimeout(timer);
    timer = setTimeout(connect, Math.min(8000, 800 * 2 ** retry++));
  }
  async function message(raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    switch (m.t) {
      case 'welcome': {
        retry = 0;
        // The world beyond the home waters, as the server made it: the sea's rules take it before anything is applied.
        let globe = null;
        try { globe = await unpackGlobe(m.globe); } catch { globe = null; }
        if (globe) useSea(m.state.seed, globe); else useSea(m.state.seed);
        if (mine_is_stale()) break;
        seat = m.seat; base = m.state; rebuild();
        if (typeof m.now === 'number') ahead = m.now - Date.now();
        setStatus('online');
        if (peer !== Boolean(m.peer)) { peer = Boolean(m.peer); onPeer(peer); }
        onGlobe(globeOf());
        onState(view, { why: 'welcome' });
        if (Array.isArray(m.boat)) onBoat(null, m.boat);
        if (Array.isArray(m.dinghy)) onDinghy(null, m.dinghy);
        keepers.clear();
        for (const [fid, by] of Array.isArray(m.keepers) ? m.keepers : []) keepers.set(fid, by);
        if (Array.isArray(m.foes) && m.foes.length) onFoe(null, m.foes.map((e) => e.slice(0, 6)));
        for (const p of pending) post({ t: 'op', n: p.n, op: p.op });
        clearInterval(beat);
        beat = setInterval(() => post({ t: 'ping' }), 20000);
        break;
      }
      case 'did': {
        // The server tells what was done, not the island: the same rules here give the same island. Out of
        // step (a thing missed), ask for the island whole.
        // The server did it: whatever happens next, it is no longer something of mine waiting to be confirmed.
        if (m.by === seat) pending = pending.filter((p) => p.n > m.n);
        const r = base && base.rev + 1 === m.rev ? apply(base, m.by, m.op) : null;
        if (!r || !r.ok) { saveQueue(); post({ t: 'sync' }); break; }
        base = r.state;
        saveQueue(); rebuild();
        onState(view, { why: m.by === seat ? 'mine' : 'theirs' });
        break;
      }
      case 'state': {
        base = m.state;
        if (m.by === seat) pending = pending.filter((p) => p.n > m.n);
        saveQueue(); rebuild();
        onState(view, { why: m.by === seat ? 'mine' : m.by ? 'theirs' : 'welcome' });
        break;
      }
      case 'no': {
        pending = pending.filter((p) => p.n !== m.n);
        if (m.state) base = m.state;
        saveQueue(); rebuild();
        onState(view, { why: 'refused', error: m.error });
        break;
      }
      case 'p': if (m.s !== seat) onPresence(m.s, m.d); break;
      case 'e': if (m.s !== seat) onEmote(m.s, m.k); break;
      case 'b': if (m.s !== seat) (m.v === 'd' ? onDinghy : onBoat)(m.s, m.d); break;
      case 'f': if (m.s !== seat && Array.isArray(m.f)) onFoe(m.s, m.f); break;
      case 'fk': if (m.by) keepers.set(m.id, m.by); else keepers.delete(m.id); onKeeper(m.id, m.by ?? null, m.at ?? null); break;
      case 'peer': if (peer !== Boolean(m.on)) { peer = Boolean(m.on); onPeer(peer); } break;
      case 'full': setStatus('full'); closed = true; try { ws.close(); } catch { /* closed */ } break;
      default: break;
    }
  }
  connect();

  function mine_is_stale() { return closed; }
  return {
    mode: 'online',
    get seat() { return seat; },
    get state() { return view; },
    get peer() { return peer; },
    get status() { return status; },
    send(op) {
      if (!view || !seat) return { ok: false, error: 'not-ready' };
      const r = apply(view, seat, op);
      if (!r.ok) return r;
      const p = { n: n++, op };
      pending.push(p); saveQueue();
      view = r.state;
      post({ t: 'op', n: p.n, op });
      onState(view, { why: 'mine' });
      return { ok: true };
    },
    presence(d) {
      const now = Date.now();
      if (now - lastSent < 100) return;
      const pose = d.map((v, i) => (i < 5 ? Math.round(v * 100) / 100 : i >= 8 ? Math.round(v * 1000) / 1000 : v));
      const same = JSON.stringify(pose);
      // Standing still, once a second is enough to say "still here".
      if (same === lastPose && ++quiet < 10) { lastSent = now; return; }
      quiet = 0; lastPose = same; lastSent = now;
      post({ t: 'p', d: pose });
    },
    emote(k) { post({ t: 'e', k }); },
    /** The foes I keep, to the other: up to ten times a second, six at most. Entries that are not mine to send are dropped by the server. */
    foes(list) { const now = Date.now(); if (now - foeSent < 100) return; foeSent = now; post({ t: 'f', f: list.slice(0, 6).map((e) => e.map((v, i) => (i ? Math.round(v * 100) / 100 : v))) }); },
    /** The seat that keeps a foe (null when none does yet: whoever sends first takes it). */
    keeper: (fid) => keepers.get(fid) ?? null,
    /** The boat as I sail it, to the other: ten times a second. `d` is a short array of numbers. */
    boat(d) { const now = Date.now(); if (now - boatSent < 100) return; boatSent = now; post({ t: 'b', d: d.map((v) => Math.round(v * 1000) / 1000) }); },
    /** The dinghy as I row it, to the other: ten times a second. */
    dinghy(d) { const now = Date.now(); if (now - dinghySent < 100) return; dinghySent = now; post({ t: 'b', v: 'd', d: d.map((v) => Math.round(v * 1000) / 1000) }); },
    /** The sea's clock, in seconds: the server's, so the wind and the lifts are the same for both. */
    clock: () => (Date.now() + ahead) / 1000,
    inviteLink: () => pageUrl(id),
    myLink: () => pageUrl(`${id}.${key}`),
    swapSeat() { return seat; },
    close() { closed = true; clearTimeout(timer); clearInterval(beat); try { ws?.close(); } catch { /* closed */ } },
  };
}
