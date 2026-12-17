// C: the shop that stretches (design 7.3). Kind 'planta': the player never goes "inside"; the plan of the shop changes in place, only when nobody looks.
//
// When: night 23 (the premiere, armed by the event `loja-estica` or by the clock at 01:30) and, in other nights the plan allows, only after the Sun's attention
// reached `atencaoMin`. Each stretch needs: the shop empty of customers, the Sun not hunting (the arbiter), the player not seeing the shop (outside it, or looking
// away from what changes) for `foraDoConeSeg` seconds in a row, and no one standing where a wall is going to be. Two levels, a gap between them.
// What changes: scenes/liminar/loja-estica.js (extra gondolas in rows; the counter, register, scanner and monitor go back to the south). The nav is rebuilt
// with `attach.rebuildNav()` (nav.rebuild, never edited here); the time it takes is kept in `describe().navMs`.
// The cost: -3 of sanity the first time per night that the player sees the shop bigger (never for the effect itself). The first time in the game, one hint.
// How it is undone: the shop's breaker (liminar-disjuntor-loja, by the player's choice) off for `escuroSeg` seconds takes the plan back to normal, in the dark.
// The state: the level (snapshotState/restoreState); every night and 06:00 put the plan back at 0.
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['espacos-c']). `hub`: { rules (the calendar), threats, breakers, spaces, attach, plan(), lim() }.
import { createStretchedShop } from '../../scenes/liminar/loja-estica.js';

const SHOP = { x: [2.1, 15.9], z: [3.1, 11.9] };
const inShop = (x, z, m = 0) => x > SHOP.x[0] - m && x < SHOP.x[1] + m && z > SHOP.z[0] - 1 - m && z < SHOP.z[1] + m;

