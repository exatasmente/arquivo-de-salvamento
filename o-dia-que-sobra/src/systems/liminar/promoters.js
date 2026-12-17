// The Promoters: three life-size cardboard cutouts of the 1998 promotion that move when nobody looks (part 2; the channel's design, section 5).
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['promotores']). Nothing else is needed from game.js: no part edits game.js or index.js.
// `hub`: { rules (the calendar), threats (the arbiter: begin/end/canStart/attention),
// breakers (mark/by/byChoice), spaces, attach (scenes/liminar/attach.js), plan() (tonight's plan from rules.nightPlan), lim() (progression.st.lim, the run's part) }.
//
// What it does:
//   - From night 17 the iron rack stands in the old storeroom, three boards under three tarps (scenes/liminar/gabarito.js).
//   - From night 18 (week 3: one a night, week 4: two, never more than three out), the seed draws which leave the rack. A cutout JUMPS from stop k
//     to k+1 of a fixed trail of seven (the rack, two in the stock room, four in the shop, the last at the counter) when, together: the stop it would
//     land on is lit (`lighting.litAt`, the very test the Sun fades by) and the breaker of its area is on; nobody looks (neither the stop it would
//     land on nor where it stands is in the player's view cone with a clear line, `kit.look > 0.55` and `kit.clear`, and the player is not within
//     4 m of the stop); `jumpSeconds` of such "light, unseen" have gone by (the clock runs only while all that holds); the arbiter gives the turn
//     (the Sun hunting freezes them; one pressure at a time). Only the player's eye counts: the camera never holds them.
//   - The cue is a rustle of paper at the stop it landed on (`papel_range`, within 25 m). The smile printed on it widens with the nights out and the stops.
//   - The defences: look (it does not move while seen), put out the shop's or the stock room's light (the player's own switch, systems/liminar/breakers.js:
//     the stop is not lit), or carry it back to the rack (E on it, E on the rack): it sleeps there facing the wall, 30 min of the game's clock plus 10
//     for each return of the campaign, and its trail starts again.
//   - At the counter (stop 6) the scanner stops: `interaction.targets.get('leitor').enabled` is wrapped here (customers.js is not edited); the fuel is
//     paid at the pump as always. The till's own action (`tasks.hooks.canCharge`) is NOT stopped: every payment, the fuel's too, needs the till open
//     (customers.js `collect`), so stopping it would stop the fuel, which the design keeps going. A card "PROMOÇÃO ENCERRADA" stands on the register.
//     Twenty minutes of the game's clock at the counter: the Sun's attention +1, once a night (through the arbiter, under its ceiling).
//   - Between nights (`run.lim.prom`): a cutout out on the trail at 06:00 goes one stop further by the next night.
//
// Everything is a function of the seed and of the game's clock (no Math.random, no real clock).
import { CUTOUTS, TRAIL_STOPS, jumpSeconds, smileOf, overnight, sleepMinutes, mayJump, pickLeaving, weekOfNight } from './rules.js';
import { mulberry32 } from '../../rng.js';
import { dropSpot, REFUSE } from '../dropspot.js';
import { createRecortes } from '../../models/liminar/recortes.js';
import { createGabarito } from '../../scenes/liminar/gabarito.js';
import { createRecortesScene } from '../../scenes/liminar/recortes.js';
import { answerPromotores } from '../events/promotores-lib.js';

const HINT_FLAG = 'liminar:promotor-dica';
const LAST = TRAIL_STOPS - 1;

