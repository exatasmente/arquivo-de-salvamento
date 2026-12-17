// The liminal spaces' common mechanics (design, 7.0 and 10.4): armed windows, going in and out, the cut, the Sun's truce, the pace of the clock, the
// floor of 05:20. The four spaces (space-a.js, space-b.js, space-c.js, space-d.js) are pieces that register here and say what changes inside;
// this file says WHEN and HOW the player goes in and comes out, the same for all of them.
//
// The outside world stops while the player is in a space: `game.js` does not call the updates of the outside (tasks, chores, closing, traffic,
// customers, nonexistent, narrative, events, branches, prep, the Sun, and the cameras when the piece hides them) while `inside` is set. The clock
// goes on (`time.step`): that is the price. Nothing is frozen by an API (there is none); a customer's patience does not run because `customers.update`
// is not called. A recurring person must never be left to the clock: `arm` refuses while one is still to come (`rules.pendingRecurring`).
//
// A space is an object `{ id, kind, hidesCameras, beginNight(plan), update(dt, simT, info), canArm(info), enter(), exit(why), snapshotState(), restoreState(s), describe() }`:
//   id            'a' | 'b' | 'c' | 'd'
//   kind          'lugar' (the player goes there: A, B, D) or 'planta' (the plan of the shop changes in place: C; it is never "inside")
//   hidesCameras  true for B and D (the cameras are not updated or drawn there); false for A (the six cameras get `cameras.fail` every second instead)
//   beginNight    a new night starts (plan = rules.nightPlan): forget the nights before
//   canArm(info)  the live conditions of 7.x ({ night, week, sanity, minutes, ... } in `info`): true when the space may be armed now; spaces.js asks once a second
//   enter()       called under the cut, once, when the player goes in: build the place, move the player, set the light, ask `spaces.setRate(5)` if it hurries the clock
//   exit(why)     called under the cut, once, when the player comes out: undo exactly what `enter` did ('porta' | 'piso' | 'fim')
//   update(dt, simT, info)  every frame of the night; `info.inside` says if the player is in it
// A part that has not been built yet leaves its stub: it registers nothing and no space of that name opens.
import { CLOSE_RATE } from '../closing.js';
import { FLOOR_MIN, pendingRecurring, afterFloor } from './rules.js';

const CUT = 0.4;                // seconds of the black that hides the swap (0.2 up, 0.2 down)