export function createSpaceC(bus, ctx, hub) {
  const { world, render, player, progression, sanity, time, customers, ui } = ctx;
  const D = ctx.data?.liminar?.['espacos-c'];
  if (!D || !D.planta || !world.posto || new URLSearchParams(globalThis.location?.search || '').has('editor')) return null;
  const cal = hub.rules?.loja || {};
  const N = { foraDoConeSeg: cal.foraDoConeSeg ?? 20, atencaoMin: cal.atencaoMin ?? 4, niveis: cal.niveis ?? 2, escuroSeg: D.numeros.escuroSeg, folgaMin: D.numeros.folgaEntreNiveisMin, janelaIni: D.numeros.janelaInicioMin, margemCone: D.numeros.margemConeRad, folgaJogador: D.numeros.folgaJogadorM };
  const shop = createStretchedShop(world, render, hub.attach, D.planta);
  const S = { armed: false, unseen: 0, last: -99, noticed: false, dark: 0, navMs: 0, swaps: 0, lastWhy: '' };
  let plan = null, wasModern = false, pending = null, syncT = 0;
  shop.ready.then(() => { if (pending !== null) { const n = pending; pending = null; apply(n, 'restaura'); } });

  const shopEmpty = () => !customers.list.some((c) => !c.done && !c.inCar && c.human && inShop(c.human.root.position.x, c.human.root.position.z, 0.8));
  /** Does the player see (or may be seeing) what changes? Outside the shop: no. Inside: when something that changes is within the field of view plus a margin, or very near. */
  function sees() {
    const s = player.st;
    if (!inShop(s.x, s.z)) return false;
    const E = Math.atan(Math.tan(render.camera.fov * Math.PI / 360) * render.camera.aspect) + N.margemCone;
    for (const [x, z] of D.pontosVista) {
      const dx = x - s.x, dz = z - s.z, ang = Math.atan2(-dx, -dz) - s.yaw;
      if (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < E || Math.hypot(dx, dz) < 2.2) return true;
    }
    return false;
  }
  /** None of the new walls (nor the room to turn round them) on the player. */
  function clearOf(rects) {
    const s = player.st, m = N.folgaJogador;
    for (const r of rects) if (s.x > r[0] - m && s.x < r[2] + m && s.z > r[1] - m && s.z < r[3] + m) return false;
    return true;
  }
  /** The counter's band at level n (its place then) free of the player. */
  function counterClear(n) {
    const s = player.st, m = N.folgaJogador, dz = shop.recuo(n);
    return !(s.x > 10.2 - m && s.x < 15.9 + m && s.z > 8.05 + dz - m && s.z < 8.75 + dz + m);
  }
  function apply(n, why) {
    const t0 = performance.now();
    shop.setLevel(n);
    hub.attach.rebuildNav();
    S.navMs = Math.round((performance.now() - t0) * 10) / 10; S.swaps++; S.lastWhy = why;
    bus.emit('liminar:loja', n, why);
  }
  function stretch() {
    const to = shop.level + 1;
    if (!shop.isReady || to > Math.min(N.niveis, shop.levels) || !clearOf(shop.rects(to)) || !counterClear(to)) return false;
    apply(to, 'estica'); S.last = time.minutes; S.unseen = 0; S.noticed = false;
    // a far, low creak of wood, only when the player is outside the shop: a cue he can hear and go and check
    if (!inShop(player.st.x, player.st.z)) bus.emit('sfx', 'porta_range', { pos: [13, 1, 8.5], opts: { dur: 0.9, gain: 0.35 } });
    return true;
  }
  function shrink() {
    if (!shop.level || !counterClear(0)) return false;
    apply(0, 'desfaz'); S.last = time.minutes; S.noticed = false;
    return true;
  }
  /** Seeing the shop bigger: -3 once a night; the hint once in the game. */
  function notice() {
    if (S.noticed || !shop.level || !world.posto.breakers.isOn('loja') || !inShop(player.st.x, player.st.z) || !sees()) return;
    S.noticed = true;
    sanity.add(D.numeros.sanidadePerceber, 'loja-estica');
    if (!progression.hasFlag(D.flags.vista)) { progression.flag(D.flags.vista); bus.emit('hint', D.textos.primeiraVez); }
    bus.emit('liminar:loja-percebida', shop.level);
  }

  bus.on('liminar:loja-arma', () => { S.armed = true; });
  const reset = () => { if (shop.level) apply(0, 'reinicia'); S.unseen = 0; S.dark = 0; S.noticed = false; S.last = -99; };
  bus.on('night:settle', () => { S.armed = false; reset(); });

  return {
    id: 'c', kind: 'planta', hidesCameras: false,
    beginNight(p) { plan = p; reset(); S.armed = false; },
    canArm: () => false,
    update(dt) {
      // the models of the new picture arrive late (or the look changes): their meshes take the counter's place now
      const modern = Boolean(world.posto.store?.active);
      syncT -= dt;
      if (modern && (!wasModern || (shop.level && syncT <= 0))) { shop.sync(); syncT = 0.5; }   // (idempotent: it writes the place, never adds to it)
      wasModern = modern;
      const pl = plan || hub.plan();
      if (!pl || !pl.espacos?.c) return;
      const m = time.minutes;
      if (hub.breakers.byChoice('loja')) {                 // the undo: the shop dark by the player's choice long enough (the camera is down; the Sun may come)
        S.dark += dt;
        if (S.dark >= N.escuroSeg && shop.level) shrink();
        S.unseen = 0;
        return;
      }
      S.dark = 0;
      if (!S.armed && m >= N.janelaIni) S.armed = true;
      if (!S.armed) return;
      notice();
      if (shop.level >= Math.min(N.niveis, shop.levels)) return;
      const premiere = pl.estreia?.peca === 'loja';
      const gate = hub.threats.allowed('espaco').ok && shopEmpty() && !ui.modalOpen && (premiere || progression.ties.sol >= N.atencaoMin)
        && m < 5 * 60 + 20 && (shop.level === 0 || m - S.last >= N.folgaMin);
      if (gate && !sees()) S.unseen += dt; else S.unseen = 0;
      if (S.unseen >= N.foraDoConeSeg) stretch();
    },
    /** For the film mode and the tests: put the plan at a level now, whatever the conditions. */
    force(n) { if (!shop.isReady) { pending = Math.max(0, Math.min(shop.levels, n | 0)); return shop.level; } apply(Math.max(0, Math.min(shop.levels, n | 0)), 'forcado'); return shop.level; },
    get level() { return shop.level; },
    reset,
    snapshotState() { return shop.level || S.armed ? { n: shop.level, ar: S.armed ? 1 : 0, nt: S.noticed ? 1 : 0 } : null; },
    restoreState(s) {
      const n = Math.max(0, Math.min(shop.levels, Number(s?.n) | 0));
      S.armed = Boolean(s?.ar); S.noticed = Boolean(s?.nt); S.unseen = 0; S.dark = 0; S.last = time.minutes;
      if (!shop.isReady) pending = n;                      // the gondolas are not built yet: applied as soon as they are
      else if (n !== shop.level) apply(n, 'restaura');
    },
    describe() { return { nivel: shop.level, armada: S.armed, semVer: Math.round(S.unseen * 10) / 10, escuroSeg: Math.round(S.dark * 10) / 10, percebida: S.noticed, navMs: S.navMs, trocas: S.swaps, ...shop.describe() }; },
  };
}
