// B: the punch card corridor (design 7.2, with the common mechanics of 7.0). A rule of its own: two clocks that meet, and the shift siren.
//
//   When it is armed: week 3 on, night 15 on, the stockroom door with the Sun's sticker on it (left by `adesivo-estoque`, night 7), sanity under 70,
//   01:00 to 04:30, the Sun away, at most once a night and never two nights running; or a Voice of Heitor obeyed (part 3: `spaces.arm('b', { by: 'voz' })`).
//   The night's own arming is the event `corredor-armar` (data/liminar/eventos-corredor.json, events/corredor-armar.js): it arms, it never runs anything.
//   The sign: three pulses of the stockroom's lamp and a punch clock's clack. The door then opens onto a long corridor instead of the stockroom;
//   it can be shut again (2 of sanity, and the corridor is gone for the night).
//
//   Inside (scenes/liminar/corredor.js): one segment of 24 m. Each time the player crosses the far door (a LAP) he is back at the start, the card in
//   the punch clock goes one hour on, the wall clock one hour back, and the shift outside one hour on (`time.skip`, every minute still ticks).
//   At the start the card is at H (the hour) and the clock at H + 2 or H + 4 (drawn from the seed). When they show the same hour the shift siren
//   sounds twice, the Sun's poster is gone and the door the player came in by is unlocked for 25 s: turn round and go out. Whoever walks on
//   starts the count again: the card passes the clock and they meet again only six laps later (rules.corridorClocks / nextSiren), i.e. the night.
//   Sanity -3 going in, -1 a lap. No enemy and no Sun in there; saving is refused (spaces.js); from 05:20 the floor takes the player out (spaces.js).
//
// `ctx` carries exactly: world, render, input, opts, rules, kit, interaction, inventory, ui, time, player, progression, sanity, entity, events, customers, traffic, tasks,
// chores, closing, cameras, narrative, office, lighting, weather, goals, hoses, cash, secrets, coffee, campaign, medication, audioSys, nonexistent, branches, prep, mirror,
// save, shift, data (this part's file is data.liminar['espacos-b']). Nothing else is needed from game.js: no part edits game.js or index.js.
// `hub`: { rules (the calendar), threats (the arbiter: begin/end/canStart/attention),
// breakers (mark/by/byChoice), spaces, attach (scenes/liminar/attach.js), plan() (tonight's plan from rules.nightPlan), lim() (progression.st.lim, the run's part) }.
// B is a space: it registers with spaces.js (the aggregator does it with what this returns) and follows the contract written at the top of spaces.js.
// game.js does not call `cameras.update` nor `cameras.draw` while the player is in it (`hidesCameras`).
import { corridorClocks, parseHM, FLOOR_MIN, afterFloor } from './rules.js';
import { mulberry32 } from '../../rng.js';
import { buildCorridor, SEG, X0, ZC, HW, INNER, DOOR_W, DOOR_H, AREA, PUNCH, RACK, PAINTED, WT } from '../../scenes/liminar/corredor.js';

export const DOOR = 'porta-estoque';
const SIDE_Z = 12;                                 // the stockroom door's wall (the shop is z < 12)
const RETURN = { x: 13, z: 11.2, yaw: 0 };         // where the player comes out: in the shop, in front of the door, facing the shop
const START = { x: X0 + 0.6, yaw: -Math.PI / 2 };  // where the player stands going in: at the start, facing down the corridor (+x)
const TELEPORT_X = X0 + SEG + 0.45;

/** The event's way in (events/corredor-armar.js): the corridor of this page, once built. */
let live = null;
export const corridorHook = {
  canArm: () => Boolean(live && live.canArmNow()),
  arm: (forced = false) => Boolean(live && live.armNow(forced)),
};
const lockedWrapped = new WeakSet();

