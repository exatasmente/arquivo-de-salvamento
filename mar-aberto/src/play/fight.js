// Fighting, played: health and being down, the weapons in the hand, the ship's guns, the foes alive on the page that
// keeps them, the ship hurt (mend, tow, wreck, refloat, dive) and the signs of danger ahead. The rules are
// src/world/fight.js (shared with the server); this is how the game feeds them the world, the hands and the camera.
// game.js makes one of these (`createFight(env)`), calls `update` once a frame and the small hooks below; the foes'
// manners are in fight-foes.js, their markers and shots in fight-draw.js, the screens in ui/health.js and ui/guns.js.
import * as R from '../world/fight.js';
import { wrapDx, wrapX, groundY, depthAt, islands, windAt } from '../world/island.js';
import { ITEMS, listed } from '../world/craft.js';
import { shipOf, costOf, STARTER } from '../world/ship.js';
import { portOf, portIds, pierHead } from '../world/trade.js';
import { yardAt } from '../world/rules.js';
import { makeSim, stepFoe, wire, ballFall, BALL_SPEED, SIZE, SIGMA, shotsPerBroadside, leadPoint } from './fight-foes.js';
import { createFightDraw } from './fight-draw.js';
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(wrapDx(a.x - b.x), a.z - b.z);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const yawTo = (a, b) => Math.atan2(-wrapDx(b.x - a.x), -(b.z - a.z));
const HAND = ['cutlass', 'harpoon', 'lantern', 'horn'];
const HOLD_CODE = { cutlass: 1, harpoon: 2, lantern: 3, horn: 4, gun: 5, sit: 6 };
const HOLD_NAME = [null, 'cutlass', 'harpoon', 'lantern', 'lantern', null, null];
const FOOD_ORDER = ['meal', 'fish', 'coconut', 'berry'];
const BIG = new Set(['leviata', 'lula', 'serpente', 'tubarao']);
const WILD = ['', 'águas agitadas', 'águas bravas', 'águas perigosas', 'mar selvagem'];
const POINTS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];
const compass = (from, to) => { const a = Math.atan2(wrapDx(to.x - from.x), -(to.z - from.z)); return POINTS[Math.round((((a * 180) / Math.PI) % 360 + 360) % 360 / 45) % 8]; };
const q = (v, s) => Math.round(v / s) * s;

