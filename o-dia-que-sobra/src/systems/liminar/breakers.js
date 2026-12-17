// The breakers of the board, as the expansion needs them (design, 8.1).
//
// 1. The player's own switch for two areas, the shop (`loja`) and the stock room (`estoque`): `liminar-disjuntor-loja` and `liminar-disjuntor-estoque`.
//    Held for 1.6 s with the board's door open, like the yard's and the sign's (closing.js `breakerTarget`, secrets.js), but ENABLED ALL NIGHT: it has no
//    `S.on` (the flag inside `createClosing`, "the closing has begun"), because a whole shift needs light and dark by choice. `closing.js` is not touched
//    and does not know this file: `fecha-patio` and `fecha-sinal` read only `cobertura` and `placa`, so the closing is the same with the shop lit or dark.
// 2. Who switched each one off (`mark`, `by`, `byChoice`): the player (`'jogador'`), the Substitute (`'substituto'`) or nobody we know (an event or a
//    fault: `chores.spawnBreaker`, the storm). The three are told apart because only the player's dark shop is worth danger 3 (`world.danger`).
//    The two ways never cross on one area: `chores.js` (spawnBreaker) and `weather.js` (tripBreaker) only trip an area that is on, so a shop the player
//    put out is not tripped again (`chores.trip('loja')` answers false: no task, no `down`), and a shop that fell by a fault cannot be switched by
//    this action (`chores.isTripped`): the player mends it with the task `Religar o disjuntor`, as before.
// 3. What "save now" keeps (`snapshotState` / `restoreState`): every breaker, on or off, and who put it off.
//
// There is no `reset()`: `chores.clear()` puts every breaker back on at every opening and closing of a shift (`chores.js:407`, from `shift.js`), and the
// mark of an area that is on is nothing. To make sure that a mark never outlives its switch, the board's `setOn` is wrapped here: any change through it
// forgets the old author (the author is written after, by `mark`).
export const AREAS = ['loja', 'estoque'];

export function createBreakers(bus, { world, interaction, inventory, chores, ui, inside = () => false, texts = {} }) {
  const br = world.posto.breakers;
  const marks = new Map();                                   // area -> 'jogador' | 'substituto'
  const T = { rotulo: {}, dica: 'Segure o botão para mexer no disjuntor.', segundos: 1.6, ...texts };
  const sfx = (n, o = {}) => bus.emit('sfx', n, o);

  // ---- who switched it off
  if (br && !br.__liminar) {
    const raw = br.setOn;
    br.setOn = (area, v) => { const r = raw(area, v); if (r) marks.delete(area); return r; };   // a switch changed by anyone forgets the author; `mark` writes it again
    br.__liminar = true;
  }
  /** `por` is 'jogador' or 'substituto'; call it right AFTER `br.setOn(area, false)`. Returns false (and writes nothing) when the area is on. */
  function mark(area, por) {
    if (!AUTHORS.includes(por) || !br || br.isOn(area)) return false;
    marks.set(area, por);
    return true;
  }
  /** 'jogador' | 'substituto' | null. An area that is on has no author; an area off with no mark was tripped by an event or a fault. */
  function by(area) {
    if (!br || br.isOn(area)) { marks.delete(area); return null; }
    return marks.get(area) ?? null;
  }
  const byChoice = (area) => by(area) === 'jogador';

  // ---- the player's switch for the shop and the stock room
  /** What the held button does once the 1.6 s are full: on -> off (marked 'jogador'), off -> on. It does nothing for an area that fell by a fault. */
  function toggle(area) {
    if (!br || chores.isTripped(area)) return false;
    const off = br.isOn(area);
    br.setOn(area, !off);
    if (off) mark(area, 'jogador');
    sfx('disjuntor', { pos: world.at('quadroForca', 1.3).toArray() });
    bus.emit('liminar:disjuntor', area, !off, 'jogador');
    return true;
  }
  function register(area) {
    const P = { p: 0 };
    const txt = T.rotulo[area] || { apagar: `Apagar a luz (${area}) (segure)`, religar: `Religar a luz (${area}) (segure)` };
    const box = () => world.aimBox('disjuntor-' + area, 0.06);
    interaction.register({
      id: 'liminar-disjuntor-' + area, reach: 2.6, priority: 2.4,
      aim: () => ({ box: box() }),
      enabled: () => world.board.open && !inventory.carry && !chores.isTripped(area) && !inside() && !ui.modalOpen,
      label: () => ({ text: br.isOn(area) ? txt.apagar : txt.religar, hold: true }),
      tap: () => bus.emit('hint', T.dica),
      hold: {
        start() { P.p = 0; },
        update(dt, t) {
          if (t < 0.15) return;
          P.p = Math.min(1, P.p + dt / T.segundos);
          if (P.p >= 1) {
            P.p = 0;
            toggle(area);
          }
        },
        end() { P.p = 0; },
        progress: () => P.p,
      },
    });
  }
  if (br) for (const a of AREAS) if (world.interactable('disjuntor-' + a)) register(a);

  // ---- the danger rule of the shop (world.danger asks every rule and takes the highest)
  world.dangerRules = world.dangerRules || [];
  world.dangerRules.push((area) => (area && area.id === 'loja' && byChoice('loja') ? 3 : 0));

  return {
    mark, by, byChoice, toggle, areas: AREAS,
    /** Every breaker of the board, for "save now": { loja: { on, por }, ... }. */
    snapshotState() { const out = {}; if (br) for (const a of br.areas) out[a] = { on: br.isOn(a), por: by(a) }; return out; },
    /** Lays a saved board back (after the tasks: the faults come back through `chores.respawn`, what the player or the Substitute switched off comes back here). */
    restoreState(s) {
      if (!br || !s) return;
      for (const a of br.areas) {
        const d = s[a]; if (!d || chores.isTripped(a)) continue;
        br.setOn(a, d.on !== false);
        if (d.on === false && AUTHORS.includes(d.por)) mark(a, d.por);
      }
    },
    /** Frame step: forgets the author of an area that came back on (the wrapper does it too; this is the belt). */
    update() { for (const a of [...marks.keys()]) if (br.isOn(a)) marks.delete(a); },
    describe() { const o = {}; if (br) for (const a of br.areas) o[a] = br.isOn(a) ? 'ligado' : `desligado (${by(a) || 'evento ou falha'})`; return o; },
  };
}
const AUTHORS = ['jogador', 'substituto'];