export function createSpaceB(bus, ctx, hub) {
  const { world, render, interaction, inventory, time, player, progression, sanity, entity, lighting } = ctx;
  const T = render.THREE;
  const cal = hub.rules?.corredor || {};
  const TX = (ctx.data?.liminar || {})['espacos-b'] || {};
  const tx = (k, d) => TX.textos?.[k] ?? d;
  const sfx = (n, o = {}) => bus.emit('sfx', n, o);
  const DOOR_POS = [13, 1.2, 12];

  let scene = null;             // the corridor (scenes/liminar/corredor.js), built the first time it is armed or entered
  let piece = null, farCol = null;   // its colliders and lamps in the shared lists, only while the player is in it
  const S = {
    tonight: false, armedBy: null, sign: null, signDone: false,
    inside: false, H: 0, delta: 2, lap: 0, window: 0, farK: 0, farTo: 0, startK: 0, hintT: -1, racked: 0, laps: 0, sirens: 0, exitWhy: null,
  };
  const armed = () => hub.spaces.isArmed('b');
  const night = () => progression.st.day;

  function ensure() {
    if (scene) return scene;
    scene = buildCorridor(render, { seed: progression.st.seed || 1 });
    render.scene.add(scene.root); render.scene.add(scene.stub);
    scene.setMode(render.mode);
    render.onMode?.((m) => scene.setMode(m));
    setLap(0);
    return scene;
  }
  // ---- the two clocks ------------------------------------------------------------------------------------------------------------
  const clocks = (lap) => corridorClocks(S.H, S.delta, lap, cal.horasRelogio || 12);
  const hhmm = (h) => `${String(((h % 24) + 24) % 24).padStart(2, '0')}:00`;
  function setLap(lap) {
    if (!scene) return;
    const a = clocks(lap), b = clocks(lap + 1);
    scene.main.setCard(S.H + lap); scene.main.setClock(a.relogio); scene.main.setPoster(!a.coincide);
    scene.copy.setCard(S.H + lap + 1); scene.copy.setClock(b.relogio); scene.copy.setPoster(!b.coincide);
  }

  // ---- the stockroom door while the corridor is armed: it does not open by itself, and the game's own door action steps aside ----------
  const ownsDoor = () => armed() && !S.inside;
  function wrapDoor() {
    const t = interaction.targets.get('porta-' + DOOR);
    if (t && !t.__corredor) { const raw = t.enabled; t.enabled = () => !ownsDoor() && raw(); t.__corredor = true; }
    if (!lockedWrapped.has(world)) {
      lockedWrapped.add(world);
      const raw = world.isLocked;
      world.isLocked = (id) => (id === DOOR && ownsDoor()) || raw(id);
    }
  }
  const inStock = () => { const a = world.areaAt(player.st.x, 1, player.st.z); return Boolean(a && a.id === 'estoque'); };
  const shopSide = () => player.st.z < SIDE_Z;
  const doorOpen = () => world.doorOpen(DOOR);

  function openDoor() {
    ensure();
    world.setDoor(DOOR, 1);
    sfx('porta_abre', { pos: DOOR_POS });
    sfx('corredor_ar', { pos: [13, 1.4, 13.5], gain: 0.7 });
  }
  function shutDoor() {
    world.setDoor(DOOR, 0);
    sfx('porta_fecha', { pos: DOOR_POS });
    sanity.add(-2, 'corredor-fechar');
    hub.spaces.disarm('b');
  }

  interaction.register({
    id: 'liminar-b-porta', reach: 2.4, priority: 0.6,
    aim: () => { const b = world.aimBox(DOOR, 0.05); return b ? { box: b } : null; },
    enabled: () => ownsDoor() && !afterFloor(time.minutes),
    label: () => {
      if (!shopSide()) return { text: tx('emperrada', 'Porta emperrada') };
      if (inventory.carry) return { text: tx('maosOcupadas', 'Porta (mãos ocupadas)') };
      return { text: doorOpen() ? tx('fechar', 'Fechar a porta') : tx('abrir', 'Abrir a porta') };
    },
    tap: () => {
      if (!shopSide()) { sfx('corredor_macaneta', { pos: DOOR_POS }); return; }
      if (inventory.carry) { bus.emit('hint', tx('larguePrimeiro', 'Largue o que carrega primeiro.')); return; }
      if (doorOpen()) shutDoor(); else openDoor();
    },
  });
  // inside: the door the player came in by, the rack, the punch clock, the wall clock, the painted doors
  const inB = () => S.inside && hub.spaces.inside === 'b';
  const boxAt = (x0, y0, z0, x1, y1, z1) => new T.Box3(new T.Vector3(x0, y0, z0), new T.Vector3(x1, y1, z1));
  const doorBox = boxAt(X0 - WT, 0, ZC - DOOR_W / 2, X0 + 0.02, DOOR_H, ZC + DOOR_W / 2);
  interaction.register({
    id: 'liminar-b-saida', reach: 2.6, priority: 0.5,
    aim: () => ({ box: doorBox }),
    enabled: () => inB(),
    label: () => ({ text: S.window > 0 ? tx('sair', 'Sair pela porta') : tx('trancada', 'Porta trancada') }),
    tap: () => {
      if (S.window > 0) { S.startK = 1; scene.main.setDoor(1); sfx('porta_abre', { pos: [X0, 1.2, ZC] }); hub.spaces.exit('porta'); return; }
      sfx('corredor_macaneta', { pos: [X0, 1.1, ZC] });
    },
  });
  const rackBox = boxAt(X0 + RACK.x - 0.27, 1.0, ZC + HW - 0.1, X0 + RACK.x + 0.27, 1.7, ZC + HW);
  interaction.register({
    id: 'liminar-b-cartoes', reach: 2.2, priority: 0.4,
    aim: () => ({ box: rackBox }),
    enabled: () => inB(),
    label: () => ({ text: tx('lerCartao', 'Ler um cartão') }),
    tap: () => {
      const list = TX.cartoes || [];
      if (!list.length) return;
      const c = list[S.racked % list.length]; S.racked++;
      sfx('papel_folha', { pos: [X0 + RACK.x, 1.4, ZC + HW - 0.1] });
      bus.emit('hint', `${c.nome}: ${c.texto}`);
    },
  });
  const punchBox = boxAt(X0 + PUNCH.x - 0.19, 1.12, ZC + HW - 0.22, X0 + PUNCH.x + 0.19, 1.86, ZC + HW);
  interaction.register({
    id: 'liminar-b-ponto', reach: 2.2, priority: 0.45,
    aim: () => ({ box: punchBox }),
    enabled: () => inB(),
    label: () => ({ text: tx('verCartao', 'Ver o cartão de ponto') }),
    tap: () => bus.emit('hint', tx('cartaoMarca', 'O cartão marca {h}.').replace('{h}', hhmm(S.H + S.lap))),
  });
  const clockAt = new T.Vector3(X0 + INNER - 0.06, 2.45, ZC);
  interaction.register({
    id: 'liminar-b-relogio', reach: 3.4, priority: 0.45,
    aim: () => ({ c: clockAt, r: 0.32 }),
    enabled: () => inB(),
    label: () => ({ text: tx('verRelogio', 'Ver o relógio') }),
    tap: () => { const h = clocks(S.lap).relogio || 12; bus.emit('hint', tx('relogioMarca', 'O relógio marca {h} horas.').replace('{h}', String(h))); },
  });
  PAINTED.forEach(([a, s], i) => {
    const b = boxAt(X0 + a - 0.45, 0.2, ZC + s * HW - 0.08, X0 + a + 0.45, 2.0, ZC + s * HW + 0.08);
    interaction.register({
      id: 'liminar-b-pintada-' + i, reach: 2.2, priority: 0.3,
      aim: () => ({ box: b }),
      enabled: () => inB(),
      label: () => ({ text: tx('porta', 'Abrir a porta') }),
      tap: () => sfx('corredor_macaneta', { pos: [X0 + a, 1.05, ZC + s * (HW - 0.1)] }),
    });
  });

  // ---- arming ------------------------------------------------------------------------------------------------------------------
  /** The live conditions of 7.2 (the event checks the week, the hour window, the sanity and the sticker too; these are repeated so that nothing else arms it). */
  function canArmNow() {
    const day = night(), week = progression.st.week, m = time.minutes;
    if (!S.tonight || armed() || S.armedBy || S.inside) return false;
    if (week < (cal.semanaMin || 3) || day < (cal.noiteMin || 15)) return false;
    if (!progression.hasFlag('adesivo:' + DOOR)) return false;
    if (!(sanity.value < (cal.sanidadeMax ?? 70))) return false;
    const [a, b] = (cal.janela || ['01:00', '04:30']).map(parseHM);
    if (m < a || m > b) return false;
    if (entity.state !== 'ausente') return false;
    const lim = hub.lim(); if (cal.nuncaDuasSeguidas !== false && lim && lim.ultB && lim.ultB === day - 1) return false;
    if (doorOpen() || inStock()) return false;
    return !hub.spaces.whyNotArm('b');
  }
  /** Arms the corridor now (the event). `forced` (the `?event=` of a test or the film mode) skips the live conditions and the S4 guard. */
  function armNow(forced = false) {
    if (!forced && !canArmNow()) return false;
    if (forced) S.tonight = true;
    const until = parseHM((cal.janela || ['01:00', '04:30'])[1]);
    return hub.spaces.arm('b', { until: Math.max(until, time.minutes + 30), by: 'janela', ignoreRecurring: forced });
  }
  function onArm({ by }) {
    ensure(); wrapDoor();
    S.armedBy = by || 'janela'; S.sign = null; S.signDone = false;
    if (doorOpen() && !S.inside) world.setDoor(DOOR, 0);
    const lim = hub.lim(); if (lim) lim.ultB = night();
  }
  function onDisarm() {
    if (!S.inside && doorOpen()) { world.setDoor(DOOR, 0); sfx('porta_fecha', { pos: DOOR_POS }); }
    if (scene) scene.stub.visible = false;
    endSign();
  }

  // the sign: three pulses of the stockroom's lamp, then a clack, played once the player is near enough to see it
  const stockLamp = () => world.lights.find((l) => l.area === 'estoque' && l.kind !== 'placa') || null;
  function stepSign(dt) {
    if (S.signDone || !armed() || S.inside) return;
    if (!S.sign) {
      if (Math.hypot(player.st.x - 13, player.st.z - SIDE_Z) > 9) return;
      S.sign = { t: 0, lamp: stockLamp(), ticked: false };
    }
    const g = S.sign; g.t += dt;
    const k = g.t < 1.5 ? (Math.floor(g.t / 0.25) % 2 === 0 ? 0.06 : null) : null;
    if (g.lamp) lighting.dimLight(g.lamp.id, k);
    if (!g.ticked) { g.ticked = true; if (g.lamp) sfx('lampada_estalo', { pos: g.lamp.pos }); }
    if (g.t >= 1.6) { sfx('corredor_clac', { pos: DOOR_POS }); endSign(); S.signDone = true; bus.emit('liminar:corredor', 'sinal', {}); }
  }
  function endSign() { if (S.sign?.lamp) lighting.dimLight(S.sign.lamp.id, null); S.sign = null; }

  // ---- going in and out ----------------------------------------------------------------------------------------------------------
  let rainParent = null, rainObj = null;
  function hideOutside(v) {
    world.group.visible = !v;
    rainObj ??= render.scene.getObjectByName('rain');
    if (v && rainObj && rainObj.parent) { rainParent = rainObj.parent; rainParent.remove(rainObj); }
    if (!v && rainObj && rainParent && !rainObj.parent) { rainParent.add(rainObj); rainParent = null; }
  }
  function enter() {
    ensure();
    endSign();
    S.inside = true; S.lap = 0; S.window = 0; S.farK = 0; S.farTo = 0; S.startK = 0;
    S.H = Math.floor(Math.max(0, time.minutes) / 60);
    const ds = cal.deltas || [2, 4];
    S.delta = ds[Math.floor(mulberry32((progression.st.seed || 1) * 131 + night() * 17 + 4242)() * ds.length)];
    setLap(0);
    scene.main.setDoor(0); scene.copy.setDoor(0);
    world.setDoor(DOOR, 0); world.state.doors[DOOR] = 0;
    scene.stub.visible = false;
    const cols = scene.colliders(); farCol = cols.find((c) => c.id === 'corredor-porta-fundo');
    piece = hub.attach.add('corredor', { colliders: cols, lights: scene.lights() });
    world.areas.push(AREA);
    scene.root.visible = true; hideOutside(true);
    player.st.crouch = false; player.place({ x: START.x, z: ZC }, START.yaw);
    sanity.add(-3, 'corredor');
    bus.emit('loop', 'liminar-corredor', 'corredor_tubo', { gain: 0.9 });
    S.hintT = progression.hasFlag('liminar:b:dica') ? -1 : 1.2;
    bus.emit('liminar:corredor', 'entrou', { H: S.H, delta: S.delta });
  }
  function exit(why) {
    S.exitWhy = why;
    if (piece) { hub.attach.remove('corredor'); piece = null; farCol = null; }
    const i = world.areas.indexOf(AREA); if (i >= 0) world.areas.splice(i, 1);
    if (scene) { scene.root.visible = false; scene.stub.visible = false; }
    hideOutside(false);
    bus.emit('loop', 'liminar-corredor', 'corredor_tubo', { on: false });
    S.inside = false; S.window = 0;
    if (why !== 'fim') {
      player.st.crouch = false; player.place({ x: RETURN.x, z: RETURN.z }, RETURN.yaw); player.freeSpot(RETURN.x, RETURN.z);
      world.setDoor(DOOR, 0); world.state.doors[DOOR] = 0;
      sfx('porta_fecha', { pos: DOOR_POS });
    }
    if (hub.spaces.isArmed('b')) hub.spaces.disarm('b');
    S.armedBy = null;
    bus.emit('liminar:corredor', 'saiu', { why, laps: S.lap });
  }

  /** A lap: the far door was crossed. The player is put at the same spot of the first copy; the card, the clock and the shift go on. */
  function lap() {
    player.st.x -= SEG;
    S.lap++; S.laps++;
    const room = FLOOR_MIN - time.minutes;
    if (room > 0) time.skip(Math.min(60, room));           // never past 05:20: from there no space keeps time (the floor takes the player out)
    sanity.add(-1, 'corredor-volta');
    setLap(S.lap);
    // the far door he came through is now the start door behind him: it shuts
    S.startK = S.farK; S.farK = 0; S.farTo = 0; scene.copy.setDoor(0); scene.main.setDoor(S.startK);
    if (farCol) farCol.enabled = true;
    const c = clocks(S.lap);
    if (c.coincide) {
      S.window = cal.portaDestrancadaSeg || 25; S.sirens++;
      sfx('corredor_sirene', { gain: 1 }); sfx('corredor_sirene', { gain: 1, opts: { delay: 1.7 } });
      bus.emit('liminar:corredor', 'sirene', { lap: S.lap });
    } else S.window = 0;
    bus.emit('liminar:corredor', 'volta', { lap: S.lap, cartao: c.cartao, relogio: c.relogio });
  }

  function stepInside(dt) {
    const p = player.st;
    if (p.x > TELEPORT_X && Math.abs(p.z - ZC) < DOOR_W / 2 + 0.1) lap();
    // the far door opens as the player comes near it, and shuts once he is away
    const dFar = Math.hypot(p.x - (X0 + INNER + 0.1), p.z - ZC);
    if (dFar < 2.4) { if (S.farTo < 1) sfx('porta_abre', { pos: [X0 + INNER, 1.2, ZC] }); S.farTo = 1; } else if (dFar > 3.4) S.farTo = 0;
    S.farK += Math.sign(S.farTo - S.farK) * Math.min(Math.abs(S.farTo - S.farK), dt * 2.4);
    if (farCol) farCol.enabled = S.farK < 0.5;
    scene.copy.setDoor(S.farK);
    if (S.startK > 0) { S.startK = Math.max(0, S.startK - dt * 3); scene.main.setDoor(S.startK); if (S.startK === 0) sfx('porta_fecha', { pos: [X0, 1.2, ZC] }); }
    if (S.window > 0) { S.window -= dt; if (S.window <= 0) { S.window = 0; sfx('corredor_macaneta', { pos: [X0, 1.1, ZC], gain: 0.6 }); } }
    if (S.hintT > 0 && (S.hintT -= dt) <= 0) { progression.flag('liminar:b:dica'); bus.emit('hint', tx('dica', 'O cartão avança uma hora a cada volta. O relógio da parede anda para trás. Quando os dois marcarem a mesma hora, a porta atrás de você abre.')); }
  }
  function stepOutside(dt) {
    if (!armed()) { if (scene) scene.stub.visible = false; return; }
    stepSign(dt);
    // crossing the open door is going in
    const p = player.st;
    const crossing = p.z > SIDE_Z + 0.2 && p.z < SIDE_Z + 1.4 && Math.abs(p.x - 13) < DOOR_W / 2 + 0.15;
    if (doorOpen() && crossing) {
      if (!hub.spaces.enter('b')) { world.setDoor(DOOR, 0); hub.spaces.disarm('b'); bus.emit('hint', tx('bateu', 'A porta bateu.')); }
      return;
    }
    // from inside the stockroom (come round by another door) the stub is never seen and the door stays shut
    const stock = inStock() && !crossing;
    if (scene) scene.stub.visible = (world.state.doors[DOOR] ?? 0) > 0.04 && !stock;
    if (stock && doorOpen()) world.setDoor(DOOR, 0);
  }

  const space = {
    id: 'b', kind: 'lugar', hidesCameras: true,
    beginNight(plan) {
      wrapDoor();
      S.tonight = Boolean(plan && plan.espacos && plan.espacos.b) && !plan.vazio && !plan.soVoz;
      S.armedBy = null; S.sign = null; S.signDone = false; S.racked = 0; S.laps = 0; S.sirens = 0;
      if (scene) scene.stub.visible = false;
    },
    canArm: () => false,              // the night's own arming is the event `corredor-armar`; a Voice arms it through spaces.arm
    windowEnd: () => parseHM((cal.janela || ['01:00', '04:30'])[1]),
    onArm, onDisarm, enter, exit,
    update(dt, simT, info) { if (info.inside) { if (S.inside) stepInside(dt); } else stepOutside(dt); },
    canArmNow, armNow,
    /** For the checks and the film mode: the corridor's state and a few levers (no answer of any secret here). */
    debug: {
      get state() { const c = clocks(S.lap); return { inside: S.inside, H: S.H, delta: S.delta, lap: S.lap, cartao: c.cartao, relogio: c.relogio, coincide: c.coincide, janela: Math.round(S.window * 10) / 10, sirenes: S.sirens, farK: S.farK, models: scene?.models ?? null, stub: scene?.stub.visible ?? false, exit: S.exitWhy }; },
      ensure, setDelta(d) { S.delta = d; setLap(S.lap); },
      get scene() { return scene; },
    },
    describe() { const c = clocks(S.lap); return { armado: armed(), por: S.armedBy, dentro: S.inside, volta: S.lap, cartao: hhmm(S.H + S.lap), relogio: c.relogio || 12, coincide: c.coincide, janela: Math.round(S.window), modelos: scene?.models ?? 'nenhum' }; },
  };
  live = space;
  return space;
}