export function createPromoters(bus, ctx, hub) {
  const { world, render, kit, interaction, inventory, ui, time, player, progression, lighting, customers } = ctx;
  if (!world?.posto?.breakers || !render?.THREE || !hub?.attach) return null;
  const THREE = render.THREE;
  const cal = hub.rules || {}, P = cal.promotores || {}, D = hub.data?.promotores || {};
  const T = D.textos || {};
  const STOPS = D.paradas || [];
  const LOOK = P.olharMin ?? 0.55;
  const br = world.posto.breakers;
  const models = createRecortes(render);
  const rack = createGabarito(ctx, hub, models, D);
  const scene = createRecortesScene(ctx, hub, models, D);
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const sfx = (n, o = {}) => bus.emit('sfx', n, o);

  // ---- the run's part: lim.prom = [{ tipo, parada, noitesFora }], only the boards that have ever left the rack (stop 0 there: back, uncovered)
  const lim = () => hub.lim();
  const rec = (t) => lim().prom.find((p) => p.tipo === t) || null;
  function setRec(t, parada, noitesFora) {
    const L = lim(), r = rec(t);
    if (r) { r.parada = parada; r.noitesFora = noitesFora; } else L.prom.push({ tipo: t, parada, noitesFora });
  }

  // ---- tonight
  const fresh = () => Object.fromEntries(CUTOUTS.map((t) => [t, { parada: 0, x: 0, z: 0, ry: 0, timer: 0, sleep: -1e9, carried: false, from: null }]));
  const S = { on: false, active: false, gate: false, urge: false, leaving: [], c: fresh(), counterMin: 0, counterGiven: false, lastMin: null, seenTonight: false, fixHeavy: false, plan: null };

  const stopOf = (t, k) => {
    if (k <= 0) { const s = rack.slot(t); return { x: s.x, z: s.z, ry: s.ry }; }
    const s = STOPS[k], o = D.olhaPara || { x: 12.6, z: 9.6 };
    return { x: s.x, z: s.z, ry: s.ry ?? Math.atan2(o.x - s.x, o.z - s.z) };
  };
  const areaOf = (k) => STOPS[k]?.area || 'loja';
  const levelOf = (t) => { const r = rec(t), s = smileOf(cal, r ? r.noitesFora : 0, S.c[t].parada); return s < 0.34 ? 0 : s < 0.67 ? 1 : 2; };

  /** Stands a board where its state says: in the rack (covered: only the tarp; back: facing the wall), on a stop, or where it was let go. */
  function lay(t, at = null) {
    const c = S.c[t], r = rec(t);
    if (!S.on) { scene.show(t, false); return; }
    rack.setCovered(t, !r && c.parada === 0);
    if (c.carried) { scene.show(t, false); return; }
    if (c.parada === 0 && !r) { scene.show(t, false); return; }           // under its tarp
    const p = at || stopOf(t, c.parada);
    c.x = p.x; c.z = p.z; c.ry = p.ry;
    scene.place(t, p.x, p.z, p.ry, { solid: c.parada > 0 });
    scene.setSmile(t, levelOf(t));
    scene.show(t, true);
    scene.sign(blocked());      // also before 00:00, when the system's update does not run yet (a board left at the counter by an earlier night)
  }
  const layAll = () => { for (const t of CUTOUTS) lay(t); };

  // ---- the player's eye (the same count as the Sun's `looking()` in entity.js)
  function seen(x, z) {
    v.set(x, 1.25, z);
    if (kit.look(v) <= LOOK) return false;
    return kit.clear(player.eyePos(), w.set(x, 1.4, z));
  }
  const distTo = (x, z) => Math.hypot(x - player.st.x, z - player.st.z);
  const customerNear = (x, z) => (customers.list || []).some((c) => { const o = c.human?.root?.position; return o && !c.done && Math.hypot(o.x - x, o.z - z) < (D.clienteLivreM ?? 0.9); });
  const inRackAwake = (t) => S.c[t].parada === 0 && time.minutes >= S.c[t].sleep;
  /** The boards that may move tonight: the ones out on the trail and the ones drawn to leave the rack (or put back and awake again). */
  const movers = () => CUTOUTS.filter((t) => { const c = S.c[t]; return !c.carried && c.parada < LAST && (c.parada > 0 || (S.leaving.includes(t) && inRackAwake(t))); });

  /** A lamp of the stop's own area is lit (design 5.3: a dead tube in the stock room stops them, even where the shop's light spills through the
   *  passage and `litAt` alone would say lit). An area without lamps of its own goes by `litAt` alone. */
  function areaLamp(area) {
    const ids = (world.posto.lampIds || []).filter((id) => world.light(id)?.area === area);
    if (!ids.length) return true;
    return ids.some((id) => { const l = world.light(id); return l.on && !l.burnt && (!br.powered || br.powered(l)) && (!lighting.isOn || lighting.isOn(id)); });
  }
  /** What the rules read for one board now. */
  function sense(t) {
    const c = S.c[t], k = c.parada, d = stopOf(t, k + 1);
    return {
      d,
      s: { destLit: lighting.litAt(d.x, d.z) && areaLamp(areaOf(k + 1)), areaOn: br.isOn(areaOf(k + 1)), seen: seen(d.x, d.z) || (c.parada > 0 && seen(c.x, c.z)), dist: distTo(d.x, d.z), solBusy: !hub.threats.allowed('promotores').ok, held: c.carried },
    };
  }

  function jump(t, { owned = false } = {}) {
    const c = S.c[t], k = c.parada;
    if (k >= LAST) return false;
    if (!owned && !hub.threats.begin('promotores', 3)) return false;
    const r = rec(t);
    c.parada = k + 1; c.timer = 0;
    setRec(t, c.parada, r ? r.noitesFora : 0);
    lay(t);
    const d = stopOf(t, c.parada);
    if (distTo(d.x, d.z) <= (D.somAlcanceM ?? 25)) sfx('papel_range', { pos: [d.x, 1.0, d.z], opts: { ref: 4, rolloff: 0.8 } });
    if (!owned) hub.threats.end('promotores');
    bus.emit('liminar:promotor-salto', t, c.parada);
    return true;
  }

  // ---- the hands: pick up, let go, give back
  const handsFree = () => !inventory.carry;
  function pick(t) {
    const c = S.c[t];
    if (!handsFree()) return bus.emit('hint', T.maosOcupadas || 'Suas mãos estão ocupadas.');
    c.from = { parada: c.parada, x: c.x, z: c.z, ry: c.ry };
    c.carried = true; c.timer = 0;
    scene.show(t, false); scene.sign(blocked());
    inventory.setCarry({ kind: 'recorte', tipo: t });
    player.st.carryHeavy = true;
    scene.hold(t);
    sfx('papelao_pega', {});
    bus.emit('hint', T.pegou || 'Recorte nas mãos.');
  }
  const letGo = () => { scene.hold(null); if (inventory.carry?.kind === 'recorte') inventory.clearCarry(); player.st.carryHeavy = false; };
  const nearestStop = (x, z) => { let best = 1, bd = Infinity; for (let k = 1; k <= LAST; k++) { const s = STOPS[k]; const d = Math.hypot(s.x - x, s.z - z); if (d < bd) { bd = d; best = k; } } return best; };
  inventory.dropHandlers.recorte = (cr) => {
    const t = cr?.tipo, c = S.c[t]; if (!c) { letGo(); return; }
    const sp = dropSpot({ player, world }); if (!sp) { bus.emit('hint', REFUSE); return; }
    c.carried = false; c.from = null; c.parada = nearestStop(sp.x, sp.z); c.timer = 0;
    const r = rec(t); setRec(t, c.parada, r ? r.noitesFora : 0);
    letGo();
    lay(t, { x: sp.x, z: sp.z, ry: sp.yaw });
    sfx('papelao_poe', { pos: [sp.x, 0.3, sp.z] });
    bus.emit('hint', T.soltou || 'Recorte no chão.');
  };
  function giveBack() {
    const t = inventory.carry?.tipo, c = S.c[t]; if (!c) return;
    const L = lim();
    c.carried = false; c.from = null; c.parada = 0; c.timer = 0;
    c.sleep = time.minutes + sleepMinutes(cal, L.dev || 0);
    L.dev = (L.dev || 0) + 1;
    setRec(t, 0, 0);
    if (!S.leaving.includes(t)) S.leaving.push(t);
    letGo();
    lay(t);
    const s = rack.slot(t);
    sfx('papelao_poe', { pos: [s.x, 0.6, s.z], opts: { ferro: 1 } });
    bus.emit('hint', T.devolveu || 'De volta ao gabarito.');
    bus.emit('liminar:promotor-devolvido', t);
  }
  // a board in the hands that the hands lost (the shift's opening, a scare that empties them): it goes back where it was picked up
  function lostHands() {
    for (const t of CUTOUTS) {
      const c = S.c[t];
      if (!c.carried || (inventory.carry?.kind === 'recorte' && inventory.carry.tipo === t)) continue;
      const f = c.from || { parada: 0 };
      c.carried = false; c.parada = f.parada; c.from = null;
      if (scene.holding === t) scene.hold(null);
      lay(t, f.parada > 0 && Number.isFinite(f.x) ? { x: f.x, z: f.z, ry: f.ry } : null);
    }
  }
  bus.on('carry', () => lostHands());

  const inside = () => Boolean(hub.spaces?.away);
  for (const t of CUTOUTS) {
    interaction.register({
      id: 'liminar-recorte-' + t, reach: 2.6, priority: 2.1,
      aim: () => (scene.shown(t) && S.c[t].parada > 0 ? { box: scene.box(t) } : null),
      enabled: () => S.on && scene.shown(t) && S.c[t].parada > 0 && !S.c[t].carried && !ui.modalOpen && !inside(),
      label: () => ({ text: handsFree() ? (T.pegar || 'Pegar o recorte') : (T.maosOcupadas || 'Suas mãos estão ocupadas') }),
      tap: () => pick(t),
    });
  }
  interaction.register({
    id: 'liminar-gabarito', reach: 2.8, priority: 2.2,
    aim: () => (rack.visible ? { box: rack.box() } : null),
    enabled: () => S.on && rack.visible && inventory.carry?.kind === 'recorte' && !ui.modalOpen && !inside(),
    label: () => ({ text: T.devolver || 'Devolver o recorte ao gabarito' }),
    tap: () => giveBack(),
  });

  // ---- the counter: the scanner stops while a board stands there (the till itself and the fuel go on)
  function blocked() { return S.active && CUTOUTS.some((t) => S.c[t].parada === LAST && !S.c[t].carried && scene.shown(t)); }
  const scanner = interaction.targets?.get?.('leitor');
  if (scanner && !scanner.__promotores) {
    const raw = scanner.enabled;
    scanner.enabled = () => !blocked() && raw();
    scanner.__promotores = true;
  }
  interaction.register({
    id: 'liminar-promocao', reach: 2.8, priority: 2.1,
    aim: () => { const b = world.aimBox('leitor', 0.12); return b ? { box: b } : null; },
    enabled: () => blocked() && inventory.carry?.kind === 'item' && !ui.modalOpen,
    label: () => ({ text: T.promocao || 'PROMOÇÃO ENCERRADA' }),
    tap: () => { sfx('erro', {}); bus.emit('hint', T.promocaoToque || 'PROMOÇÃO ENCERRADA.'); },
  });

  // ---- the events of this part (data/liminar/eventos-promotores.json) ask and tell through the bus
  const ready = () => ({ rack: S.on && rack.visible, leaving: S.active && S.leaving.some((t) => S.c[t].parada === 0), out: CUTOUTS.some((t) => S.c[t].parada > 0), rackAt: rack.center() });
  answerPromotores(ready);
  bus.on('liminar:promotores-prontos', (q) => { if (q) Object.assign(q, ready()); });
  bus.on('liminar:promotor-primeiro', () => { S.gate = false; S.urge = true; });

  function hintCheck() {
    if (S.seenTonight) return;
    for (const t of CUTOUTS) {
      const c = S.c[t];
      if (c.parada === 0 || c.carried || !scene.shown(t)) continue;
      if (distTo(c.x, c.z) > (D.vistoDist ?? 14) || !seen(c.x, c.z)) continue;
      S.seenTonight = true;
      bus.emit('liminar:promotor-visto', t);
      if (!progression.hasFlag(HINT_FLAG)) { progression.flag(HINT_FLAG); bus.emit('hint', T.dica); }
      return;
    }
  }

  const api = {
    /** The night opens: the rack from night 17, the boards where the run left them, tonight's leavers drawn by the seed. */
    beginNight(plan) {
      S.plan = plan;
      if (inventory.carry?.kind === 'recorte') letGo();
      S.c = fresh(); S.counterMin = 0; S.counterGiven = false; S.lastMin = null; S.seenTonight = false; S.urge = false; S.fixHeavy = false;
      S.on = (plan?.day ?? progression.st.day) >= (D.noiteGabarito ?? 17);
      S.active = S.on && Boolean(plan?.promotores?.ativo) && !plan?.vazio;
      S.gate = plan?.estreia?.id === 'promotores-1';
      for (const t of CUTOUTS) { const r = rec(t); S.c[t].parada = r ? r.parada : 0; }
      S.leaving = [];
      if (S.active) {
        const onRack = CUTOUTS.filter((t) => S.c[t].parada === 0);
        const rng = mulberry32((Math.floor(Number(progression.st.seed)) || 1) * 7919 + (plan.day || 1) * 131 + 17);
        S.leaving = pickLeaving(rng, onRack, plan.promotores.quantos, CUTOUTS.length - onRack.length, P.maximo ?? 3);
      }
      rack.show(S.on);
      layAll();
      scene.sign(blocked());
    },
    update(dt) {
      if (!S.on) return;
      if (S.fixHeavy) { S.fixHeavy = false; if (!inventory.carry) player.st.carryHeavy = false; }
      if (inside()) return;
      lostHands();
      hintCheck();
      // the counter
      const b = blocked();
      scene.sign(b);
      const m = time.minutes;
      if (S.lastMin === null) S.lastMin = m;
      if (b) {
        S.counterMin += Math.max(0, m - S.lastMin);
        if (!S.counterGiven && S.counterMin >= (P.balcaoAtencaoMin ?? 20)) { S.counterGiven = true; hub.threats.attention(1, 'promotor-balcao'); }
      } else S.counterMin = 0;
      S.lastMin = m;
      if (!S.active) return;
      // the jumps
      const week = S.plan?.week ?? weekOfNight(progression.st.day);
      const need = jumpSeconds(cal, week);
      for (const t of movers()) {
        const c = S.c[t];
        if (c.parada === 0 && S.gate) continue;
        const { d, s } = sense(t);
        if (!mayJump(c.parada, s, cal)) continue;
        c.timer += dt;
        if (customerNear(d.x, d.z)) continue;
        if (S.urge && c.parada === 0) { S.urge = false; jump(t, { owned: true }); break; }     // the premiere's beat (night 18): the event holds the turn
        if (c.timer >= need && hub.threats.canStart('promotores').ok) { jump(t); break; }
      }
    },
    /** 06:00: a board out on the trail goes one stop further by the next night, one night more out. */
    settle() {
      if (!S.active) return;
      for (const t of CUTOUTS) { const c = S.c[t]; if (c.carried && c.from) { c.parada = c.from.parada; } }
      const L = lim();
      L.prom = L.prom.map((p) => (S.c[p.tipo]?.parada > 0 ? overnight({ ...p, parada: S.c[p.tipo].parada }) : { ...p, parada: S.c[p.tipo]?.parada ?? p.parada }));
    },
    whyNotNow: () => null,
    /** "Save now": where each board stands (or, in the hands, where it was picked up), its clock of light, its sleep; tonight's leavers. */
    snapshotState() {
      const r = {};
      for (const t of CUTOUTS) {
        const c = S.c[t], f = c.carried && c.from ? c.from : c;
        r[t] = { p: f.parada, x: +(+f.x || 0).toFixed(3), z: +(+f.z || 0).toFixed(3), ry: +(+f.ry || 0).toFixed(3), l: +c.timer.toFixed(2), d: Math.round(c.sleep > -1e8 ? c.sleep : -9999), c: c.carried ? 1 : 0 };
      }
      return { r, lv: S.leaving.join(','), g: S.gate ? 1 : 0, b: Math.round(S.counterMin), a: S.counterGiven ? 1 : 0 };
    },
    restoreState(s) {
      if (!s || typeof s !== 'object' || !s.r) return;
      if (typeof s.lv === 'string') S.leaving = s.lv.split(',').filter((t) => CUTOUTS.includes(t));
      S.gate = s.g === 1; S.counterMin = Number(s.b) || 0; S.counterGiven = s.a === 1;
      for (const t of CUTOUTS) {
        const q = s.r[t]; if (!q) continue;
        const c = S.c[t];
        c.parada = Math.max(0, Math.min(LAST, Math.floor(Number(q.p) || 0)));
        c.timer = Math.max(0, Number(q.l) || 0); c.sleep = Number.isFinite(Number(q.d)) && Number(q.d) > -9999 ? Number(q.d) : -1e9;
        c.carried = false; c.from = null;
        if (q.c === 1) S.fixHeavy = true;           // it was in the hands: it is back on the floor where it was picked up (the player's slowness goes with it)
        const r = rec(t);
        if (c.parada > 0 || r) setRec(t, c.parada, r ? r.noitesFora : 0);
        const at = c.parada > 0 && Number.isFinite(Number(q.x)) ? { x: Number(q.x), z: Number(q.z), ry: Number(q.ry) || 0 } : null;
        lay(t, at);
      }
    },
    reset() {
      if (inventory.carry?.kind === 'recorte') letGo();
      S.on = false; S.active = false; S.c = fresh();
      scene.reset(); rack.show(false);
    },
    describe() {
      return {
        ligado: S.on, ativo: S.active, estreiaEspera: S.gate, saemHoje: [...S.leaving], balcaoTravado: blocked(), balcaoMin: Math.round(S.counterMin), atencaoDada: S.counterGiven,
        recortes: Object.fromEntries(CUTOUTS.map((t) => { const c = S.c[t]; return [t, { parada: c.parada, relogio: Math.round(c.timer * 10) / 10, dorme: c.parada === 0 && time.minutes < c.sleep, nasMaos: c.carried, sorriso: scene.smile(t), visivel: scene.shown(t) }]; })),
        modelos: models.active,
      };
    },
    // ---- for the checks and the film mode (never needed to play)
    get state() { return S; },
    scene, rack, models, blocked, stopOf, seen,
    /** Stands `t` on stop `k` now (out of the rack), as if it had walked there. */
    force(t, k) { const c = S.c[t]; if (!c) return false; if (c.carried) letGo(); c.carried = false; c.parada = Math.max(0, Math.min(LAST, k | 0)); c.timer = 0; const r = rec(t); if (c.parada > 0 || r) setRec(t, c.parada, r ? r.noitesFora : 0); if (!S.leaving.includes(t)) S.leaving.push(t); lay(t); return true; },
    jumpNow: (t) => jump(t),
  };
  return api;
}