export function createSpaces(bus, ctx, hub) {
  const { time, entity, ui, player, progression, data, customers, closing, events } = ctx;
  const reg = new Map();        // id -> space
  const armed = new Map();      // id -> { at, until|null, by: 'janela' | 'voz' }
  let inside = null;            // the id of the space the player is in (or is going into), or null
  let trans = null;             // { kind: 'enter' | 'exit', id, t, swapped, why }
  let rate = null, probeT = 0, black = 0, entered = 0;
  const lim = () => progression.st.lim;
  const cur = () => (inside ? reg.get(inside) : null);

  /** Registers a space (the parts do it from their `create` function, through the aggregator). */
  function register(space) { if (space && space.id) reg.set(space.id, space); return space; }
  const isArmed = (id) => armed.has(id);

  /** Why a space cannot be armed now (null when it can): the S4 guard, the floor, the Sun, a space already open. */
  function whyNotArm(id, { ignoreRecurring = false } = {}) {
    if (!reg.has(id)) return 'sem-espaco';
    if (afterFloor(time.minutes)) return 'piso';
    if (inside) return 'dentro';
    if (!hub.threats.allowed('espaco').ok) return 'sol';
    if (!ignoreRecurring && pendingRecurring(data, progression.st.day, customers.nightRecurring, time.minutes, { seen: (e) => progression.hasSeen(e), eventHasScript: (e) => (data.events || []).some((q) => q.id === e && q.roteiro) }).length) return 'recorrente';
    return null;
  }
  /** Arms the space `id` (the player may now go in): `by` 'janela' (the night's own conditions) or 'voz'. `until`: the minute the window closes, or null. */
  function arm(id, { until = null, by = 'janela', ignoreRecurring = false } = {}) {
    const why = whyNotArm(id, { ignoreRecurring });
    if (why) return false;
    if (armed.has(id)) { if (until !== null) armed.get(id).until = until; return true; }
    armed.set(id, { at: time.minutes, until, by });
    reg.get(id).onArm?.({ until, by });
    bus.emit('liminar:armado', id, by);
    return true;
  }
  function disarm(id) { if (!armed.delete(id)) return false; reg.get(id)?.onDisarm?.(); bus.emit('liminar:desarmado', id); return true; }

  /** May the player go into `id` now? { ok, why }. */
  function canEnter(id) {
    const sp = reg.get(id);
    if (!sp || sp.kind === 'planta') return { ok: false, why: 'sem-espaco' };
    if (!armed.has(id)) return { ok: false, why: 'nao-armado' };
    if (inside || trans) return { ok: false, why: 'dentro' };
    if (afterFloor(time.minutes)) return { ok: false, why: 'piso' };
    const a = hub.threats.allowed('espaco'); if (!a.ok) return a;
    if (ui.modalOpen) return { ok: false, why: 'modal' };
    if (entity.hidden) return { ok: false, why: 'escondido' };
    return { ok: true, why: null };
  }
  /** The player goes in (the door was opened and crossed). Returns true when the way in started. The player's choice wins over any pressure in hand. */
  function enter(id) {
    if (!canEnter(id).ok) return false;
    inside = id; trans = { kind: 'enter', id, t: 0, swapped: false };
    hub.threats.force('espaco', 7200);
    return true;
  }
  /** The player comes out, by the door he went in by. `why`: 'porta' (his choice), 'piso' (05:20), 'fim' (the space ended itself). Returns true when it started. */
  function exit(why = 'porta') {
    if (!inside || trans) return false;
    trans = { kind: 'exit', id: inside, t: 0, swapped: false, why };
    return true;
  }

  /** The pace of the clock inside a space (A: x5). `restoreRate` puts it back (1, or the closing's pace after 05:00). */
  function setRate(k) { rate = k; time.setRate(k); }
  function restoreRate() { rate = null; time.setRate(closing?.on ? CLOSE_RATE : 1); }

  function afterExit(id, why) {
    // the hunt that fell in the time lost starts now, from outside and far (never an ambush); and three minutes of breath
    const S = entity.S, week = progression.st.week;
    const missed = (S.hunts || []).find((h) => !h.done && time.minutes >= h.at);
    if (missed && week >= 4 && entity.state === 'ausente') { missed.done = true; S.hunt = missed; entity.force('observacao', week); }
    entity.truce(time.minutes + 3);
    hub.threats.end('espaco');
    bus.emit('liminar:saiu', id, why);
  }

  function step(dt) {
    if (!trans) return;
    trans.t += dt;
    const half = CUT / 2;
    black = trans.t < half ? trans.t / half : Math.max(0, 1 - (trans.t - half) / half);
    if (!trans.swapped && trans.t >= half) {
      trans.swapped = true;
      const sp = reg.get(trans.id);
      if (trans.kind === 'enter') {
        entity.ent.root.visible = false; entered = time.minutes;
        const l = lim(); if (l) l.vistos[trans.id] = Math.min(99, (l.vistos[trans.id] || 0) + 1);
        try { sp.enter(); } catch (e) { console.error('liminar enter', trans.id, e); }
        bus.emit('liminar:entrou', trans.id);
      } else {
        try { sp.exit(trans.why); } catch (e) { console.error('liminar exit', trans.id, e); }
        restoreRate();
      }
    }
    if (trans.t >= CUT) {
      const t = trans; trans = null; black = 0;
      if (t.kind === 'exit') { const id = t.id; inside = null; afterExit(id, t.why); }
    }
  }

  return {
    register, get: (id) => reg.get(id) || null, ids: () => [...reg.keys()],
    arm, disarm, isArmed, armedIds: () => [...armed.keys()], whyNotArm, canEnter, enter, exit, setRate, restoreRate,
    get inside() { return inside; },
    /** True from the first frame of the way in to the last of the way out: the outside world is not stepped. */
    get away() { return Boolean(inside); },
    get hidesCameras() { return Boolean(inside && cur()?.hidesCameras); },
    get black() { return black; },
    get rate() { return rate; },
    get stayedMin() { return inside ? time.minutes - entered : 0; },
    beginNight(plan) {
      armed.clear(); inside = null; trans = null; black = 0; rate = null; probeT = 0;
      for (const sp of reg.values()) sp.beginNight?.(plan);
    },
    /** Every frame of the night. Outside: the windows (a closed window disarms), the live conditions once a second. Inside: the floor of 05:20. */
    update(dt, simT, info = {}) {
      step(dt);
      const m = time.minutes;
      for (const [id, a] of armed) if (a.until !== null && m > a.until && inside !== id) disarm(id);
      if (afterFloor(m)) {
        for (const id of [...armed.keys()]) if (inside !== id) disarm(id);
        if (inside && !trans) exit('piso');        // the floor: whoever is still inside comes out by the door they went in by, with a short cut
      }
      if (inside) { cur()?.update?.(dt, simT, { ...info, inside: true }); return; }
      for (const sp of reg.values()) sp.update?.(dt, simT, { ...info, inside: false });
      if ((probeT -= dt) <= 0) {
        probeT = 1;
        for (const [id, sp] of reg) if (!armed.has(id) && sp.kind !== 'planta' && sp.canArm && !whyNotArm(id) && sp.canArm({ ...info, minutes: m })) arm(id, { until: sp.windowEnd?.() ?? null });
      }
    },
    snapshotState() { return { arm: [...armed].map(([id, a]) => ({ id, until: a.until, by: a.by })), sp: Object.fromEntries([...reg].map(([id, sp]) => [id, sp.snapshotState?.() ?? null]).filter(([, v]) => v !== null)) }; },
    restoreState(s) {
      armed.clear();
      for (const a of s?.arm || []) if (reg.has(a.id) && reg.get(a.id).kind !== 'planta') armed.set(a.id, { at: time.minutes, until: a.until ?? null, by: a.by || 'janela' });
      for (const [id, v] of Object.entries(s?.sp || {})) reg.get(id)?.restoreState?.(v);
    },
    reset() {
      if (inside) { try { cur()?.exit?.('fim'); } catch (e) { console.error('liminar reset', e); } }
      armed.clear(); inside = null; trans = null; black = 0; if (rate !== null) restoreRate(); rate = null;
    },
    describe() { return { dentro: inside, armados: [...armed].map(([id, a]) => ({ id, ate: a.until, por: a.by })), registrados: [...reg.keys()], piso: FLOOR_MIN, taxa: rate, transicao: trans ? trans.kind : null }; },
  };
}