export function createFight(env) {
  const { G, me, world, clock, toast, sound } = env;
  const draw = createFightDraw(world, { groundY, seaY: (x, z) => (world.seaHeight?.(x, z, clock()) ?? 0) });
  const F = {
    hand: 0,                       // index into the hand weapons owned (0: bare hands)
    sims: new Map(),               // foes this page keeps: id -> sim
    remote: new Map(),             // foes the other page keeps: id -> { id, x, z, h, m, u, at, def }
    defs: [], defsAt: -9, defsKey: '',
    flinch: 0, flash: 0, hpShow: [0, 0], hpSeen: null, wasDown: false, downDrop: 0, downRoll: 0, restSig: '', liftSince: null, liftSent: 0, lastWake: 0,
    strikeN: 0, strikeThrow: false, hurtN: 0, swingT: 9, gun: null, gunLast: {}, held: null, heldKind: '', sitting: false, sitAt: 0, sleeping: false, sleepAt: 0,
    sunkSeen: false, banner: null, towSeen: null, arrivedSent: 0, tierSeen: 0, tierAt: 0, signs: [], tug: null, wreckMark: null,
    deaths: [], lastShipHit: 0, cosVolley: new Map(), msgAt: {}, coins: 0, peerSeen: { strike: 0, hurt: 0 },
  };
  const state = () => G.state, seat = () => G.seat, other = () => (G.seat === 'a' ? 'b' : 'a');
  const myPos = () => ({ x: me.pos[0], z: me.pos[2] });
  const boatPos = () => ({ x: G.boat.x, z: G.boat.z, h: G.boat.h });
  const ship = () => shipOf(state().boat.design ?? STARTER);
  const near = () => (env.peerNow() ? dist(myPos(), { x: env.peerNow().pos[0], z: env.peerNow().pos[2] }) : null);
  const say = (key, text, every = 4) => { const n = performance.now(); if (n - (F.msgAt[key] ?? 0) < every * 1000) return; F.msgAt[key] = n; toast(text); };
  /** What every fighting op carries that the server also stamps: where I act, the boat live, how far the other is. */
  const stamp = (op, at) => ({ ...op, t: clock(), at: at ? [at.x, at.z] : [me.pos[0], me.pos[2]], live: [G.boat.x, G.boat.z, G.boat.h], near: near() });
  const send = (op, at) => G.net.send(stamp(op, at));

  // ---------- who is hurt, who is down -------------------------------------------------------------------------------
  const hpOf = (s, t) => R.healthOf(state(), s, t);
  const isDown = () => Boolean(state()?.down?.[seat()]);
  const otherDown = () => Boolean(state()?.down?.[other()]);
  const owned = () => HAND.filter((k) => (state()?.inv?.[seat()]?.[k] ?? 0) > 0);
  const armNow = () => { const o = owned(); return F.hand > 0 && o[F.hand - 1] ? o[F.hand - 1] : null; };
  const readiness = (weapon, gun = 0, t = clock()) => {
    const a = R.ARMS[weapon], rules = R.readyIn(state(), seat(), weapon, gun, t), loc = F.gunLast[`${weapon}:${gun}`] != null ? Math.max(0, F.gunLast[`${weapon}:${gun}`] + a.every - t) : 0;
    return Math.max(rules, loc);
  };

  function enterDown() {
    sound('cai', 0.8); F.banner = { kind: 'down', t: performance.now() };
    F.gun = null; F.sitting = false; F.sleeping = false; G.useHeld = false;
    if (G.fish) env.endFish?.();
    env.endWork?.();
    toast(env.peerOnline() ? 'Você desmaiou. A outra pessoa pode levantar você ficando ao lado.' : 'Você desmaiou. Daqui a pouco você acorda.');
  }
  function leaveDown(placed) {
    sound('levanta', 0.8); F.banner = null; F.liftSince = null;
    if (placed) env.placeAtRest(); else toast('De pé de novo.');
  }
  function downTick(t) {
    const d = state().down[seat()];
    const wakeAt = d.t + R.WAKE;
    if (t >= wakeAt && t - F.lastWake > 3) { F.lastWake = t; send({ k: 'wake' }, myPos()); }
  }
  /** Standing beside the other person who is down: begin the lift, then finish it once the seconds have passed. */
  function liftTick(t) {
    const pv = env.peerNow(), od = state().down[other()];
    if (!pv || !od) { F.liftSince = null; return; }
    const d = near();
    if (d == null || d > R.BESIDE) { F.liftSince = null; return; }
    if (F.liftSince == null) { F.liftSince = t; F.liftStart = false; F.liftAt = -9; }
    if (!F.liftStart) { F.liftStart = true; send({ k: 'lift' }); }
    else if (t - F.liftSince >= R.LIFT + 0.2 && t - F.liftAt > 1.5) { F.liftAt = t; send({ k: 'lift' }); }
  }


  // ---------- weapons in the hand ------------------------------------------------------------------------------------
  function cycleArm() {
    if (isDown()) return;
    const o = owned();
    if (!o.length) { say('noarm', 'Sem arma: faça um terçado ou um arpão na forja.'); return; }
    F.hand = (F.hand + 1) % (o.length + 1);
    const k = armNow();
    toast(k ? `Na mão: ${R.ARMS[k].name}.` : 'Mãos livres.'); sound('bip', 0.3);
  }
  function eat() {
    if (isDown()) return;
    const inv = state().inv[seat()], item = FOOD_ORDER.find((k) => (inv[k] ?? 0) > 0);
    if (hpOf(seat(), clock()) >= 0.999) { say('well', 'Você está bem.'); return; }
    if (!item) { say('nofood', 'Sem comida na mochila: peixe, fruta ou uma refeição.'); return; }
    const r = G.net.send({ k: 'eat', item, t: clock() });
    if (r.ok) { sound('comer', 0.7); toast(`Comeu: ${ITEMS[item]?.name ?? item}.`); } else if (r.error === 'wait') say('wait', 'Mais devagar.', 1);
  }
  const radiusOf = (f) => (SIZE[f.kind] ?? 1) * (f.type === 'ship' ? 1.4 : 0.8);
  /** Every foe the page knows where it is now (kept, streamed or asleep): [{ id, def, x, z, h, mode }]. */
  function liveFoes() {
    const out = [];
    for (const f of F.defs) {
      const s = F.sims.get(f.id), r = F.remote.get(f.id);
      out.push(s ? { id: f.id, def: f, x: s.x, z: s.z, h: s.h, mode: s.mode } : r ? { id: f.id, def: f, x: r.x, z: r.z, h: r.h, mode: r.m } : { id: f.id, def: f, x: f.x, z: f.z, h: f.h ?? 0, mode: 0 });
    }
    return out;
  }
  function swing() {
    const t = clock(), k = armNow();
    if (!k) { cycleArm(); return; }
    const a = R.ARMS[k];
    if (readiness(k) > 0) return;
    const inv = state().inv[seat()];
    if (!(inv[k] > 0)) return;
    if (a.scare) {
      const r = send({ k: 'scare', weapon: k });
      F.swingT = 0; F.strikeN = (F.strikeN + 1) & 3; F.strikeThrow = false;
      sound(k === 'horn' ? 'buzio' : 'lanterna', 0.9);
      if (r.ok) { toast(k === 'horn' ? 'O búzio soou: o que tem medo se afastou.' : 'A lanterna assustou o que estava perto.'); for (const s of F.sims.values()) if (s.def.fear?.includes(k) && dist(s, myPos()) < a.scare) { s.def = { ...s.def, fled: t + 40 }; } }
      else if (r.error === 'none') toast(k === 'horn' ? 'Nada por perto se assusta com o búzio.' : 'Nada por perto se assusta com a luz.');
      F.gunLast[`${k}:0`] = t;
      return;
    }
    const f = F.hand ? pickFoe(k, a) : null;
    if (k === 'cutlass') {
      F.swingT = 0; F.strikeN = (F.strikeN + 1) & 3; F.strikeThrow = false; sound('golpe', 0.7);
      F.gunLast[`${k}:0`] = t;
      if (f) { env.faceTo?.(f.x, f.z); landBlow(k, f); }
      return;
    }
    if (k === 'harpoon') {
      F.swingT = 0; F.strikeN = (F.strikeN + 1) & 3; F.strikeThrow = true; sound('arpao', 0.8);
      F.gunLast[`${k}:0`] = t;
      const e = env.eyePos(), dir = env.look(), end = f ? [f.x, (f.def.type === 'sea' || f.def.type === 'ship' ? 0.3 : (groundY(f.x, f.z) ?? 0) + 0.7), f.z] : [e[0] + dir[0] * a.reach * 0.9, e[1] + dir[1] * a.reach * 0.9, e[2] + dir[2] * a.reach * 0.9];
      draw.shoot({ kind: 'harpoon', a: [e[0] + dir[0] * 0.6, e[1] - 0.3, e[2] + dir[2] * 0.6], b: end, dur: Math.max(0.2, Math.hypot(end[0] - e[0], end[2] - e[2]) / 40), arc: 0.4, origin: () => { const q2 = env.eyePos(); return [q2[0], q2[1] - 0.4, q2[2]]; }, done: () => { if (f) landBlow(k, f); else { world.splash?.([end[0], end[2]], 0.4); } } });
    }
  }
  /** The foe a blow of `weapon` would meet: in front, within its reach (a small aim-assist on a phone). */
  function pickFoe(k, a) {
    const p = myPos(), yaw = me.yaw, touch = G.touchAim, cone = touch ? 1.7 : 1.05;
    let best = null;
    for (const f of liveFoes()) {
      if (!f.def.alive) continue;
      const d = dist(p, f) - radiusOf(f.def), brg = yawTo(p, f), off = Math.abs(angleDiff(brg, yaw));
      if (d > a.reach + 0.4 || off > cone) continue;
      if (f.def.type === 'ship' && k !== 'harpoon') continue;
      const score = d + off * 3;
      if (!best || score < best.score) best = { ...f, score };
    }
    return best;
  }
  function landBlow(k, f) {
    const coins = state().coins, t = clock();
    const r = send({ k: 'strike', weapon: k, foe: f.id });
    if (!r.ok) { if (r.error === 'far') say('far', 'Longe demais.', 1); return; }
    sound('acerto', 0.8);
    const y = f.def.type === 'sea' || f.def.type === 'ship' ? 0.6 : (groundY(f.x, f.z) ?? 0) + 0.9;
    draw.flash([f.x, y, f.z], 0.7, 260, '#fff2c0');
    const s = F.sims.get(f.id); if (s) { s.stagger = 0.45; s.hits++; if (s.ph === 'idle' || s.ph === 'return') { s.ph = 'chase'; s.phT = 0; } }
    const now = foeNow(f.id);
    if (!now || !now.alive) { toast(`${f.def.name}: derrotado${state().coins > coins ? ` · +${state().coins - coins} moedas` : ''}.`); F.deaths.push({ id: f.id, kind: f.def.kind, type: f.def.type, x: f.x, z: f.z, h: f.h, t: performance.now() }); }
  }
  const foeNow = (id) => R.foeById(state(), id, clock());

  // ---------- the ship's guns ----------------------------------------------------------------------------------------
  /** The guns on the deck: [{ weapon, n, side, local: [x, z], stand: [x, z] }] from the design (the cell to metres, as the ship's lines do). */
  function gunsOf(design) {
    const d = design ?? STARTER, ks = Object.keys(d.cells ?? {}).map((k) => k.split(',').map(Number));
    if (!ks.length) return [];
    const is = ks.map((c) => c[0]), js = ks.map((c) => c[2]), ic = (Math.min(...is) + Math.max(...is)) / 2, jm = (Math.min(...js) + Math.max(...js)) / 2;
    const count = {}, out = [];
    for (const p of d.parts ?? []) {
      if (p.kind !== 'cannon' && p.kind !== 'harpoonGun') continue;
      const n = (count[p.kind] = (count[p.kind] ?? -1) + 1), side = p.at[2] - jm, x = side * 1.5, z = (ic - p.at[0]) * 1.8;
      out.push({ weapon: p.kind, n, side: side > 0 ? 1 : side < 0 ? -1 : 0, local: [x, z], stand: [x * 0.55, z] });
    }
    return out;
  }
  let gunKey = '', gunList = [];
  const guns = () => { const d = state().boat.design ?? null, k = JSON.stringify(d); if (k !== gunKey) { gunKey = k; gunList = gunsOf(d); } return gunList; };
  const gunNear = () => {
    if (!G.aboard || G.inDin || G.helm || R.hullOf(state()) <= 0) return null;
    let best = null;
    for (const g of guns()) { const d = Math.hypot(G.local[0] - g.stand[0], G.local[1] - g.stand[1]); if (d < 2.4 && (!best || d < best.d)) best = { ...g, d }; }
    return best;
  };
  function takeGun(g) {
    F.gun = g; G.local = [g.stand[0], g.stand[1]]; G.lf = null; G.moving = false;
    me.yaw = G.boat.h + (g.side === 0 ? 0 : g.side > 0 ? -Math.PI / 2 : Math.PI / 2); me.pitch = 0.05;
    sound('bip', 0.4); toast(`${R.ARMS[g.weapon].name}: aponte e dispare${G.touchAim ? '' : ' (clique ou Espaço)'}.`);
  }
  const gunArc = (g) => (g.weapon === 'cannon' ? 1.1 : 1.7);
  function gunClamp() {
    const g = F.gun; if (!g) return;
    const center = g.side === 0 ? null : (g.side > 0 ? -Math.PI / 2 : Math.PI / 2), rel = angleDiff(me.yaw, G.boat.h);
    if (center != null) { const off = angleDiff(rel, center), lim = gunArc(g); if (Math.abs(off) > lim) me.yaw = G.boat.h + center + Math.sign(off) * lim; }
    me.pitch = clamp(me.pitch, -0.3, 0.55);
  }
  /** The foe the gun's aim meets (or null): the one nearest the line of fire, within a little of its body and the range. */
  function aimedFoe(g) {
    const a = R.ARMS[g.weapon], m = env.eyePos(), dir = env.look(), flat = Math.hypot(dir[0], dir[2]) || 1, ux = dir[0] / flat, uz = dir[2] / flat;
    let best = null;
    for (const f of liveFoes()) {
      if (!f.def.alive) continue;
      const dx = wrapDx(f.x - m[0]), dz = f.z - m[2], along = dx * ux + dz * uz;
      if (along < 2 || along > a.reach + 8) continue;
      const side = Math.abs(dx * uz - dz * ux), tol = radiusOf(f.def) * (f.def.type === 'ship' ? 1 : 1.3) + along * (G.touchAim ? 0.09 : 0.05);
      if (side > tol) continue;
      if (!best || along < best.along) best = { ...f, along, side };
    }
    return best;
  }
  function fireGun() {
    const g = F.gun; if (!g || isDown()) return;
    const t = clock(), a = R.ARMS[g.weapon], key = `${g.weapon}:${g.n}`;
    if (readiness(g.weapon, g.n, t) > 0) return;
    if (g.weapon === 'cannon' && !state().free && !(state().hold.shot > 0)) { say('shot', 'Sem balas no porão: faça balas na forja.'); sound('bip', 0.2); return; }
    const m = env.eyePos(), dir = env.look(), tgt = aimedFoe(g);
    F.gunLast[key] = t; F.strikeN = (F.strikeN + 1) & 3; F.strikeThrow = false; F.flash = Math.max(F.flash, 0.0);
    const from = [m[0] + dir[0] * 1.2, m[1] - 0.3, m[2] + dir[2] * 1.2];
    const end = tgt ? [tgt.x, tgt.def.type === 'sea' || tgt.def.type === 'ship' ? 0.5 : (groundY(tgt.x, tgt.z) ?? 0) + 0.7, tgt.z] : (() => { const r = a.reach * 0.7; return [m[0] + dir[0] * r, Math.max(0.1, m[1] + dir[1] * r), m[2] + dir[2] * r]; })();
    const range = Math.hypot(end[0] - from[0], end[2] - from[2]), cannon = g.weapon === 'cannon';
    sound(cannon ? 'canhao' : 'arpao', 1);
    if (cannon) draw.flash(from, 1.1, 220, '#ffd890');
    draw.shoot({ kind: cannon ? 'ball' : 'harpoon', a: from, b: end, dur: Math.max(0.25, range / (cannon ? 90 : 60)), arc: cannon ? range * 0.05 : 0.5, origin: () => { const q2 = env.eyePos(); return [q2[0], q2[1] - 0.3, q2[2]]; },
      done: () => {
        if (!tgt) { world.splash?.([end[0], end[2]], 0.8); return; }
        const r = send({ k: 'strike', weapon: g.weapon, gun: g.n, foe: tgt.id });
        if (r.ok) { sound('acerto', 0.9); draw.flash(end, 1.2, 320, '#ffe0a0'); const s = F.sims.get(tgt.id); if (s) { s.stagger = 0.6; if (s.ph === 'idle' || s.ph === 'sail') { s.ph = s.def.type === 'ship' ? 'close' : 'chase'; s.phT = 0; } } const n = foeNow(tgt.id); if (!n || !n.alive) toast(`${tgt.def.name}: derrotado.`); }
        else { world.splash?.([end[0], end[2]], 0.8); if (r.error === 'ammo') say('shot', 'Sem balas no porão.'); }
      } });
  }
  function leaveGun() { F.gun = null; G.lf = null; }

  // ---------- the foes alive -----------------------------------------------------------------------------------------
  function peopleNow(t) {
    const st = state(), me0 = { id: seat(), x: me.pos[0], z: me.pos[2], swim: Boolean(G.swim), down: Boolean(st.down[seat()]) || Boolean(G.fly) };
    const out = [me0], pv = env.peerNow();
    if (pv) out.push({ id: other(), x: pv.pos[0], z: pv.pos[2], swim: Boolean(pv.swim), down: Boolean(st.down[other()]) || Boolean(pv.flying) });
    return out;
  }
  function boatNow() {
    const st = state(), up = R.hullOf(st) > 0 && !st.tow && !st.slip;
    return { x: G.boat.x, z: G.boat.z, h: G.boat.h, v: Math.hypot(G.boatV?.[0] ?? 0, G.boatV?.[1] ?? 0), half: ship().length / 2, afloat: up };
  }
  const canWalk = (kind, home) => (kind === 'sea' || kind === 'ship' ? (x, z) => groundY(x, z) === null && (depthAt(x, z) > (kind === 'ship' ? 3 : 1.5) || dist({ x, z }, home) < 70) : (x, z) => groundY(x, z) !== null);
  /** Re-reads which foes are near: about once a second, and again when the state changes. */
  function refresh(t, force = false) {
    if (!force && t - F.defsAt < 1) return;
    F.defsAt = t;
    const c = G.aboard && !G.inDin ? boatPos() : myPos(), st = state();
    if (R.inHome(c.x, c.z) && R.inHome(c.x + 600, c.z) && R.inHome(c.x - 600, c.z) && R.inHome(c.x, c.z + 600) && R.inHome(c.x, c.z - 600)) { F.defs = []; return; }
    F.defs = R.foesNear(st, c.x, c.z, 900, t, true).filter((f) => f.alive || F.sims.has(f.id));
    const ids = new Set(F.defs.map((f) => f.id));
    for (const [id, s] of F.sims) {
      const def = F.defs.find((f) => f.id === id);
      if (!def) { F.sims.delete(id); continue; }
      s.def = def; if (def.type === 'ship') s.home = { x: def.x, z: def.z };
    }
    for (const id of F.remote.keys()) if (!ids.has(id)) F.remote.delete(id);
    for (const f of F.defs) {
      if (!f.alive) { F.sims.delete(f.id); continue; }
      const k = G.net.keeper(f.id), mine = k === seat(), unclaimed = k == null || k === undefined;
      const wake = Math.min(dist(c, f), dist(myPos(), f)) < (f.type === 'ship' ? f.notice + 120 : f.notice + 90);
      if ((mine || unclaimed) && wake) { if (!F.sims.has(f.id)) F.sims.set(f.id, makeSim(f, F.remote.get(f.id) ? { x: F.remote.get(f.id).x, z: F.remote.get(f.id).z, h: F.remote.get(f.id).h } : null)); }
      else if (k && k !== seat()) F.sims.delete(f.id);
    }
  }
  const W = {
    get people() { return F._people; }, get boat() { return F._boat; },
    can: (x, z) => true,
    strike(s, who, info) { report(s, who); },
    tell(s) { sound(s.def.type === 'ship' ? 'vela' : 'rosnado', 0.5); },
    safe(b) { return R.inHome(b.x, b.z) || near1Home(b) || nearPort(b); },
    volley(s, b) { volley(s, b); },
    windAt(x, z) { return windAt(x, z, clock()); },
  };
  const near1Home = (b) => { const d = Math.max(Math.abs(wrapDx(b.x)), Math.abs(b.z)); return d < R.HOME_HALF + 250; };
  let portCache = { at: -9, list: [] };
  function nearPort(b) {
    const t = clock();
    if (t - portCache.at > 20) { portCache = { at: t, list: [0, ...portIds(state())].map((id) => islands()[id]).filter(Boolean).map((i) => pierHead(i)) }; }
    return portCache.list.some((p) => dist(b, p) < 350);
  }
  function report(s, who) {
    if (who === 'hull') {
      const r = send({ k: 'hurt', foe: s.id, who: 'hull' }, boatPos());
      if (r.ok) { hullHit(s); }
      return;
    }
    const pv = env.peerNow(), at = who === seat() ? myPos() : pv ? { x: pv.pos[0], z: pv.pos[2] } : null;
    if (!at) return;
    const r = send({ k: 'hurt', foe: s.id, who }, at);
    if (r.ok && who === seat()) { F.hurtDir = yawTo(myPos(), s); }
  }
  function hullHit(s) {
    sound('acerto', 1); const b = boatPos();
    draw.flash([b.x, 2, b.z], 2.2, 380, '#ffb070');
    if (performance.now() - F.lastShipHit > 2500) { F.lastShipHit = performance.now(); const st = R.shipState(state()); toast(st === 'disabled' ? 'O casco cedeu: o navio não navega mais.' : st === 'sunk' ? 'O navio está indo a pique.' : 'O casco foi atingido.'); }
  }
  /** A pirate ship's broadside: balls fall around where the target will be when they come down, with a spread; the ones that reach the hull are one report. */
  function volley(s, b) {
    const n = shotsPerBroadside(s.def), from = { x: s.x, z: s.z }, t0 = performance.now(), aim = leadPoint(from, b);
    const rnd = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return [Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283 * v), Math.sqrt(-2 * Math.log(u)) * Math.sin(6.283 * v)]; };
    const range = dist(from, b), flight = Math.max(0.5, range / BALL_SPEED);
    s.fire = 0.6; sound('canhao', clamp(1 - range / 400, 0.3, 0.9)); draw.flash([s.x, 3, s.z], 1.5, 240, '#ffd890');
    let hit = false, left = n;
    for (let i = 0; i < n; i++) {
      const [n1, n2] = rnd(), fall = ballFall(from, aim, n1, n2);
      draw.shoot({ kind: 'ball', a: [s.x, 2.5, s.z], b: [fall.x, 0.3, fall.z], dur: flight, arc: range * 0.06, done: () => {
        const bn = boatNow(), d = dist(fall, bn);   // where the ship is when the ball comes down
        if (bn.afloat && d <= bn.half * 0.75 + 2.5 && !hit) { hit = true; report(s, 'hull'); for (const p of F._people) if (!p.down && (p.id === seat() ? G.aboard : env.peerNow()?.aboard)) { /* a splinter: no */ } }
        else if (d > bn.half * 0.75 + 2.5) world.splash?.([fall.x, fall.z], 0.9);
        if (!hit && --left === 0) say('miss', 'Errou: as balas caíram ao lado.', 3);
      } });
    }
  }
  /** One frame of every foe: the kept ones step and send; the others are placed from the stream or where they sleep. */
  function foesFrame(dt, t) {
    refresh(t);
    F._people = peopleNow(t); F._boat = boatNow();
    const sent = [], list = [];
    for (const f of F.defs) {
      const s = F.sims.get(f.id), r = F.remote.get(f.id);
      let x = f.x, z = f.z, h = f.h ?? 0, mode = 0, u = 0, tell = false;
      if (s) {
        W.can = canWalk(f.type === 'sea' ? 'sea' : f.type, s.home);
        const far = Math.min(dist(s, myPos()), env.peerNow() ? dist(s, { x: env.peerNow().pos[0], z: env.peerNow().pos[2] }) : 1e9, F._boat.afloat ? dist(s, F._boat) : 1e9);
        if (far > f.notice * 2.6 + 250 && s.ph === 'idle') { F.sims.delete(f.id); }
        else {
          stepFoe(s, dt, W);
          if (s.fire > 0) { s.fire -= dt; s.mode = 2; s.u = s.def.speed; }
          x = s.x; z = s.z; h = s.h; mode = s.mode; u = s.u; tell = s.u < 0;
          sent.push({ s, d: dist(s, myPos()) });
        }
      } else if (r) {
        const k = 1 - Math.exp(-dt * 10);
        r.x = wrapX(r.x + wrapDx(r.tx - r.x) * k); r.z += (r.tz - r.z) * k; r.h += angleDiff(r.th, r.h) * k;
        x = r.x; z = r.z; h = r.h; mode = r.m; u = r.u; tell = r.u < 0;
        if (f.type === 'ship' && r.m === 2 && r.u > 0 && performance.now() - (F.cosVolley.get(f.id) ?? 0) > 4000) { F.cosVolley.set(f.id, performance.now()); cosmeticVolley(f, x, z); }
      }
      const dd = Math.hypot(wrapDx(x - me.pos[0]), z - me.pos[2]);
      if (dd < (f.type === 'ship' ? 900 : 320) || F.sims.has(f.id)) list.push({ id: f.id, kind: f.kind, type: f.type, x, z, h, mode, u, hp: f.hp, tell, dead: !f.alive });
    }
    sent.sort((a, b) => a.d - b.d);
    if (sent.length && G.net.mode === 'online') G.net.foes(sent.slice(0, 6).map((e) => wire(e.s)));
    // the ones just beaten sink for a moment
    const now = performance.now();
    F.deaths = F.deaths.filter((d) => now - d.t < 1600);
    for (const d of F.deaths) if (!list.some((l) => l.id === d.id)) list.push({ id: d.id, kind: d.kind, type: d.type, x: d.x, z: d.z, h: d.h, mode: 4, u: 0, hp: 0, tell: false, dead: true });
    draw.setFoes(list, now / 1000);
    F._marks = list;
  }
  function cosmeticVolley(f, x, z) {
    const b = boatNow(), n = shotsPerBroadside(f), range = Math.hypot(wrapDx(b.x - x), b.z - z), aim = leadPoint({ x, z }, b);
    sound('canhao', clamp(1 - range / 400, 0.3, 0.9)); draw.flash([x, 3, z], 1.5, 240, '#ffd890');
    for (let i = 0; i < n; i++) { const fx = aim.x + (Math.random() - 0.5) * 18, fz = aim.z + (Math.random() - 0.5) * 18; draw.shoot({ kind: 'ball', a: [x, 2.5, z], b: [fx, 0.3, fz], dur: Math.max(0.5, range / BALL_SPEED), arc: range * 0.06, done: () => world.splash?.([fx, fz], 0.8) }); }
  }

  // ---------- the ship hurt, the wreck, the tow ----------------------------------------------------------------------
  const hullState = () => R.shipState(state());
  const nearestPort = () => {
    const st = state(), b = boatPos(); let best = null;
    for (const id of [0, ...portIds(st).filter((p) => st.found?.[p])]) { const isl = islands()[id]; if (!isl) continue; const p = pierHead(isl), d = dist(b, p); if (!best || d < best.d) best = { id, d, name: id === 0 ? 'a ilha de casa' : portOf(st, id)?.name ?? 'o porto' }; }
    return best;
  };
  function mend(n = 2) {
    const st = state();
    if (R.hullOf(st) >= R.MEND_SEA) { say('mend', 'No mar só dá para remendar até a metade; o estaleiro conserta o resto.'); return; }
    const r = send({ k: 'mend', n }, myPos());
    if (r.ok) { sound('tabua', 0.8); toast(`Casco remendado: ${Math.round(R.hullOf(state()) * 100)}%.`); }
    else say('mendE', { need: 'Falta material: 2 tábuas e 1 breu a cada remendo, no porão ou na mochila.', 'under-way': 'Pare o navio e solte o timão para remendar.', wait: 'Um remendo por vez.', far: 'Chegue perto do navio.', enough: 'Já está remendado até onde dá no mar.', towed: 'O reboque já está a caminho.', down: '' }[r.error] ?? 'Não deu.', 2);
  }
  /** The flare: the first press tells the cost, the second calls the tug. */
  function flare() {
    const st = state(), s = hullState(), t = performance.now();
    if (s === 'towed') { say('tow', 'O reboque já está a caminho.'); return; }
    if (s !== 'disabled') { say('flare', s === 'sunk' ? 'O navio afundou: o balão (L) leva vocês para fora.' : 'O navio ainda navega: o sinal de socorro é para quando ele não puder.'); return; }
    const p = nearestPort(); if (!p) { say('flare', 'Nenhum porto conhecido para rebocar.'); return; }
    const cost = R.towCost(p.d * 1.15);
    if (!F.flareAsk || t - F.flareAsk > 8000) { F.flareAsk = t; toast(`Sinalizar socorro: o rebocador leva o navio para ${p.name} por cerca de ${cost} moedas (vocês têm ${st.coins}). Aperte de novo para confirmar.`); sound('bip', 0.4); return; }
    F.flareAsk = 0;
    const r = send({ k: 'tow' }, myPos());
    if (r.ok) { sound('sinalizar', 0.9); toast('O sinal subiu. O rebocador está vindo.'); }
    else toast({ afloat: 'O navio ainda navega.', port: 'Nenhum porto conhecido.', slip: 'O navio está na carreira.', shallow: 'Sem água para o rebocador.', towed: 'Já está sendo rebocado.', sunk: 'O navio afundou.' }[r.error] ?? 'Não deu.');
  }
  function towFrame(t) {
    const st = state(), tw = st.tow;
    if (!tw) { if (F.towSeen) { const was = F.towSeen; F.towSeen = null; F.tug = null; if (!F.arrivedMsg) { toast(`O rebocador deixou o navio ${was.port === 0 ? 'em casa' : 'no porto'}. O casco foi tapado, o estaleiro termina o conserto.`); sound('reboque', 0.7); } F.arrivedMsg = false; } return; }
    F.towSeen = tw;
    const a = R.towAt(st, t);
    if (a) { F.tug = a.tug; F._tow = a; }
    if (t >= tw.t1 && t - F.arrivedSent > 2) { F.arrivedSent = t; G.net.send({ k: 'arrive', t }); }
  }
  /** The boat as the tow has it, or null: the game draws it here until the tow is over. */
  function towBoat(t) {
    const st = state(); if (!st?.tow) return null;
    const a = R.towAt(st, t ?? clock()); return a?.boat ? { x: a.boat.x, z: a.boat.z, h: a.boat.h } : null;
  }
  function sunkFrame(t) {
    const sunk = hullState() === 'sunk';
    if (sunk && !F.sunkSeen) {
      F.sunkSeen = true; F.banner = { kind: 'sunk', t: performance.now() };
      F.gun = null;
      if (G.aboard || G.helm) env.intoWater();
      sound('mergulho', 0.9);
    } else if (!sunk && F.sunkSeen) { F.sunkSeen = false; if (F.banner?.kind === 'sunk') F.banner = null; }
    const w = state().wreck;
    if (w && !F.wreckMark) {
      const g = new THREE.Group(), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 5, 6), new THREE.MeshBasicMaterial({ color: '#f4ecd9' })), cap = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.9, 8), new THREE.MeshBasicMaterial({ color: '#b5482f' }));
      pole.position.y = 2.5; cap.position.y = 5.4; g.add(pole, cap); world.scene.add(g); F.wreckMark = g;
    }
    if (F.wreckMark) { F.wreckMark.visible = Boolean(w); if (w) F.wreckMark.position.set(w.x, (world.seaHeight?.(w.x, w.z, t) ?? 0), w.z); }
  }

  // ---------- the contexts the use key answers ------------------------------------------------------------------------

  /** A piece of the ship's furniture in the world: its centre, or null when this ship has none. */
  function furnitureAt(kind) {
    const b = world.boat?.();
    const f = b?.nav?.furniture?.find((q) => q.kind === kind);
    if (!f || !b.toWorld) return null;
    return b.toWorld([(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, (f.z0 + f.z1) / 2]);
  }
  /** The galley stove aboard, when I stand by it; the bunk, when I stand by it. */
  function galleyNear() {
    if (!G.aboard || G.inDin || G.swim) return null;
    const at = furnitureAt('galley');
    return at && Math.hypot(at[0] - me.pos[0], at[2] - me.pos[2]) < 2.5 && Math.abs(at[1] - me.pos[1]) < 2 ? at : null;
  }
  function bunkNear() {
    if (!G.aboard || G.inDin || G.swim) return null;
    const at = furnitureAt('bunk');
    return at && Math.hypot(at[0] - me.pos[0], at[2] - me.pos[2]) < 2.5 && Math.abs(at[1] - me.pos[1]) < 2 ? at : null;
  }

  function yardHere() { const st = state(); return yardAt(st, me.pos[0], me.pos[2], R.YARD_NEAR) ?? yardAt(st, G.boat.x, G.boat.z, R.YARD_MEND); }
  function context() {
    const st = state(); if (!st) return null;
    if (isDown()) return { kind: 'info', label: 'caído · aguarde' };
    if (F.gun) return { kind: 'fight', act: 'ungun', label: `${R.ARMS[F.gun.weapon].name} · soltar` };
    const od = st.down[other()];
    if (od && near() != null && near() < 6) return { kind: 'info', label: near() <= R.BESIDE ? 'levantando · fique ao lado' : 'pessoa caída · chegue perto' };
    const g = gunNear(); if (g && !st.tow) return { kind: 'fight', act: 'gun', gun: g, label: `${R.ARMS[g.weapon].name} · assumir` };
    const w = st.wreck, hs = hullState();
    if (w && G.swim && dist(myPos(), w) < R.DIVE_NEAR && depthAt(w.x, w.z) <= R.DIVE_DEPTH && Object.keys(w.hold ?? {}).length) return { kind: 'fight', act: 'dive', label: 'naufrágio · mergulhar' };
    if (hs === 'sunk') {
      const y = yardAt(st, me.pos[0], me.pos[2], R.YARD_NEAR);
      if (y && st.wreck) { const d = st.wreck.design, c = costOf(d ?? STARTER), sh = {}; for (const k in c) sh[k] = Math.ceil(c[k] * R.SHARE); return { kind: 'fight', act: 'refloat', yard: y, label: `estaleiro · refazer o navio (${listed(sh)}; ou o primeiro barco, de graça)` }; }
    }
    if (hs === 'sunk' && G.swim && dist(myPos(), st.boat) < 14) return { kind: 'info', label: 'navio a pique · a asa leva à costa' };
    if (st.slip && w?.design && (st.hold !== undefined)) return { kind: 'fight', act: 'raise', label: 'naufrágio · erguer o navio antigo' };
    const y = hs === 'hurt' || hs === 'disabled' ? yardHere() : null;
    if (y && !st.tow && !st.boat.helm && !st.boat.under) return { kind: 'fight', act: 'mendYard', yard: y, label: 'estaleiro · consertar o casco (de graça)' };
    const fire = !G.aboard && hpOf(seat(), clock()) < 0.999 ? st.stations.find((s) => s.kind === 'fire' && Math.hypot(wrapDx(s.x - me.pos[0]), s.z - me.pos[2]) < 5) : null;
    if (fire && !G.swim) return F.sitting ? { kind: 'fight', act: 'stand', label: 'fogo · levantar' } : { kind: 'fight', act: 'sit', label: 'fogo · sentar e descansar' };
    // Aboard: the galley stove is the ship's fire to sit by, and a bunk is a bed to sleep in.
    if (hpOf(seat(), clock()) < 0.999) {
      if (galleyNear()) return F.sitting ? { kind: 'fight', act: 'stand', label: 'cozinha · levantar' } : { kind: 'fight', act: 'sit', label: 'cozinha · sentar e descansar' };
      if (bunkNear()) return F.sleeping ? { kind: 'fight', act: 'wake', label: 'beliche · levantar' } : { kind: 'fight', act: 'sleep', label: 'beliche · dormir' };
    }
    return null;
  }
  function use(c) {
    const st = state();
    switch (c.act) {
      case 'gun': takeGun(c.gun); break;
      case 'ungun': leaveGun(); break;
      case 'dive': { const w = st.wreck, before = { ...st.inv[seat()] }; const r = send({ k: 'dive' }, myPos()); if (r.ok) { sound('mergulho', 0.6); const got = {}; for (const k of Object.keys(state().inv[seat()])) { const n = (state().inv[seat()][k] ?? 0) - (before[k] ?? 0); if (n > 0) got[k] = n; } toast(`Do naufrágio: ${listed(got) || 'nada'}.`); } else say('dive', { far: 'Chegue mais perto do naufrágio.', wait: 'Respire um pouco antes de mergulhar de novo.', full: 'A mochila está cheia.', deep: 'Fundo demais para mergulhar.' }[r.error] ?? 'Não deu.'); void w; break; }
      case 'refloat': { const had = st.wreck?.design; const r = send({ k: 'refloat', yard: c.yard.id }, myPos()); if (r.ok) { sound('porta', 0.7); F.banner = null; toast(had && !state().wreck?.design ? 'O navio voltou à água, como era.' : state().wreck?.design ? 'O primeiro barco foi posto na água de graça. O navio antigo espera na carreira: depois dá para erguê-lo.' : 'O primeiro barco foi posto na água, de graça.'); } else toast({ where: 'Chegue perto do estaleiro.', far: 'Chegue perto do estaleiro.', yard: 'Aqui não há estaleiro.', 'no-yard': 'Este porto é pequeno demais para ter estaleiro.', shallow: 'Falta água diante do estaleiro.' }[r.error] ?? 'Não deu.'); break; }
      case 'raise': { const r = send({ k: 'raise' }); if (r.ok) { sound('porta', 0.7); toast('O navio antigo subiu para a carreira.'); } else toast({ need: 'Falta material para erguer o navio (40% do custo).', slip: 'O barco precisa estar na carreira.', wreck: 'Não há navio para erguer.' }[r.error] ?? 'Não deu.'); break; }
      case 'mendYard': { const r = send({ k: 'mend', yard: c.yard.id }, myPos()); if (r.ok) { sound('tabua', 0.8); toast('Casco novo em folha.'); } else toast({ far: 'O navio está longe do estaleiro: ancore perto.', enough: 'O casco já está inteiro.', 'no-yard': 'Aqui não há estaleiro.', yard: 'Aqui não há estaleiro.' }[r.error] ?? 'Não deu.'); break; }
      case 'sit': F.sitting = true; F.sleeping = false; F.sitAt = 0; break;
      case 'stand': F.sitting = false; break;
      case 'sleep': F.sleeping = true; F.sitting = false; F.sleepAt = 0; break;
      case 'wake': F.sleeping = false; break;
      default: break;
    }
  }

  // ---------- danger one can see coming -----------------------------------------------------------------------------
  function dangerFrame(t) {
    const c = G.aboard && !G.inDin ? boatPos() : myPos(), tier = R.tierAt(c.x, c.z);
    if (tier !== F.tierSeen) { if (tier > F.tierSeen && tier > 0) say('tier', `Daqui em diante: ${WILD[tier]}. Quem quer paz vira o leme; quem quer aventura vai de olho aberto.`, 30); F.tierSeen = tier; }
    const signs = [];
    for (const f of F.defs) {
      if (!f.alive) continue;
      const big = f.type === 'ship' || BIG.has(f.kind); if (!big) continue;
      const live = liveFoes().find((l) => l.id === f.id) ?? f, d = dist(c, live);
      if (d > (f.type === 'ship' ? 800 : 450) || d < 60) continue;
      const brg = yawTo(c, live), rel = angleDiff(brg, me.yaw);
      signs.push({ id: f.id, label: f.type === 'ship' ? (f.kind === 'bergantim' ? 'bergantim pirata' : 'vela pirata') : 'sombra grande', dir: compass(c, live), m: Math.round(d / 10) * 10, rel: q(rel, 0.05), ship: f.type === 'ship' });
    }
    signs.sort((a, b) => a.m - b.m); F.signs = signs.slice(0, 3);
    for (const s of F.signs) if (!F.warned?.has(s.id)) { (F.warned ??= new Set()).add(s.id); sound('alerta', 0.5); say('warn:' + s.id, `${s.ship ? 'Uma vela' : 'Uma sombra'} ao ${s.dir}, a uns ${s.m} m.`, 20); }
    if (F.warned && F.warned.size > 30) F.warned.clear();
  }
  /** The chart's words about the water here and ahead. */
  function wildWords() {
    const c = G.aboard && !G.inDin ? boatPos() : myPos(), here = R.tierAt(c.x, c.z), a = G.boat.h, ahead = R.tierAt(wrapX(c.x - Math.sin(a) * 1500), c.z - Math.cos(a) * 1500);
    if (!here && !ahead) return 'águas calmas';
    return `${here ? WILD[here] : 'águas de casa'}${ahead > here ? ` · adiante: ${WILD[ahead]}` : ''}`;
  }
  /** Tiers for the chart: the rings (metres from home) at which the water turns wilder. */
  const tiers = () => [{ r: 1500, tier: 0 }, { r: 5000, tier: 1 }, { r: 11000, tier: 2 }, { r: 17000, tier: 3 }];

  // ---------- the held weapon in the first-person view ---------------------------------------------------------------
  function heldFrame(dt) {
    const k = isDown() || F.gun || G.swim || G.fly || G.helm || env.panelOpen() || G.mode !== 'walk' ? null : armNow();
    if (k !== F.heldKind) {
      F.heldKind = k;
      if (F.held) { F.held.parent?.remove(F.held); F.held = null; }
      if (k) {
        const g = new THREE.Group(), m = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false });
        if (k === 'cutlass') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.62), m('#c9ced6')); b.position.z = -0.3; const h = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), m('#8a6a3a')); g.add(b, h); }
        else if (k === 'harpoon') { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.3, 5), m('#8a6a3a')); b.rotation.x = Math.PI / 2; b.position.z = -0.5; const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), m('#c9ced6')); tip.rotation.x = -Math.PI / 2; tip.position.z = -1.2; g.add(b, tip); }
        else if (k === 'lantern') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.14), m('#f0c24a')); const top = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.16), m('#3a3328')); top.position.y = 0.12; g.add(b, top); }
        else { const b = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.34, 8), m('#e8dcc0')); b.rotation.x = Math.PI / 2; b.position.z = -0.15; g.add(b); }
        g.traverse((o) => { o.frustumCulled = false; o.renderOrder = 910; });
        F.held = g; if (!world.camera.parent) world.scene.add(world.camera); world.camera.add(g);
      }
    }
    if (!F.held) return;
    F.swingT += dt;
    const sw = F.swingT < 0.45 ? Math.sin((F.swingT / 0.45) * Math.PI) : 0, aspect = Math.min(1, world.camera.aspect / 1.2);
    F.held.visible = true;
    F.held.position.set(0.32 * aspect + 0.04, -0.28 + (F.heldKind === 'lantern' ? 0.05 : 0), -0.55);
    F.held.rotation.set(-0.2 - sw * 1.1, 0.25 - sw * 0.7, -0.15 + sw * 0.4);
  }

  // ---------- the frame ----------------------------------------------------------------------------------------------
  function update(dt, t) {
    const st = state(); if (!st || !G.seat) return;
    // health: a flinch when it drops, the signs fade when whole
    const hp = [hpOf(seat(), t), hpOf(other(), t)];
    if (F.hpSeen && hp[0] < F.hpSeen[0] - 0.005) { F.flinch = 1; F.flash = 1; sound('ferida', 0.8); me.fig?.hurt?.(F.hurtDir ?? 0); F.hurtN = (F.hurtN + 1) & 3; }
    F.hpSeen = hp;
    F.flinch = Math.max(0, F.flinch - dt * 2.2); F.flash = Math.max(0, F.flash - dt * 1.4);
    for (let i = 0; i < 2; i++) F.hpShow[i] = hp[i] < 0.999 ? 1 : Math.max(0, F.hpShow[i] - dt * 0.35);
    // down
    const down = isDown();
    if (down !== F.wasDown) {
      const sig = JSON.stringify(st.rest?.[seat()] ?? null);
      if (down) enterDown(); else leaveDown(sig !== F.restSig);
      F.wasDown = down;
    }
    F.restSig = JSON.stringify(st.rest?.[seat()] ?? null);
    const goal = down ? 1 : 0; F.downDrop += (goal - F.downDrop) * (1 - Math.exp(-dt * 4));
    if (down) downTick(t); else if (otherDown()) liftTick(t); else F.liftSince = null;
    // sitting by the fire, or by the galley stove aboard: a rest every few seconds, until one moves or is well
    if (F.sitting) {
      if (G.moving || down || hpOf(seat(), t) >= 0.999 || (G.aboard && !galleyNear())) { if (hpOf(seat(), t) >= 0.999) toast('Descansado.'); F.sitting = false; }
      else if (t - F.sitAt >= R.SIT_EVERY + 0.1) { F.sitAt = t; const r = send({ k: 'sit' }, myPos()); if (!r.ok && r.error === 'fire') F.sitting = false; }
    }
    // sleeping in a bunk aboard: a better rest every few seconds, until one moves or is well
    if (F.sleeping) {
      if (G.moving || down || hpOf(seat(), t) >= 0.999 || !G.aboard || !bunkNear()) { if (hpOf(seat(), t) >= 0.999) toast('Descansado.'); F.sleeping = false; }
      else if (t - F.sleepAt >= R.SLEEP_EVERY + 0.1) { F.sleepAt = t; const r = send({ k: 'sleep' }, myPos()); if (!r.ok && r.error === 'aboard') F.sleeping = false; }
    }
    if (F.gun) { if (down || !G.aboard || G.helm || hullState() === 'sunk') F.gun = null; else gunClamp(); }
    if (G.fly) F.gun = null;
    foesFrame(dt, t); draw.update(dt);
    towFrame(t); sunkFrame(t); dangerFrame(t); heldFrame(dt);
    F.hud = hudModel(t);
  }

  // ---------- what the page sees of it --------------------------------------------------------------------------------
  function hudModel(t) {
    const st = state(), hs = hullState(), hp = [hpOf(seat(), t), hpOf(other(), t)], online = env.peerOnline();
    const arm = armNow(), o = owned();
    const ring = (() => { const od = st.down[other()]; if (!od || F.liftSince == null) return 0; return clamp((t - F.liftSince) / R.LIFT, 0, 1); })();
    const d = st.down[seat()], odn = st.down[other()];
    let mark = null;
    if (odn && env.peerNow()) { const pv = env.peerNow(), s = env.screenOf([pv.pos[0], pv.pos[1] + 0.6, pv.pos[2]]); mark = { x: Math.round(s[0] / 4) * 4, y: Math.round(s[1] / 4) * 4, behind: s[2] > 1, d: Math.round((near() ?? 0)) }; }
    const marks = [];
    for (const f of F._marks ?? []) if (f.tell || f.mode === 2) { const s = env.screenOf([f.x, (f.type === 'sea' || f.type === 'ship' ? 2 : (groundY(f.x, f.z) ?? 0) + 2.2), f.z]); if (s[2] < 1 && s[0] > 0 && s[0] < innerWidth && s[1] > 0 && s[1] < innerHeight && marks.length < 3) marks.push({ x: Math.round(s[0] / 4) * 4, y: Math.round(s[1] / 4) * 4, k: f.mode === 2 ? 'wind' : 'tell' }); }
    return {
      hp: [q(hp[0], 0.02), q(hp[1], 0.02)], show: [q(F.hpShow[0], 0.1), q(F.hpShow[1], 0.1)], online, flash: q(F.flash, 0.1), drop: q(F.downDrop, 0.05),
      down: d ? { left: Math.max(0, Math.ceil(d.t + R.WAKE - t)), alone: !online } : null,
      lift: odn ? { ring: q(ring, 0.04), beside: near() != null && near() <= R.BESIDE } : null, mark, marks,
      arm: arm ? { id: arm, name: R.ARMS[arm].name, ready: q(1 - clamp(readiness(arm) / R.ARMS[arm].every, 0, 1), 0.05) } : o.length ? { id: null, name: 'mãos livres', ready: 1 } : null,
      hull: st.boat && (hs !== 'sound' || F.signs.some((s) => s.ship && s.m < 500)) && (G.aboard || hs !== 'sound') ? { v: q(R.hullOf(st), 0.02), state: hs, canMend: R.hullOf(st) < R.MEND_SEA && hs !== 'sunk' && hs !== 'towed', cost: hs === 'disabled' ? (() => { const p = nearestPort(); return p ? { coins: R.towCost(p.d * 1.15), port: p.name } : null; })() : null } : null,
      tow: st.tow ? { phase: F._tow?.phase ?? 'coming', left: Math.max(0, Math.ceil(st.tow.t1 - t)), port: st.tow.port === 0 ? 'casa' : portOf(st, st.tow.port)?.name ?? 'o porto' } : null,
      banner: F.banner ? { kind: F.banner.kind, a: q(clamp(1 - (performance.now() - F.banner.t) / (F.banner.kind === 'sunk' ? 14000 : 6000), 0, 1), 0.1), key: G.touchAim ? 'o botão da asa' : 'L' } : null,
      gun: F.gun ? { name: R.ARMS[F.gun.weapon].name, ready: q(1 - clamp(readiness(F.gun.weapon, F.gun.n, t) / R.ARMS[F.gun.weapon].every, 0, 1), 0.05), ammo: F.gun.weapon === 'cannon' ? (st.free ? 99 : st.hold.shot ?? 0) : null, weapon: F.gun.weapon } : null,
      signs: F.signs.map((s) => ({ label: s.label, dir: s.dir, m: s.m, rel: s.rel })), sitting: F.sitting || F.sleeping,
      wreck: st.wreck && hs === 'sunk' ? { x: st.wreck.x, z: st.wreck.z } : null,
    };
  }
  // The pose bits of a fight: what is in the hand, a strike, a flinch, kneeling to lift; and mode 4 when down.
  function flags() {
    const k = F.gun ? 'gun' : (F.sitting || F.sleeping) ? 'sit' : armNow(), code = k ? HOLD_CODE[k] : 0;
    return (code << 22) | (F.strikeN << 25) | ((F.strikeThrow ? 1 : 0) << 27) | (F.hurtN << 28) | ((otherDown() && near() != null && near() <= R.BESIDE ? 1 : 0) << 30);
  }
  const mode = () => (isDown() ? 4 : null);
  const liftFill = () => { const od = state()?.down?.[other()]; return od && F.liftSince != null ? clamp((clock() - F.liftSince) / R.LIFT, 0, 1) : 0; };
  /** The other person's fight pose, driven onto their avatar from what their page sent. */
  function drivePeer(p) {
    const av = p.avatar; if (!av) return;
    const fl = p.flags | 0, hold = (fl >>> 22) & 7, sk = (fl >>> 25) & 3, th = (fl >>> 27) & 1, hu = (fl >>> 28) & 3, help = (fl >>> 30) & 1, isdn = (p.mode | 0) === 4;
    if (F.peerSeen.init) { if (sk !== F.peerSeen.strike) av.strike?.(th ? 'throw' : 'swing'); if (hu !== F.peerSeen.hurt) av.hurt?.(0); }
    F.peerSeen = { init: true, strike: sk, hurt: hu };
    av.set?.({ hold: HOLD_NAME[hold] ?? null, down: isdn, helped: isdn ? clamp(state()?.down?.[other()]?.lift ? (clock() - state().down[other()].lift.since) / R.LIFT : 0, 0, 1) : 0, help: Boolean(help), sit: hold === 6 });
  }
  /** What my own figure shows (outside views). */
  const figFields = () => ({ hold: F.gun ? null : armNow(), down: isDown(), helped: isDown() ? clamp(liftFillMine(), 0, 1) : 0, help: Boolean(otherDown() && near() != null && near() <= R.BESIDE) });
  const liftFillMine = () => { const d = state().down[seat()]; return d?.lift ? (clock() - d.lift.since) / R.LIFT : 0; };

  function onFoe(from, list) {
    if (!Array.isArray(list)) return;
    const now = performance.now();
    for (const e of list) {
      const [id, x, z, h, m, u] = e; if (typeof id !== 'string') continue;
      if (F.sims.has(id) && from && from !== seat()) F.sims.delete(id);   // the other keeps it now
      const r = F.remote.get(id);
      if (r) Object.assign(r, { tx: x, tz: z, th: h, m, u, at: now }); else F.remote.set(id, { id, x, z, h, tx: x, tz: z, th: h, m, u, at: now });
    }
  }
  function onKeeper(id, by, at) {
    if (by === seat()) { if (!F.sims.has(id)) { const def = F.defs.find((f) => f.id === id); if (def) F.sims.set(id, makeSim(def, at ? { x: at[0], z: at[1], h: at[2], m: at[3] } : null)); } }
    else if (by) F.sims.delete(id);
  }
  function onState() { F.defsAt = -9; }
  /** A hard landing or a crash of the wing: no foe is to blame, so the rules take nothing; the body and the view feel it. */
  function onHarm(ev) { if (ev.k === 'crash' || (ev.speed ?? 0) > 9) { F.flinch = 0.8; me.fig?.hurt?.(0); F.hurtN = (F.hurtN + 1) & 3; sound('tombo', 0.5); } }
  function primary() {
    if (isDown()) return true;
    if (F.gun) { fireGun(); return true; }
    if (armNow() || owned().length) { swing(); return true; }
    return false;
  }
  function key(name) {
    if (name === 'weapon') cycleArm(); else if (name === 'eat') eat(); else if (name === 'mend') mend(); else if (name === 'flare') flare();
  }
  /** The camera's last word: the eye lower and tilted when down, kicked by a blow, narrower at a gun. */
  function view(v) {
    const d = F.downDrop, k = F.flinch;
    const out = { ...v, pos: [v.pos[0], v.pos[1] - d * 1.0 - k * 0.04, v.pos[2]], pitch: v.pitch - k * 0.07 + d * 0.15, roll: (v.roll ?? 0) + d * 0.5 + Math.sin(k * 9) * k * 0.04 };
    if (F.gun) out.fov = v.fov * 0.78;
    return out;
  }
  function clearAll() { draw.clear(); F.sims.clear(); F.remote.clear(); }
  return {
    update, view, context, use, primary, key, flags, mode, drivePeer, figFields, onFoe, onKeeper, onState, onHarm, towBoat, wildWords, tiers, clearAll, mend, flare, fireGun, leaveGun, cycleArm, eat,
    frozen: () => isDown() || Boolean(F.gun), manning: () => F.gun, down: isDown, hud: () => F.hud ?? null, liftFill, _F: F, _draw: draw, _sims: F.sims, gunsOf,
    nearGun: gunNear, takeGun,
  };
}
