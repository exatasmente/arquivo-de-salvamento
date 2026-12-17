// The liminal expansion (entities and spaces that change the station when nobody looks): the aggregator the game builds once. Design:
// the channel's design document (not in this repository); the numbers are in data/liminar/calendario.pt-BR.json.
//
//   const liminar = createLiminar(bus, ctx);     // game.js, after the systems it reads
//   liminar.inside        true while the player is in a space: game.js then does not step the outside world (tasks, customers, events, the Sun...)
//   liminar.update(dt, simT)   every frame of the night (game.js)
//
// What is here (part 0, the base): the plan of the night (rules.js), the arbiter (threats.js), the breakers (breakers.js), the spaces' common mechanics
// (spaces.js), the way the new pieces enter the station (scenes/liminar/attach.js) and the card (`run.lim`, `snap.lim`). What is NOT here, and is built
// by the other parts into the files that are already waiting for them: substitute.js, promoters.js, voice.js (the three entities) and space-a.js,
// space-b.js, space-c.js, space-d.js (the four spaces). Each of those files exports one `create…(bus, ctx, hub)` that returns `null` until it is built;
// what it returns is mounted here (the contract is written at the top of each stub).
//
// `ctx` (second argument; the same object is given to every part): world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression,
// sanity, entity, events, customers, traffic, tasks, chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign,
// medication, audioSys, nonexistent, branches, prep, mirror, save, shift, data (= CTX_KEYS below). Not in it: `dayoff` (made later) and the `liminar` itself (use `hub`).
//
// Everything is a function of the seed and of the game clock. `entity.js`, `customers.js`, `scenes/posto.js`, `closing.js` are not touched.
import { nightPlan, cleanLim, cleanSnapLim, LIM_VERSION } from './rules.js';
import { createThreats } from './threats.js';
import { createBreakers } from './breakers.js';
import { createSpaces } from './spaces.js';
import { createAttach } from '../../scenes/liminar/attach.js';
import { getNav } from '../nav.js';
import { createSubstitute } from './substitute.js';
import { createPromoters } from './promoters.js';
import { createVoice } from './voice.js';
import { createSpaceA } from './space-a.js';
import { createSpaceB } from './space-b.js';
import { createSpaceC } from './space-c.js';
import { createSpaceD } from './space-d.js';

/** Exactly what `ctx` carries (game.js builds it after all of these exist; no part edits game.js or this file to get a system). `weather` and `shift` are there too. */
export const CTX_KEYS = ['world', 'render', 'input', 'opts', 'rules', 'kit', 'interaction', 'inventory', 'ui', 'time', 'player', 'progression', 'sanity', 'entity', 'events', 'customers', 'traffic', 'tasks', 'chores', 'closing', 'cameras', 'narrative', 'office', 'lighting', 'weather', 'goals', 'hoses', 'cash', 'secrets', 'coffee', 'campaign', 'medication', 'audioSys', 'nonexistent', 'branches', 'prep', 'mirror', 'save', 'shift', 'data'];
export const NOT_HERE = 'Não dá para salvar daqui.';

export function createLiminar(bus, ctx) {
  const { progression, time, world, render, player, sanity, entity } = ctx;
  const L = ctx.data?.liminar || {};
  const cal = L.calendario || { estreias: [] };
  let plan = nightPlan(cal, 1, 1);

  const threats = createThreats(bus, { entity, events: ctx.events, progression, time, ui: ctx.ui, cal });
  const breakers = createBreakers(bus, { world, interaction: ctx.interaction, inventory: ctx.inventory, chores: ctx.chores, ui: ctx.ui, inside: () => spaces.inside !== null, texts: L.breakers || {} });
  const attach = createAttach(world, render, { onNav: () => getNav(world, player).rebuild() });
  const hub = { rules: cal, threats, breakers, spaces: null, attach, plan: () => plan, lim: () => progression.st.lim, data: L };
  const spaces = createSpaces(bus, ctx, hub);
  hub.spaces = spaces;

  // the parts: each returns null until it is built
  const kids = [];
  const mount = (name, make) => { const k = make(bus, ctx, hub); if (k) kids.push({ name, k }); return k; };
  const substitute = mount('substituto', createSubstitute), promoters = mount('promotores', createPromoters), voice = mount('voz', createVoice);
  for (const make of [createSpaceA, createSpaceB, createSpaceC, createSpaceD]) { const sp = make(bus, ctx, hub); if (sp) spaces.register(sp); }
  const each = (fn) => { for (const { name, k } of kids) { try { fn(k, name); } catch (e) { console.error('liminar', name, e); } } };

  // Inside a space the base's objective, the goal marker and the coach ("Meia-noite. Abra o caixa...") are about the shop outside: they are put out of
  // sight (only `visibility`, so the hidden state and the timers they keep go on untouched) and come back when the player is out.
  let hudQuiet = false;
  const quietHud = (on) => {
    if (on === hudQuiet) return; hudQuiet = on;
    for (const k of ['obj', 'coach', 'goal']) { const e = ctx.ui?.el?.[k]; if (e) e.style.visibility = on ? 'hidden' : ''; }
  };

  const info = () => ({ day: progression.st.day, week: progression.st.week, sanity: sanity.value, minutes: time.minutes, plan, sol: entity.state });

  function beginNight(day = progression.st.day) {
    plan = nightPlan(cal, day, progression.st.seed);
    threats.beginNight(); spaces.beginNight(plan);
    each((k) => k.beginNight?.(plan));
  }
  bus.on('shift:open', (day) => beginNight(day));
  bus.on('night:settle', () => api.settle());      // 06:00, before the night is counted (shift.js close)

  const api = {
    ctx,
    threats, breakers, spaces, attach, substitute, promoters, voice, cal,
    get plan() { return plan; },
    /** The run's part (the whole campaign): progression.st.lim. */
    get lim() { return progression.st.lim; },
    /** True from the first frame of the way into a space to the last of the way out: game.js does not step the outside world. */
    get inside() { return spaces.away; },
    get hidesCameras() { return spaces.hidesCameras; },
    /** 0..1: the black of the cut when going in or out (game.js mixes it into the picture's fade). */
    get black() { return spaces.black; },
    beginNight,
    update(dt, simT) {
      threats.update(dt); breakers.update();
      attach.update(simT, dt);
      spaces.update(dt, simT, info());
      quietHud(spaces.away);
      if (!spaces.away) each((k) => k.update?.(dt, simT, info()));
    },
    /** 06:00, before the night is counted: what the parts owe the night (errors, the counter `sub`). */
    settle() { each((k) => k.settle?.()); },
    /** Lines the manager adds to the 05:50 call. */
    callLines() { const out = []; each((k) => { const l = k.callLines?.(); if (l) out.push(...l); }); return out; },
    /** Lines the clipboard shows under the tasks. */
    sheetLines() { const out = []; each((k) => { const l = k.sheetLines?.(); if (l) out.push(...l); }); for (const id of spaces.ids()) { try { const l = spaces.get(id).sheetLines?.(); if (l) out.push(...l); } catch (e) { console.error('liminar sheetLines', id, e); } } return out; },
    /** Why "save now" is refused (null when it is not): in a space, or what a part says. */
    whyNotNow() {
      if (spaces.away) return NOT_HERE;
      let why = null; each((k) => { if (!why) why = k.whyNotNow?.() || null; });
      return why;
    },
    /** "Save now": the breakers (all of them and who put them off), the Sun's attention given tonight, the armed windows, and what each part keeps. */
    snapshotState() {
      const sp = spaces.snapshotState();
      const out = { v: LIM_VERSION, disj: breakers.snapshotState(), atencao: threats.snapshotState().atencao, arm: sp.arm };
      if (Object.keys(sp.sp).length) out.esp = sp.sp;
      each((k, name) => { const s = k.snapshotState?.(); if (s) out[{ substituto: 'sub', promotores: 'prom', voz: 'voz' }[name]] = s; });
      return out;
    },
    /** Lays a saved moment back, AFTER the tasks (the faults of the board come back through `chores.respawn`, and what the player or the Substitute put off comes back here). */
    restoreState(s) {
      s = cleanSnapLim(s);
      breakers.restoreState(s.disj);
      threats.restoreState({ atencao: s.atencao });
      spaces.restoreState({ arm: s.arm, sp: s.esp });
      each((k, name) => { const v = s[{ substituto: 'sub', promotores: 'prom', voz: 'voz' }[name]]; if (v) k.restoreState?.(v); });
    },
    /** The night is over or abandoned (the title, the extra Sunday, an ending): everything is put away. */
    reset() { spaces.reset(); threats.reset(); quietHud(false); each((k) => k.reset?.()); },
    /** For the readable block of the exported card: the counters and what is armed. Never an answer. */
    debug() { const l = cleanLim(progression.st.lim); return { sub: l.sub, prom: l.prom.map((p) => ({ ...p })), abandonos: l.abandonos, vistos: { ...l.vistos }, armadas: spaces.armedIds(), dentro: spaces.inside }; },
    describe() { return { plano: plan, ameaca: threats.describe(), disjuntores: breakers.describe(), espacos: spaces.describe(), pecas: api.attach.describe(), partes: kids.map((x) => x.name), lim: cleanLim(progression.st.lim) }; },
  };
  return api;
}
