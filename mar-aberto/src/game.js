// Mar Aberto: two people in a sea of islands. They walk, build rooms in two architectures (the fishing village and
// the solar one; WFC dresses what they put), go down to the pier, board the boat, take the helm and sail by the wind
// to other islands, land and build there. This file is the game around the world and the buildings: the entry,
// walking (ashore and on the deck), building, the boat, the chart, the HUD. Rules: src/world/rules.js and sailing:
// src/world/sail.js (both shared with the server). The world (src/isle/world.js) and the buildings (src/build) are
// other builders' modules; when the world does not load, the stand-in of src/ui/standin.js plays its part.
import { createAudio, createAudioContext } from './audio/index.js';
import { createControls } from './controls.js';
import { openIsland, islandFromLocation, forgetIsland, newIsland } from './net.js';
import { weatherAt, squallsAt, mooringOf, terrainY, depthAt, SEA_LEVEL, EYE, CELL, LEVEL, SPAWN, MAX_CELLS, MAX_LEVELS, STYLES, useSea, islands, islandsNear, areaAt, areas, continents, globeOf, wrapX, wrapDx, anchorageOf, groundY, nearestIsland, onPier, forward, keyOf, baseLevel, windAt, currentAt } from './world/island.js';
import { ITEMS, STATIONS, ROOM_COST, HOLD, STASH, CARRY, countIn, has, missing, listed, payment } from './world/craft.js';
import { NODE_KINDS, nodesNear, nodeById, yieldOf, isBack } from './world/nodes.js';
import { yardOf, yardAt, canBuild, countOf, restOf, designOf, makeOf, holdOf, berthOf, HAUL, yardFits } from './world/rules.js';
import { shipOf, flaw, costBetween, CELL_COST, PARTS, FUEL_LASTS } from './world/ship.js';
import { BRUSHES, YARD_WORDS } from './ui/yard.js';
import { step as sailStep, moored, meet, NO_GO, BOAT, DINGHY, afloat, underKeel, starboardOf } from './world/sail.js';
import { airOf, fitted as airFitted, aloft as airAloft, altOf as airAltOf, nextAlt, AIR_MAX } from './world/air.js';
import { ALONGSIDE } from './world/rules.js';
import { createFirstPage } from './ui/firstpage.js';
import * as THREE from 'three';
import { createStandinWorld } from './ui/standin.js';
import { createFocus } from './ui/focus.js';
import { createStage, ITEM_KEYS } from './ui/stage.js';
import { createBags } from './ui/bags.js';
import { createOverlay } from './ui/overlay.js';
import { createBook } from './ui/book.js';
import { drawHud } from './ui/hud.js';
import { makeIcons } from './ui/paint.js';
import { createTown } from './ui/town.js';
import { createFittings } from './ui/fittings.js';
import { createYardObjects } from './ui/yardobj.js';
import { portIds, portOf, levelOf, routesOf, pierHead, landingOf, atPort, tavernOf } from './world/trade.js';
import { createExplore } from './play/explore.js';
import { drawExploreHud } from './play/explore-hud.js';
import { tableOf } from './build/town.js';
import * as build from './build/index.js';
import { createChase, createFlyCam } from './chase.js';
import * as Flight from './flight.js';
import { createFight } from './play/fight.js';
import { drawFight } from './ui/health.js';
import { drawGuns } from './ui/guns.js';
import { drawPassage, bearing, metres } from './ui/chart.js';
import * as worldEvents from './world/events.js';
import { createEventsDrawing } from './isle/events.js';
import { createEventsUI } from './ui/events.js';

const STEP = 1 / 60, SPEED = 2.8, REACH_BUILD = 16, KNOT = 1.944;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** The distance between two points of the sea, the shorter way round the world. */
const dist = (ax, az, bx, bz) => Math.hypot(wrapDx(ax - bx), az - bz);
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const WHY = { ground: 'Aqui não dá para construir.', height: 'Alto demais.', taken: 'Já há um cômodo aí.', air: 'Aí não há nada que o sustente.', full: 'O mar já tem o máximo de cômodos.', cell: 'Aqui não.' };
const STYLE_KEY = 'mar-aberto.style.v1', SENS_KEY = 'mar-aberto.look.v1';
// The engine's throttle in steps: astern, stopped, slow, half, full.
const THR = [-0.5, 0, 0.4, 0.7, 1], THR_WORDS = ['ré', 'parado', 'devagar', 'meia força', 'toda a força'];
const TOOLS = [null, 'axe', 'shovel', 'pick', 'rod'];
const TOOL_OF = { tree: 1, palm: 1, bush: 0, berry: 0, boulder: 3, clay: 2, sand: 2, shell: 0, ore: 3 };
const GATHER_WHY = { gone: 'Ainda não voltou.', tool: 'Falta a ferramenta.', full: 'A mochila está cheia.', node: 'Não deu.' };
const HOUSE = {
  v: '<svg viewBox="0 0 30 26"><path d="M3 12 L15 3 L27 12 L27 24 L3 24Z" fill="#efe7d6" stroke="#b5593b" stroke-width="2"/><path d="M1 13 L15 2 L29 13" fill="none" stroke="#b5593b" stroke-width="3"/><rect x="12" y="15" width="6" height="9" fill="#8a5a3a"/></svg>',
  s: '<svg viewBox="0 0 30 26"><path d="M3 24 L3 13 Q15 -2 27 13 L27 24Z" fill="#cfe8ea" stroke="#5fa8b5" stroke-width="2"/><rect x="10" y="12" width="10" height="7" rx="3" fill="#7fc4d6"/><path d="M5 5 L12 3 M20 3 L25 5" stroke="#86c79a" stroke-width="3"/></svg>',
};

/** The real world when it loads and has the boat's API; the stand-in when it does not: the one place that decides. */
async function loadWorld(canvas, quality, seed) {
  try {
    const m = await import('./isle/world.js');
    const w = await m.createWorld(canvas, { quality, seed });
    const b = w.boat?.();
    if (typeof w.setClock !== 'function' || !b || typeof b.set !== 'function' || typeof b.deck !== 'function' || typeof b.toWorld !== 'function' || typeof b.toLocal !== 'function') throw new Error('no boat or clock in the world');
    return w;
  } catch (e) { console.warn(`world: using the stand-in (${e.message ?? e})`); return createStandinWorld(canvas, { quality, seed }); }
}

export async function boot() {
  const q = new URLSearchParams(location.search);
  const canvas = $('c');
  const coarse = matchMedia('(pointer: coarse)').matches;
  if (coarse) document.body.classList.add('touch');
  addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') document.body.classList.add('touch'); else if (e.pointerType === 'mouse') document.body.classList.remove('touch'); }, true);
  const quality = q.get('q') === 'alta' || q.get('q') === 'celular' ? q.get('q') : (coarse || Math.min(innerWidth, innerHeight) < 600 ? 'celular' : 'alta');
  const audio = createAudio(createAudioContext());

  let fight = null, explore = null, stage = null, bags = null, overlay = null, book = null, icons = null, town = null, fittings = null, yardObj = null, shipIssues = null, world = null, ghost = null, bld = null, boatObj = null, dinObj = null, dinMarker = null, evDraw = null, evUI = null, initing = false, pending = null;
  const me = { pos: [SPAWN.a.pos[0], SPAWN.a.pos[1], SPAWN.a.pos[2]], yaw: 0, pitch: 0, moved: false };
  const G = {
    net: null, seat: null, state: null, started: false, peerOnline: false, status: 'connecting', inviteOnWelcome: false, ownChoice: { avatar: 0, tone: 0 },
    mode: 'walk', lift: 0, aim: null, hinted: false, style: (() => { try { return localStorage.getItem(STYLE_KEY) === 's' ? 's' : 'v'; } catch { return 'v'; } })(),
    sig: '', stSig: '', goneSig: '', cols: new Set(), useHeld: false, work: null, fish: null, placing: null, aimNode: null, aimStation: null, placedSeat: null, joined: {}, lockOff: 0,
    aboard: false, local: [0, 0], helm: false, sail: 0, wheel: 0, vane: null, centering: false, sheetV: 0.5, manual: false, prevH: 0, watchAt: 0, anchorAt: 0, creakAt: 0, airTarget: null, airAt: 0,
    boat: moored(0, 0, 0), din: moored(0, 0, 0), dinTgt: null, inDin: false, lf: null, lastLocal: null, hand: null, word: '', useAt: 0, heldDone: false, focusEntry: null, sayQ: null, thr: 1, fuelAsk: 0, noCoal: false, designSig: '', brush: 0, shipKey: '', shipOp: null, swim: false, swimStroke: 0, rowAt: 0, theirs: null, theirsTgt: null, finding: new Set(), entering: new Set(), titles: [], title: null, discAt: 0, areaShown: null, areaCand: null, areaCount: 0, passage: null, globeReady: false, restAt: 0, restMoved: false, moving: false, hudAt: 0, standin: false, fly: null, pack: { charge: 1, gas: true, rest: 0 }, flyThr: 0, flyRelease: false, flyFold: false, flyAgl: 0, camBack: null, boatV: [0, 0],
  };
  const focus = createFocus();
  const peer = { inDin: false, avatar: null, key: '', made: false, aboard: false, cur: null, tgt: null, flags: 0 };
  window.__game = { me, G, peer, build, controls: null, panels: null, net: null, world: null };

  const clock = () => (G.net ? G.net.clock() : Date.now() / 1000);
  /** The thing I stand on when aboard: the boat or the dinghy, with its pose. */
  const platObj = () => (G.inDin ? dinObj : boatObj), platB = () => (G.inDin ? G.din : G.boat);
  const myDeckY = () => (G.inDin ? (dinObj.deck(G.local) ?? 0.3) : (G.lf?.[1] ?? boatObj.deck(G.local) ?? 0.8));
  /** A word said by the world: shown at the thing in focus (or low in the eye) for a moment. No HTML. */
  function toast(text) { if (stage) stage.say(text, 3000); else G.sayQ = text; }
  const sound = (name, gain) => audio.play(name, gain ? { gain } : {});
  const pos2 = () => [me.pos[0], me.pos[2]];

  // ----- screens
  // The screens over the game: the caderno (Mochila, Fazer, Carta, Pausa), drawn by src/ui/book.js on the overlay.
  const panels = {
    get kind() { return book?.isOpen ? 'book' : null; }, open() {}, close() { book?.close(); }, update() {}, refresh() {},
    input(name, down, arg) {
      if (!down || !book) return;
      if (name === 'nav') { if (!(book.tab === 'chart' && !overlay.focusVisible && book.chartKey(arg[0], arg[1]))) overlay.nav(arg[0], arg[1]); }
      else if (name === 'ok') overlay.ok(false);
      else if (name === 'alt') overlay.ok(true);
      else if (name === 'back') book.back();
      else if (name === 'tab') { if (book.tab === 'pack') book.close(); else openBook('pack'); }
      else if (name === 'chart') { if (book.tab === 'chart') book.close(); else openBook('chart'); }
      overlay.invalidate();
    },
  };
  /** Opens the caderno on a tab: the pointer is let go and the walk stops; closing it gives them back. */
  function openBook(tab, o = {}) {
    if (!book || !G.state) return;
    if (G.placing) cancelPlacing();
    G.useHeld = false; controls.releaseTouch(); controls.mode = 'panel'; controls.lock(false);
    if (book.isOpen) { book.state.tab = tab; if (o.other !== undefined) book.state.other = o.other; if (o.station !== undefined) book.state.station = o.station; if (o.yard !== undefined) book.state.yard = o.yard; }
    else book.open(tab, o);
    overlay.invalidate();
  }
  function bookClosed() { if (!G.started) return; controls.mode = 'walk'; controls.lock(true); G.lockOff = performance.now() + 400; overlay?.invalidate(); }

  // ----- input
  let firstPage = null;
  function emit(name, down, arg) {
    if (!G.started) {
      if (!down || !overlay) return;
      if (name === 'nav') overlay.nav(arg[0], arg[1]);
      else if (name === 'ok') overlay.ok(false);
      overlay.invalidate();
      return;
    }
    if (panels.kind) { panels.input(name, down, arg); return; }
    if (name === 'use' && !down) { G.useHeld = false; return; }
    if (!down || !world) return;
    if (G.placing && (name === 'secondary' || name === 'build' || name === 'pause')) { cancelPlacing(); return; }
    if (fight?.down() && !['pause', 'chart', 'bag', 'view', 'zoom', 'wave', 'weapon'].includes(name)) return;
    if (!G.fly && ['weapon', 'eat', 'mend', 'flare'].includes(name)) { fight?.key(name); return; }
    // in the air only these still mean something
    if (G.fly && !['wings', 'thrStep', 'zoom', 'wave', 'chart', 'bag', 'pause', 'view'].includes(name)) return;
    switch (name) {
      case 'wings': wings(); break;
      case 'thrStep': G.flyThr = clamp(G.flyThr + arg, 0, 1); break;
      // With the sheet by hand E hauls it; H lets go of the helm.
      case 'use': G.useHeld = true; useContext(); break;
      case 'hold': toggleHold(); break;
      case 'sheetOn': if (G.helm && !G.manual) { G.manual = true; G.sheetV = G.boat.sheet ?? 0.5; } break;
      case 'bag': openBook('pack'); break;
      case 'verb2': useVerb2(); break;
      case 'tap': tapAt(arg[0], arg[1], false); break;
      case 'press2': tapAt(arg[0], arg[1], true); break;
      case 'build': setMode(G.mode !== 'walk' ? 'walk' : G.state.slip && nearSlip() ? 'ship' : 'build'); break;
      case 'style': if (G.mode === 'ship') cycleBrush(); else setStyle(G.style === 'v' ? 's' : 'v'); break;
      case 'chart': openBook('chart'); break;
      case 'log': openBook('log'); break;
      case 'manual': G.manual = !G.manual; if (G.manual) G.sheetV = G.boat.sheet ?? 0.5; toast(G.manual ? 'Escota na mão: Z folga, C caça.' : 'A escota se ajusta sozinha.'); break;
      case 'turn': if (G.mode === 'ship') cycleBrush(); else if (G.mode === 'build') { G.lift = (G.lift + 1) % MAX_LEVELS; sound('bip', 0.3); } break;
      case 'lift': if (G.helm && airAloft(G.state)) airStep(arg > 0 ? 5 : -5); else if (G.mode === 'build') G.lift = clamp(G.lift + (arg > 0 ? 1 : -1), 0, MAX_LEVELS - 1); break;
      case 'air': if (G.helm && airFitted(G.state)) { if (airAloft(G.state)) airLand(); else airCast(); } break;
      case 'primary': if (G.mode === 'build') putBlock(); else if (G.mode === 'ship') shipPut(); else if (!G.helm) fight?.primary(); break;
      case 'secondary': if (G.mode === 'build') takeBlock(); else if (G.mode === 'ship') shipTake(); else if (G.helm) G.centering = true; break;
      case 'center': if (G.helm) { G.centering = true; G.vane = null; } break;
      case 'vane': toggleVane(); break;
      case 'anchor': anchorAction(); break;
      case 'dinghy': dinghyAction(); break;
      case 'thrUp': setThrottle(1); break;
      case 'thrDown': setThrottle(-1); break;
      case 'swim': jump(); break;
      case 'wave': G.net?.emote('wave'); sound('acenar'); break;
      case 'view': if (!G.fly && controls.viewOk) { chase.toggle(); sound('bip', 0.3); } break;
      case 'zoom': if (G.fly) flyCam.zoom(arg); else if (controls.viewOk && chase.out) chase.zoom(arg); break;
      case 'pause': if (arg === 'lock' && performance.now() < G.lockOff) break; openBook('pause'); break;
      default: break;
    }
  }
  const controls = createControls({ canvas, emit });
  controls.mode = 'panel';
  try { const v = Number(localStorage.getItem(SENS_KEY)); if (v >= 0.3 && v <= 2.5) controls.sens = v; } catch { /* none */ }
  window.__game.controls = controls; window.__game.panels = panels; window.__game.emit = (n, d = true, a) => emit(n, d, a);
  const look = controls.look;
  const chase = createChase();
  const flyCam = createFlyCam();
  // The screen system starts before the world: the first page is drawn by it on a renderer of its own on the game's
  // canvas (made as the world makes its own, so the context is the same), let go when the world takes the canvas.
  let pre = null;
  try {
    pre = new THREE.WebGLRenderer({ canvas, antialias: quality === 'alta', powerPreference: 'high-performance', preserveDrawingBuffer: false });
    pre.setPixelRatio(Math.min(devicePixelRatio || 1, quality === 'alta' ? 1.5 : 1.25)); pre.setSize(innerWidth, innerHeight); pre.setClearColor('#8fd0e8');
    addEventListener('resize', () => pre?.setSize(innerWidth, innerHeight));
  } catch (e) { console.warn('first page: no renderer (' + (e.message ?? e) + ')'); pre = null; }
  overlay = createOverlay(THREE); if (pre) overlay.attach(pre);
  window.__game.overlay = overlay;
  controls.ui = { takes: (x, y) => overlay.takes(x, y), pointer: (t, e) => overlay.pointer(t, e), wheel: (x, y, dy) => (book?.isOpen && book.tab === 'chart' && !overlay.overScroll(x, y) ? book.wheel(dy) : overlay.wheel(x, y, dy)) };

  // ----- building by hand
  function setStyle(s) {
    G.style = s; try { localStorage.setItem(STYLE_KEY, s); } catch { /* none */ }
    sound('bip', 0.3);
  }
  /** Within reach of the ship on the slip. */
  const nearSlip = () => { const b = G.state?.slip ? G.state.boat : null; return Boolean(b) && dist(me.pos[0], me.pos[2], b.x, b.z) < 40; };
  function setMode(m) {
    if (m === 'build' && G.swim) { toast('Nadando: as mãos não ficam livres para construir.'); m = 'walk'; }
    if (m === 'build' && (G.aboard || G.helm)) { toast('Desça do barco para construir.'); m = 'walk'; }
    if (m === 'ship' && (G.swim || G.aboard || G.helm || !G.state?.slip)) { toast(G.state?.slip ? 'Desça do barco para trabalhar no navio.' : 'Puxe o barco para a carreira de um estaleiro.'); m = 'walk'; }
    G.mode = m; G.lift = 0; controls.buildMode = m === 'build'; controls.shipMode = m === 'ship'; G.shipKey = '';
    if (m === 'build' || m === 'ship') cancelPlacing();
            if (m === 'walk') { ghost?.hide(); world?.shipGhost?.()?.hide(); }
    document.body.classList.toggle('m-build', m === 'build' || m === 'ship'); document.body.classList.toggle('m-ship', m === 'ship');
  }
  const aimNow = (has) => build.pick([me.pos[0], me.pos[1] + EYE, me.pos[2]], forward(me.yaw, me.pitch), { has, ground: groundY, reach: REACH_BUILD });
  const hasBlock = (a, l, gz) => Boolean(G.state?.built?.[keyOf(Array.isArray(a) ? a : [a, l, gz])]);
  /**
   * What a click would build: the room aimed at (beside what is there; on top of it when I look up at it), raised by
   * the height chosen, with what is missing under it down to the ground or to what stands there. { cells, ok, why }.
   */
  let planKey = '', planNow = null;
  function buildPlan() {
    const a = G.aim; if (!a?.add) return null;
    const up = Boolean(a.remove) && me.pitch > 0.3;
    const key = `${a.add}|${a.remove}|${up}|${G.lift}|${G.style}|${G.state.rev}`;
    if (key === planKey) return planNow;
    const built = { ...G.state.built }, scratch = { built };
    let c = a.add.slice();
    if (up) { c = a.remove.slice(); while (built[keyOf(c)]) c[1]++; }
    c[1] += G.lift;
    let cells = [c];
    if (canBuild(scratch, c) === 'air') {
      const base = baseLevel(c[0], c[2]);
      let l = c[1];
      while (base !== null && l > base && !built[keyOf([c[0], l - 1, c[2]])]) l--;
      cells = [];
      for (; l <= c[1]; l++) cells.push([c[0], l, c[2]]);
    }
    let why = null;
    for (const cell of cells) { why = canBuild(scratch, cell); if (why) break; built[keyOf(cell)] = G.style; }
    // Rooms cost material unless the sea is in free building: the plan says what it takes and what is missing.
    let cost = {}, miss = {};
    if (!G.state.free) { for (const k in ROOM_COST[G.style]) cost[k] = ROOM_COST[G.style][k] * cells.length; miss = missing(inv(), cost); }
    planKey = key; planNow = { cells, ok: !why, why, cost, miss, pay: Object.keys(miss).length === 0 };
    return planNow;
  }
  function putBlock() {
    const plan = buildPlan();
    if (!plan) { toast('Aponte para o chão ou para uma construção.'); return; }
    if (!plan.ok) { toast(WHY[plan.why] ?? 'Aqui não.'); return; }
    if (!plan.pay) { toast(`Falta: ${listed(plan.miss)}.`); return; }
    for (const c of plan.cells) { const r = G.net.send({ k: 'build', c, style: G.style }); if (!r.ok) { toast(r.error === 'need' ? 'Falta material.' : WHY[r.error] ?? 'Não deu.'); return; } }
    sound('bloco');
  }
  function takeBlock() {
    const a = G.aim; if (!a?.remove) { toast('Aponte para uma construção.'); return; }
    const r = G.net.send({ k: 'erase', c: a.remove }); if (r.ok) sound('tirar');
  }

  // ----- the world and the buildings follow the state
  async function initWorld(seed) {
    useSea(seed);
    if (pre) { overlay.detach(); try { pre.resetState(); pre.dispose(); } catch { /* gone */ } pre = null; }
    world = await loadWorld(canvas, quality, seed);
    G.standin = Boolean(world.standin);
    const fit = () => world.resize(innerWidth, innerHeight);
    fit(); addEventListener('resize', fit);
    boatObj = world.boat();
    import('./build/ship/index.js').then((m) => { shipIssues = m.shipIssues ?? null; }).catch(() => { /* the hook stays empty */ });
    ensureDin();
    bld = build.createBuildings(world.T, world.kit, { seed, detail: quality === 'celular' ? 'low' : undefined });
    world.mount().add(bld.group);
    ghost = build.createGhost(world.T, world.kit, { seed });
    world.scene.add(ghost.group);
    const has = (gx, gz) => G.cols.has(`${gx},${gz}`);
    world.setSolid((gx, gz) => !bld.nav && has(gx, gz) && !bld.walkable?.(gx, gz));
    world.setTaken?.((gx, gz) => has(gx, gz));
    world.warm?.();
    window.__game.world = world; window.__game.bld = bld;
    // The interface is drawn in the world: the real world's models when it has them, the stage's stand-ins otherwise.
    stage = createStage(world);
    bags = createBags({
      T: world.T, world, stage, me, groundY, state: () => G.state, seat: () => G.seat, boatObj: () => (G.state?.slip ? null : boatObj), boatH: () => G.boat.h, hatchLocal,
      aboard: () => G.aboard, peerView, open: (other) => openBook('pack', { other }), wave: () => { G.net?.emote('wave'); sound('acenar'); },
    });
    window.__game.bags = bags;
    town = createTown({ world, G, state: () => G.state, shipPort: () => shipPort(), goToShip: (id) => goToShip(id), clock, setLots: (lots) => { G.lots = lots; if (G.state && bld) bld.set(G.state.built, { lots }); }, send: (op) => G.net.send(op), say: (t, ms) => stage.say(t, ms), sound, me, inv });
    window.__game.town = town;
    explore = createExplore({
      G, me, world, state: () => G.state, seat: () => G.seat, clock, send: (op) => G.net.send(op), say: (t) => toast(t), sound, inv, icons: () => icons, pushTitle, groundY,
      openBook: (tab, o) => openBook(tab, o), closeBook: () => book?.close(), townNear: () => town?.near() ?? null, townPoints: (id) => world.townPoints?.(id) ?? null,
      tableAt: (port) => tableSpot(port), invalidate: () => overlay?.invalidate(), bookTab: () => (book?.isOpen ? book.tab : null),
    });
    window.__game.explore = explore;
    // The screen system: everything drawn over the world, on the world's own renderer.
    overlay.attach(world.renderer);
    icons = makeIcons((k) => world.icon?.(k) ?? null);
    const copy = async (text) => { try { await navigator.clipboard.writeText(text); return true; } catch { try { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); return ok; } catch { return false; } } };
    book = createBook({
      explore: () => explore, cluePicture: (cl) => { try { return world.cluePicture?.(cl, { size: 512 }) ?? null; } catch { return null; } }, me: () => ({ x: me.pos[0], z: me.pos[2] }), portOf, portHead: (id) => { const i = islands()[id]; return i ? pierHead(i) : null; },
      ui: () => overlay.ui, state: () => G.state, seat: () => G.seat, inv, send: (op) => G.net.send(op), sound, icons,
      peerNear: () => { const pv = peerView(); return Boolean(pv && dist(pv.pos[0], pv.pos[2], me.pos[0], me.pos[2]) < 4); },
      reach: () => reach().map((r) => r.key),
      hand: { get: () => G.hand ?? null, set: (k) => { G.hand = k; } },
      place: (k) => startPlacing(k), build: () => takeMallet(), closed: () => bookClosed(),
      yard: { brush: (bi) => pickBrush(bi), now: () => (G.mode === 'ship' ? brushNow().id : null) },
      chart: {
        spec: () => chartData(),
        weather: () => weatherWords(),
        travel: { why: (id) => travelWhy(id), go: (id) => startTravel(id) },
      },
      pause: {
        local: () => G.net?.mode === 'local', invite: () => copy(G.net?.inviteLink?.() ?? ''), mine: () => copy(G.net?.myLink?.() ?? ''),
        muted: () => Boolean(G.muted), toggleSound: () => { G.muted = !G.muted; try { audio.setVolume?.(G.muted ? 0 : 1); } catch { /* none */ } },
        flyInvert: () => flyCam.invert, toggleInvert: () => flyCam.setInvert(!flyCam.invert),
        sens: () => controls.sens, setSens: (v) => { controls.sens = v; try { localStorage.setItem(SENS_KEY, String(v)); } catch { /* none */ } },
        free: () => Boolean(G.state?.free), toggleFree: () => G.net.send({ k: 'mode', free: !G.state.free }).ok,
        swap: () => G.net.swapSeat?.(), leave: () => { forgetIsland(); location.hash = ''; location.reload(); },
      },
    });
    window.__game.book = book; window.__game.overlay = overlay; window.__game.openBook = openBook;
    yardObj = createYardObjects({
      T: world.T, world, scene: world.scene, G, groundY, me, state: () => G.state, seat: () => G.seat, haulWhy: (y) => haulWhy(y),
      issues: (d) => { try { return (shipIssues?.(d, { seed: G.state.seed }) ?? []).map((i) => (i.kind === 'unreachable' ? (i.house != null ? 'a casa de convés ficou sem acesso' : 'um cômodo ficou sem acesso') : i.text ?? String(i.kind))); } catch { return []; } },
      act: {
        model: (bi) => pickBrush(bi), book: (y) => openBook('yard', { yard: y }),
        float: () => floatShip(), haul: (y) => haulYard(y), pick: (y) => { const r = G.net.send({ k: 'station', id: y.id }); if (r.ok) { toast('Estaleiro na mochila.'); sound('tirar', 0.6); } else toast('Não deu.'); },
      },
    });
    fittings = createFittings({
      T: world.T, world, scene: world.scene, G, boat: () => boatObj, me, clock, say: (t) => stage.say(t, 3000), sound,
      readout: () => G.helmM,
      chartSpec: () => chartSpec(), thrWord: () => THR_WORDS[G.thr], thrWords: () => THR_WORDS, engine: () => hasEngine(), coal: () => G.state?.hold?.charcoal ?? 0,
      act: {
        throttle: (d) => setThrottle(d), sail: (v) => { G.sailTo = v; toast(v ? 'Içando a vela.' : 'Arriando a vela.'); sound('tirar', 0.4); },
        sheet: (d) => { if (!G.manual) { G.manual = true; G.sheetV = G.boat.sheet ?? 0.5; toast('Escota na mão.'); return; } G.sheetV = clamp(G.sheetV + d * 0.12, 0, 1); sound('tirar', 0.25); toast(`Escota ${G.sheetV > 0.66 ? 'solta' : G.sheetV > 0.33 ? 'a meio' : 'curta'}.`); },
        manual: () => { G.manual = !G.manual; toast(G.manual ? 'Escota na mão.' : 'A escota se ajusta sozinha.'); },
        vane: () => toggleVane(), center: () => { if (G.helm) { G.centering = true; G.vane = null; toast('Leme ao centro.'); } else toast('Pegue o timão para centrar o leme.'); }, anchor: () => anchorAction(), dinghy: () => dinghyAction(), chart: () => openBook('chart'),
        fuel: () => { const r = G.net.send({ k: 'fuel', t: clock() }); toast(r.ok ? 'Carvão na fornalha.' : r.error === 'need' ? 'Sem carvão no porão.' : 'A fornalha está cheia.'); },
      },
    });
    window.__game.stage = stage; window.__game.focus = focus; window.__game.jumpSpot = () => jumpSpot();
    window.__game.takeHelm = () => { if (!G.aboard) board(boardPts()[0]); useCtx({ kind: 'helm' }); return G.helm; };
    window.__game.screenOf = (at) => { world.camera.updateMatrixWorld(true); const v = new world.T.Vector3(at[0], at[1], at[2]).project(world.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z]; };
    if (G.sayQ) { stage.say(G.sayQ, 3000); G.sayQ = null; }
    fight = createFight({
      G, me, world, clock, toast: (x) => toast(x), sound, peerOnline: () => G.peerOnline, placeAtRest, intoWater, endFish: () => endFish(), endWork: () => endWork(), panelOpen: () => Boolean(panels.kind),
      peerNow: () => { const pv = peerView(); return pv ? { pos: pv.pos, yaw: pv.yaw, swim: (peer.flags & 4096) > 0, flying: ((peer.flags >> 14) & 7) > 0, aboard: peer.aboard } : null; },
      eyePos: () => [me.pos[0], me.pos[1] + EYE + (G.helm ? 0.5 : 0), me.pos[2]], look: () => forward(me.yaw, me.pitch),
      screenOf: (at) => window.__game.screenOf(at), faceTo: (x, z) => { if (G.touchAim) me.yaw += angleDiff(Math.atan2(-wrapDx(x - me.pos[0]), -(z - me.pos[2])), me.yaw) * 0.5; },
    });
    window.__game.fight = fight;
    // The sea's events: the rules' schedule read each frame, their shapes drawn in the world, their word and mark on the canvas.
    { const evsOf = () => { if (!G.state?.events) return []; try { return worldEvents.eventsNear(G.state, [G.boat.x, G.boat.z], clock(), worldEvents.EVENT_SIGHT); } catch { return []; } }; G.evsOf = evsOf; }
    try { evDraw = world.parts?.sea ? createEventsDrawing(world.T, world.kit, world.parts.sea, world.scene, { quality, seed }) : null; } catch (e) { console.warn('events drawing:', e); evDraw = null; }
    evUI = createEventsUI({
      say: (t) => stage.say(t, 6000),
      send: (op) => G.net.send(op),
      clock,
      boat: () => [G.boat.x, G.boat.z, G.boat.h],
      me: () => pos2(),
    });
  }
  /** The tavern's table of a port, for the game of two: the built one, or the middle of the tavern's lot until it is built. */
  function tableSpot(port) {
    const st = G.state, lot = st ? tavernOf(st, port) : null; if (!lot) return null;
    const built = tableOf(bld?.places?.() ?? [], lot.id); if (built) return built;
    const cs = lot.cells ?? []; if (!cs.length) return null;
    const x = (cs.reduce((a, q) => a + q[0], 0) / cs.length + 0.5) * CELL, z = (cs.reduce((a, q) => a + q[2], 0) / cs.length + 0.5) * CELL;
    return { pos: [x, (groundY(x, z) ?? 0) + 0.9, z], yaw: 0, seats: [] };
  }
  /** Where the hold's hatch is in the ship's frame: the design's own fitting when it says, else amidships on the deck. */
  function hatchLocal() {
    const f = (boatObj.fittings ?? boatObj.ship?.fittings)?.find?.((x) => x.kind === 'hatch')?.pos ?? boatObj.anchors?.hatch?.at;
    return f ? [f[0], f[1], f[2]] : [0, boatObj.stand?.(0, 0, 0.8) ?? boatObj.deck([0, 0]) ?? 0.8, 0];
  }
  /** The other person as the focus and the hands see them: where, which way, what they hold, whether their pack is open. */
  function peerView() {
    if (!peer.cur || !G.peerOnline) return null;
    const w = peerWorld(), hk = (peer.hand ?? 0) > 0 ? ITEM_KEYS[peer.hand - 1] : null;
    return { pos: [w[0], w[1], w[2]], yaw: w[3], handKind: hk, packOpen: (peer.flags & 8192) > 0 };
  }
  /** The globe of the sea has arrived (the server's, or the one made here): the world may start. */
  function onGlobe(globe) {
    G.globe = globe; G.globeReady = true;
    if (G.waitState) { const w = G.waitState; G.waitState = null; onState(w[0], w[1]); }
  }
  async function onState(state, info = {}) {
    // The world starts only once the sea's globe is installed (a server game's welcome brings it first; a local game makes it here).
    if (!G.globeReady && G.net?.mode === 'online') { G.waitState = [state, info]; return; }
    if (!world) {
      pending = [state, info];
      if (initing) return;
      initing = true;
      try { await initWorld(state.seed); } finally { initing = false; }
      const p = pending; pending = null; handleState(...p);
      return;
    }
    handleState(state, info);
  }
  function handleState(state) {
    useSea(state.seed);
    G.state = state;
    const seat = G.net?.seat;
    if (seat && seat !== G.seat) { G.seat = seat; arriveAt(seat); }
    if (seat && !G.joined[seat] && G.started) joinSeat(seat);
    const sig = Object.entries(state.built).map(([k, v]) => k + v).join('|');
    if (sig !== G.sig) {
      G.sig = sig; bld.set(state.built, { lots: G.lots ?? null });
      G.cols = new Set(Object.keys(state.built).map((k) => { const [gx, , gz] = k.split(',').map(Number); return `${gx},${gz}`; }));
    }
    // What has been gathered shows as gathered; the stations of the state are drawn.
    const gsig = Object.entries(state.gone).join('|');
    if (gsig !== G.goneSig) { G.goneSig = gsig; world.setGone?.(state.gone); }
    const ssig = JSON.stringify(state.stations);
    if (ssig !== G.stSig) { G.stSig = ssig; drawStations(state.stations); }
    syncShip();
    // A helm left in my name by an earlier visit is let go where the boat lies.
    if (G.inDin && state.dinghy.on !== 'water') { G.inDin = false; G.local = nearDeck([0, 1]); G.prevH = G.boat.h; syncAboard(); }
    controls.helmMode = G.helm || rowing();
    document.body.classList.toggle('m-row', rowing());
    if (G.helm && state.boat.helm !== seat) { G.helm = false; controls.helmMode = false; document.body.classList.remove('m-helm'); }
    if (G.started && seat && G.inviteOnWelcome && G.net.mode === 'online') { G.inviteOnWelcome = false; openBook('pause'); }
    syncPeerLook();
    fight?.onState();
    panels.refresh();
  }
  function arriveAt(seat) {
    if (me.moved && G.placedSeat === seat) return;
    if (me.moved && G.placedSeat && G.net?.mode === 'online') return;
    G.placedSeat = seat;
    const st = G.state, r = restOf(st, seat);
    G.boat = moored(st.boat.x, st.boat.z, st.boat.h); G.prevH = G.boat.h;
    G.din = moored(st.dinghy.x, st.dinghy.z, st.dinghy.h);
    // A wheel or a watch left in my name by an earlier visit: the anchor goes down where the boat lies.
    if (st.boat.helm === seat || st.boat.under === seat) G.net.send({ k: 'anchor', at: { x: st.boat.x, z: st.boat.z, h: st.boat.h } });
    G.helm = false; controls.helmMode = false; document.body.classList.remove('m-helm');
    if (r && r.aboard) { G.aboard = true; G.lf = [r.pos[0], r.pos[1], r.pos[2]]; G.local = [r.pos[0], r.pos[2]]; me.yaw = r.yaw + G.boat.h; me.pitch = 0; boatObj.set({ ...G.boat }, clock()); syncAboard(); }
    else if (r) { G.aboard = false; me.pos = [r.pos[0], r.pos[1], r.pos[2]]; me.yaw = r.yaw; me.pitch = 0; }
    else { G.aboard = false; const s = SPAWN[seat]; me.pos = [s.pos[0], groundY(s.pos[0], s.pos[2]) ?? s.pos[1], s.pos[2]]; me.yaw = s.yaw; me.pitch = 0; }
  }
  function joinSeat(seat) {
    G.joined[seat] = true;
    const c = G.ownChoice, first = Object.keys(G.joined).length === 1;
    // On one device, the second side gets the other avatar and a different tone, so the two read apart.
    G.net.send(first ? { k: 'join', avatar: c.avatar, tone: c.tone } : { k: 'join', avatar: 1 - c.avatar, tone: (c.tone + 3) % 6 });
  }
  /** Where I rest, for next time: sent when pausing, when the tab hides, and every 30 s if I moved. */
  function sendRest() {
    if (!G.net || !G.state || !G.seat || !world || G.fly) return;
    G.restMoved = false; G.restAt = performance.now();
    G.net.send(G.aboard && !G.inDin ? { k: 'rest', pos: [G.local[0], myDeckY(), G.local[1]], yaw: me.yaw - G.boat.h, aboard: true } : { k: 'rest', pos: [wrapX(me.pos[0]), me.pos[1], me.pos[2]], yaw: me.yaw, aboard: false });
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) sendRest(); });
  /** After coming to alone: where the rules put me (on the ship if it floats near, else a port's landing). */
  function placeAtRest() {
    const r = restOf(G.state, G.seat); if (!r) return;
    G.swim = false; G.helm = false; G.inDin = false; controls.helmMode = false; document.body.classList.remove('m-helm');
    if (r.aboard) { G.aboard = true; G.local = nearDeck(Math.abs(r.pos[0]) < 30 && Math.abs(r.pos[2]) < 30 ? [r.pos[0], r.pos[2]] : [0, 0]); G.lf = null; G.prevH = G.boat.h; boatObj.set({ ...G.boat }, clock()); syncAboard(); }
    else { G.aboard = false; G.lf = null; me.pos = [r.pos[0], r.pos[1], r.pos[2]]; G.swim = swimsAt(me.pos); }
    me.pitch = 0; me.moved = G.restMoved = true; G.camBack = null;
  }
  /** The ship went down under me: I am in the water where it was. */
  function intoWater() {
    const b = G.boat; G.helm = false; controls.helmMode = false; document.body.classList.remove('m-helm'); G.inDin = false; G.aboard = false; G.lf = null; G.manual = false;
    me.pos = [wrapX(b.x + 2.5), world.floatY?.(b.x + 2.5, b.z, clock()) ?? -0.4, b.z]; G.swim = true; me.moved = G.restMoved = true;
  }

  // ----- the other person: solid, on the ground or on the deck
  function syncPeerLook() {
    if (!peer.avatar || !G.state) return;
    const other = G.seat === 'a' ? 'b' : 'a', s = G.state.seats[other];
    const key = s ? `${s.avatar}.${s.tone}` : '';
    if (key !== peer.key) { removePeer(); if (peer.tgt && G.peerOnline) makePeer(); }
  }
  function makePeer() {
    if (!world) return;
    const other = G.seat === 'a' ? 'b' : 'a', s = G.state?.seats?.[other] ?? { avatar: 1, tone: 3 };
    peer.key = `${s.avatar}.${s.tone}`;
    try { peer.avatar = world.avatar?.(other, { avatar: s.avatar, tone: s.tone }) ?? null; } catch (e) { console.warn('avatar:', e); peer.avatar = null; }
    peer.made = true;
  }
  function removePeer() { try { peer.avatar?.remove?.(); } catch { /* gone */ } peer.avatar = null; peer.made = false;  }
  function onPresence(seat, d) {
    if (!Array.isArray(d)) return;
    const now = performance.now(), fm = (d[5] | 0) >> 14 & 7;
    // a flying person moves fast: the speed between two reports lets the game draw them ahead of the last one
    if (fm && peer.prev && peer.prevAt && now - peer.prevAt > 40 && now - peer.prevAt < 600) { const dt = (now - peer.prevAt) / 1000; peer.vel = [(d[0] - peer.prev[0]) / dt, (d[1] - peer.prev[1]) / dt, (d[2] - peer.prev[2]) / dt]; } else if (!fm) peer.vel = [0, 0, 0];
    peer.prev = [d[0], d[1], d[2]]; peer.prevAt = now; peer.tgtAt = now; peer.bank = Number.isFinite(d[8]) ? d[8] : 0;
    peer.tgt = d.slice(0, 6); peer.flags = d[5] | 0; peer.hand = d[6] | 0; peer.mode = d[7] | 0;
    const aboard = (peer.flags & 16) > 0;
    if (!peer.cur || aboard !== peer.aboard) peer.cur = { pos: [d[0], d[1], d[2]], yaw: d[3], pitch: d[4] };
    peer.aboard = aboard; peer.inDin = aboard && (peer.flags & 2048) > 0;
    if (!peer.made && G.peerOnline) makePeer();
  }
  function onPeer(on) {
    if (on === G.peerOnline) return;
    G.peerOnline = on;
    if (on) { sound('chegou'); if (peer.tgt && !peer.made) makePeer(); }
    else { removePeer(); peer.cur = null; peer.tgt = null; }
  }
  /** The other person's feet in the world now: [x, y, z, yaw]. */
  function peerWorld() {
    const c = peer.cur;
    const o = peer.inDin ? dinObj : boatObj;
    if (!peer.aboard || !o) return [c.pos[0], c.pos[1], c.pos[2], c.yaw];
    const w = o.toWorld([c.pos[0], c.pos[1], c.pos[2]]);
    return [w[0], w[1], w[2], c.yaw + (peer.inDin ? G.din.h : G.boat.h)];
  }
  function smoothPeer(dt) {
    if (!peer.cur || !peer.tgt) return;
    const fm = (peer.flags >> 14) & 7, v = peer.vel ?? [0, 0, 0];
    let t = peer.tgt;
    if (fm) { const ah = Math.min(0.25, (performance.now() - (peer.tgtAt ?? 0)) / 1000); t = [t[0] + v[0] * ah, t[1] + v[1] * ah, t[2] + v[2] * ah, t[3], t[4], t[5]]; }
    const c = peer.cur, k = 1 - Math.exp(-dt * (fm ? 16 : 12));
    if (!peer.aboard && dist(t[0], t[2], c.pos[0], c.pos[2]) > (fm ? 90 : 6)) { c.pos = [t[0], t[1], t[2]]; c.yaw = t[3]; }
    else { c.pos = c.pos.map((v, i) => (i === 0 && !peer.aboard ? wrapX(v + wrapDx(t[0] - v) * k) : v + (t[i] - v) * k)); c.yaw += angleDiff(t[3], c.yaw) * k; }
    c.pitch += (t[4] - c.pitch) * k;
    const w = peerWorld();
    peer.bankC = (peer.bankC ?? 0) + ((peer.bank ?? 0) - (peer.bankC ?? 0)) * k;
    if (fm !== (peer.fm ?? 0)) { peer.fm = fm; peer.fmT = performance.now(); }
    const air = fm ? { flight: FLY_NAME[fm], pos: [w[0], w[1] + HARNESS, w[2]], pitch: 0, bank: peer.bankC, nose: c.pitch, throttle: ((peer.flags >> 17) & 7) / 7, speed: Math.hypot(v[0], v[2]), vspeed: v[1], land: fm >= 5 ? 'ground' : undefined, hard: fm >= 5 ? (peer.flags & (1 << 21)) > 0 : undefined } : { flight: null };
    peer.avatar?.set?.({ pos: [w[0], w[1], w[2]], yaw: w[3], pitch: c.pitch, moving: !fm && (peer.flags & 1) > 0, camera: false, tool: TOOLS[(peer.flags >> 6) & 7] ?? null, working: (peer.flags & 32) > 0, wheel: (peer.flags & 1024) > 0, swimming: (peer.flags & 4096) > 0, ...air });
    fight?.drivePeer(peer);
  }
  function onEmote(seat, kind) { if (kind === 'wave') { peer.avatar?.wave?.(); sound('acenar', 0.6); } }


  // ----- the ship as built: its design drawn when it changes, the engine and the slip passed to the world
  /** The ship's numbers for the design the boat has now (cached by the design). */
  const shipNow = () => { const k = JSON.stringify(G.state.boat.design ?? null); if (G.shipNowKey !== k) { G.shipNowKey = k; G.shipNowVal = shipOf(designOf(G.state)); } return G.shipNowVal; };
  const hasEngine = () => Boolean(G.state) && shipNow().engines > 0;
  /** The engine runs while its sack lasts (or in a free sea). */
  const steamingNow = (t) => hasEngine() && (G.state.free || t - (G.state.boat.fuelAt ?? -1e9) < FUEL_LASTS);
  const coalLeft = (t) => (G.state.free ? 99 : Math.max(0, FUEL_LASTS - (t - (G.state.boat.fuelAt ?? -1e9))));
  const makeNow = (t) => { const m = makeOf(G.state); return steamingNow(t) ? m : { ...m, power: 0 }; };
  /** The design drawn: set once per change (every call solves the ship again), then where I stand is found again. */
  function syncShip() {
    if (!boatObj || !G.state) return;
    const st = G.state, d = st.slip?.design ?? st.boat.design ?? null, sig = JSON.stringify(d);
    if (sig !== G.designSig) {
      const first = G.designSig === '';
      G.designSig = sig; G.shipKey = '';
      boatObj.setDesign(d);
      if (!first && G.aboard && !G.inDin) G.local = [...G.local];
    }
    // Hauled out: nobody stays aboard a ship on the slip; the ones aboard are set down beside it.
    if (st.slip && !G.slipSeen) {
      G.slipSeen = true;
      if (G.aboard && !G.inDin) setDownBeside(berthOf(yardOf(st, st.slip.yard) ?? { x: st.boat.x, z: st.boat.z, yaw: st.boat.h }));
    }
    if (!st.slip) { G.slipSeen = false; if (G.mode === 'ship') setMode('walk'); }
    if (G.thr !== 1 && !hasEngine()) G.thr = 1;
  }
  /** On dry ground near a point (the slip's berth), where nobody stands in the ship. */
  function setDownBeside(b) {
    G.aboard = false; G.helm = false; controls.helmMode = false; document.body.classList.remove('m-helm');
    for (let r = 6; r <= 18; r += 2) for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, x = b.x + Math.cos(a) * r, z = b.z + Math.sin(a) * r, g = groundY(x, z);
      if (g !== null) { me.pos = [x, g, z]; G.lf = null; return; }
    }
    me.pos = [b.x, groundY(b.x, b.z) ?? 1, b.z]; G.lf = null;
  }
  function haulWhy(y) {
    const st = G.state;
    if (st.slip) return 'o barco já está na carreira';
    if (st.boat.under || st.boat.helm) return 'o barco está sob vigia: ancore e solte o timão';
    if (st.dinghy.on !== 'boat') return 'o bote está fora: içe-o a bordo';
    const b = berthOf(y);
    if (dist(st.boat.x, st.boat.z, b.x, b.z) > HAUL) return `o barco está a ${Math.round(dist(st.boat.x, st.boat.z, b.x, b.z))} m: ancore a menos de ${HAUL} m da carreira`;
    return null;
  }
  function haulYard(y) {
    const r = G.net.send({ k: 'haul', yard: y.id });
    if (r.ok) { panels.close(); toast('O barco subiu na carreira. B trabalha no navio; E vê o que ele dá.'); sound('porta', 0.6); } else toast(YARD_WORDS[r.error] ?? 'Não deu.');
  }
  function floatShip() {
    const r = G.net.send({ k: 'float' });
    if (r.ok) { panels.close(); toast('Ao mar! O barco desceu a carreira.'); sound('agua', 0.7); } else toast(YARD_WORDS[r.error] ?? 'Não deu.');
  }
  // the yard's build screen: aim at the ship, the brush says what a click puts, the ghost shows the ship it would become
  const brushNow = () => BRUSHES[G.brush];
  const slipDesign = () => G.state?.slip?.design ?? null;
  const hasPart = (d, c) => d.parts.some((p) => p.at.join() === c.join());
  /** The op a click would send for what I aim at: { op, key } or null. `take` is the other button. */
  function shipOpFor(pk, d, take) {
    if (!pk) return null;
    const c = pk.cell, k = c.join();
    if (take) return hasPart(d, c) ? { op: { unpart: c }, key: k } : { op: { del: c }, key: k };
    const b = brushNow();
    if (b.cell) return pk.next && pk.next[1] >= 0 ? { op: { add: { c: pk.next, kind: b.cell } }, key: pk.next.join() } : null;
    return hasPart(d, c) ? null : { op: { part: { kind: b.part, at: c } }, key: k };
  }
  function applyShipOp(d, op) {
    const n = structuredClone(d);
    if (op.add) n.cells[op.add.c.join()] = op.add.kind;
    else if (op.del) { delete n.cells[op.del.join()]; n.parts = n.parts.filter((p) => p.at.join() !== op.del.join()); }
    else if (op.part) n.parts.push({ kind: op.part.kind, at: op.part.at.slice() });
    else if (op.unpart) n.parts = n.parts.filter((p) => p.at.join() !== op.unpart.join());
    return n;
  }
  /** What an op costs and what is missing for it, in the bag of mine ({ cost, miss, pay }). */
  function shipCost(d, op) {
    if (G.state.free) return { cost: {}, miss: {}, pay: true };
    const cost = costBetween(d, applyShipOp(d, op)), miss = missing(inv(), cost);
    return { cost, miss, pay: Object.keys(miss).length === 0 };
  }
  /** Each frame in ship mode: the pick, and the ghost once per change of what the click would do. */
  function shipFrame(eye) {
    const d = slipDesign(), sg = world.shipGhost?.();
    if (!d || !sg) return;
    const pk = world.shipPick?.(eye, forward(me.yaw, me.pitch));
    const near = pk && pk.distance < 22 ? pk : null, cur = shipOpFor(near, d, false);
    const key = (cur ? JSON.stringify(cur.op) : '') + '|' + G.brush + '|' + G.designSig.length;
    G.shipOp = cur; G.shipAim = near;
    if (key === G.shipKey) return;
    G.shipKey = key;
    if (!cur) { sg.hide(); return; }
    const pending = applyShipOp(d, cur.op), pc = shipCost(d, cur.op);
    sg.show(pending, !flaw(pending) && pc.pay, { changed: [cur.key] });
  }
  function shipPut() {
    const d = slipDesign(), o = G.shipOp;
    if (!d || !o) { toast('Aponte para o navio.'); return; }
    const r = G.net.send({ k: 'ship', ...o.op });
    if (r.ok) { sound('bloco'); G.shipKey = ''; } else toast(r.error === 'need' ? `Falta: ${listed(shipCost(d, o.op).miss)}.` : YARD_WORDS[r.error] ?? 'Não deu.');
  }
  function shipTake() {
    const d = slipDesign(); if (!d) return;
    const o = shipOpFor(G.shipAim, d, true);
    if (!o) { toast('Aponte para uma parte do navio.'); return; }
    const r = G.net.send({ k: 'ship', ...o.op });
    if (r.ok) { sound('tirar'); G.shipKey = ''; } else toast(YARD_WORDS[r.error] ?? 'Não deu.');
  }
  /** A piece from the yard's book in the hand: the mallet on the slip puts it. */
  function pickBrush(bi) { if (!G.state.slip) { toast('Puxe o barco para a carreira com o guincho.'); return; } G.brush = bi; G.shipKey = ''; sound('bip', 0.3); if (G.mode !== 'ship') setMode('ship'); toast(`Na mão: ${brushNow().name}.`); }
  function cycleBrush() { G.brush = (G.brush + 1) % BRUSHES.length; G.shipKey = ''; sound('bip', 0.3); toast(`Agora você põe: ${brushNow().name}.`); }

  // ----- the engine: the throttle one sets and leaves, the charcoal it burns
  function setThrottle(delta) {
    if (!G.aboard) { toast('O motor se regula a bordo.'); return; }
    if (!hasEngine()) { toast('Este navio não tem motor.'); return; }
    G.thr = clamp(G.thr + delta, 0, THR.length - 1);
    toast(`Motor: ${THR_WORDS[G.thr]}.${G.thr !== 1 && !steamingNow(clock()) ? ' Falta carvão aceso: ele pede um saco do porão.' : ''}`); sound('bip', 0.4);
    G.fuelAsk = 0;
  }
  /** The watch keeps the engine fed: a sack from the hold for each stretch, asked before the last one runs out. */
  function feedEngine(t) {
    if (!hasEngine() || G.state.free || G.thr === 1) return;
    if (coalLeft(t) > 9 || performance.now() - G.fuelAsk < 2500) return;
    G.fuelAsk = performance.now();
    const r = G.net.send({ k: 'fuel', t });
    if (r.ok) { G.noCoal = false; } else if (r.error === 'need') { if (!G.noCoal) toast('Sem carvão no porão: o motor para. (O carvão se faz no forno, de lenha.)'); G.noCoal = true; }
  }

  // ----- the boat: where it lies, who sails it, and what arrives from the other
  function onBoat(seat, d) {
    if (!Array.isArray(d) || d.length < 7) return;
    const n = (i, def = 0) => (Number.isFinite(d[i]) ? d[i] : def);
    // [x, z, h, u, sail, heel, boom, w, r, rudder, sheet, attack]
    const b = { x: d[0], z: d[1], h: d[2], u: n(3), sail: n(4), heel: n(5), boom: n(6), w: n(7), r: n(8), rudder: n(9), sheet: n(10, 0.5), attack: n(11), throttle: n(12) };
    b.v = Math.hypot(b.u, b.w);
    G.theirsTgt = b;
    if (!G.theirs) G.theirs = { ...b };
  }
  function smoothBoat(dt) {
    const k = 1 - Math.exp(-dt * 10), t = G.theirsTgt, b = G.boat;
    if (!t) return;
    if (dist(t.x, t.z, b.x, b.z) > 40) { Object.assign(b, t); return; }
    b.x = wrapX(b.x + wrapDx(t.x - b.x) * k); b.z += (t.z - b.z) * k; b.h += angleDiff(t.h, b.h) * k;
    for (const f of ['u', 'w', 'r', 'v', 'sail', 'heel', 'boom', 'rudder', 'sheet', 'attack', 'throttle']) b[f] += (t[f] - b[f]) * k;
  }
  /** What the hands are doing now: the wheel stays where it is left; the sail and the sheet go up and down over seconds. */
  function handsNow(dt, atWheel) {
    const ch = atWheel && controls.mode === 'walk' ? controls.hands : { rudder: 0, sail: 0, oars: 0, sheet: 0 };
    const wd = atWheel && controls.mode === 'walk' ? controls.takeWheel() : 0;
    const turning = Math.abs(ch.rudder) > 0.05 || wd !== 0;
    if (turning) { G.vane = null; G.centering = false; G.holdH = null; G.wheel = clamp(G.wheel + ch.rudder * 0.8 * dt + wd, -1, 1); }
    else if (G.centering) { G.holdH = null; G.wheel = 0; if (Math.abs(G.boat.rudder) < 0.02) G.centering = false; }
    else if (G.holdH != null) {
      // holding the heading: the wheel against the error, damped by how fast the bow swings
      const h = G.boat.h, dh = angleDiff(h, G.holdPrev ?? h) / Math.max(dt, 1e-3); G.holdPrev = h;
      G.wheel = clamp(-1.5 * angleDiff(G.holdH, h) + 1.0 * dh, -1, 1);   // a positive wheel turns the bow to smaller h
    }
    else G.wheel = G.boat.rudder;
    if (G.sailTo != null) { if (Math.abs(ch.sail) > 0.1) G.sailTo = null; else { const d = G.sailTo - G.sail; G.sail += Math.sign(d) * Math.min(Math.abs(d), 0.4 * dt); if (Math.abs(d) < 1e-3) G.sailTo = null; } }
    if (atWheel) G.sail = clamp(G.sail + ch.sail * 0.4 * dt, 0, 1);
    if (G.manual && atWheel) G.sheetV = clamp(G.sheetV + ch.sheet * 0.5 * dt, 0, 1);
    if (turning && performance.now() - G.creakAt > 900) { G.creakAt = performance.now(); sound('ranger', 0.7); }
    return { wheel: turning || G.centering || G.holdH != null ? G.wheel : undefined, sheet: G.manual ? G.sheetV : null, sail: G.sail, oars: atWheel ? ch.oars : 0, vane: G.vane, throttle: hasEngine() ? THR[G.thr] : 0 };
  }
  /** One frame of the boat. Whoever has the watch steps it, at the wheel or not; the other follows what arrives; nobody: it lies at anchor. */
  function boatFrame(dt, t) {
    const st = G.state.boat, under = st.under, mine = under === G.seat;
    const flying = airAloft(G.state);
    if (mine) {
      const hands = handsNow(dt, G.helm);
      for (let left = dt; left > 1e-4;) {
        const s = Math.min(left, 0.05); left -= s;
        // In the air there is no ocean current under the keel — and the balloon drifts with the wind, half its speed.
        G.boat = sailStep(G.boat, hands, windAt(G.boat.x, G.boat.z, t), s, makeNow(t), flying ? [0, 0] : currentAt(G.boat.x, G.boat.z, t));
        G.boat.x = wrapX(G.boat.x);   // the world goes round: a ship that crosses the seam comes out of the other edge
        if (flying) { const w = windAt(G.boat.x, G.boat.z, t); G.boat.x = wrapX(G.boat.x + w[0] * 0.5 * s); G.boat.z += w[1] * 0.5 * s; }
      }
      const b = G.boat;
      G.net.boat([b.x, b.z, b.h, b.u, b.sail, b.heel, b.boom, b.w, b.r, b.rudder, b.sheet, b.attack ?? 0, hasEngine() ? THR[G.thr] : 0]);
      feedEngine(t);
      airClimb();
      // Tied up with the sail down: the anchor goes down.
      if (!flying && !G.helm && b.sail < 0.05 && Math.abs(b.u) < 0.6 && performance.now() - G.anchorAt > 3000) {
        for (const isl of islandsNear(b.x, b.z, 60)) { if (!isl.harbour) continue; const m = mooringOf(isl); if (dist(m.x, m.z, b.x, b.z) < 6) { G.anchorAt = performance.now(); dropAnchor(); break; } }
      }
    } else if (under && G.theirsTgt) {
      smoothBoat(dt);
    } else if (under) {
      // The watch is the other's and nothing has come yet: where the boat was last seen.
      G.boat = { ...G.boat, x: st.x, z: st.z, h: st.h };
    } else {
      G.theirs = G.theirsTgt = null;
      const tb = fight?.towBoat(t);
      G.boat = tb ? moored(tb.x, tb.z, tb.h) : moored(st.x, st.z, st.h);
    }
    // Under way with its watch ashore and nobody at the wheel: whoever is aboard takes the watch.
    if (under && !mine && !st.helm && G.aboard && G.peerOnline && !peer.aboard && Math.abs(G.boat.u) > 0.3 && performance.now() - G.watchAt > 1500) { G.watchAt = performance.now(); G.net.send({ k: 'watch' }); toast('Você ficou com a vigia do barco.'); }
    // The engine and the slip go to the world: the funnel smokes and the screw turns only while steaming.
    const steaming = steamingNow(t) && Math.abs(G.boat.throttle ?? 0) > 0.01, sl = G.state.slip;
    boatObj.set({ ...G.boat, oars: mine && G.helm ? controls.hands.oars : 0, steaming, throttle: mine ? (hasEngine() ? THR[G.thr] : 0) : (G.boat.throttle ?? 0), slip: Boolean(sl), alt: airAltOf(G.state), airFit: airFitted(G.state) }, t);
    dinFrame(dt, t);
  }

  // ----- the dinghy: carried on the boat, lowered beside it, rowed to a beach and drawn up
  const rowing = () => Boolean(G.inDin && G.state && G.state.dinghy.oars === G.seat);
  const asPts = (b) => (typeof b === 'function' ? b() : b);
  /** The world's dinghy when it has the boat's API; else a plain marker, so one can see where it is. */
  function ensureDin() {
    try {
      const d = typeof world.dinghy === 'function' ? world.dinghy() : null;
      if (d && ['set', 'deck', 'toWorld', 'toLocal'].every((k) => typeof d[k] === 'function')) { dinObj = d; return; }
    } catch (e) { console.warn('dinghy: using a marker (' + (e.message ?? e) + ')'); }
    const T = world.T, g = new T.Group();
    const hull = new T.Mesh(new T.BoxGeometry(1.3, 0.5, 3.2), new T.MeshLambertMaterial({ color: '#c9a36a' })); hull.position.y = 0.2; g.add(hull);
    const rim = new T.Mesh(new T.BoxGeometry(1.0, 0.1, 2.8), new T.MeshLambertMaterial({ color: '#8a5a3a' })); rim.position.y = 0.46; g.add(rim);
    g.visible = false; world.scene.add(g);
    const base = () => Math.max(SEA_LEVEL, terrainY(g.position.x, g.position.z));
    dinObj = {
      fallback: true, group: g,
      set(st) { g.visible = st.on === 'water'; g.position.set(st.x, Math.max(SEA_LEVEL, terrainY(st.x, st.z)), st.z); g.rotation.y = st.h; },
      deck: ([x, z]) => (Math.abs(x) < 0.5 && Math.abs(z) < 1.4 ? 0.35 : null),
      toWorld(p) { const x = p[0], z = p.length === 3 ? p[2] : p[1], y = p.length === 3 ? p[1] : 0.35, h = g.rotation.y; return [g.position.x + x * Math.cos(h) + z * Math.sin(h), base() + y, g.position.z - x * Math.sin(h) + z * Math.cos(h)]; },
      toLocal(p) { const dx = p[0] - g.position.x, dz = p[2] - g.position.z, h = g.rotation.y; return [dx * Math.cos(h) - dz * Math.sin(h), p[1] - base(), dx * Math.sin(h) + dz * Math.cos(h)]; },
      seatAt: [0, 0.3], boardAt: [[0.5, 0], [-0.5, 0]],
    };
  }
  const dinSeat = () => { const s = asPts(dinObj.seatAt); return Array.isArray(s) ? (Array.isArray(s[0]) ? s[0] : s) : [0, 0.3]; };
  const dinPos = () => (G.state?.dinghy.on === 'water' ? [G.din.x, G.din.z] : null);
  /** The dinghy in the water within `r` metres of me, or null. */
  function nearDinghy(r = 3.4) {
    const p = dinPos(); if (!p) return null;
    const d = dist(p[0], p[1], me.pos[0], me.pos[2]);
    return d < r ? { d } : null;
  }
  function onDinghy(seat, d) {
    if (!Array.isArray(d) || d.length < 7) return;
    const n = (i, def = 0) => (Number.isFinite(d[i]) ? d[i] : def);
    const b = { x: d[0], z: d[1], h: d[2], u: n(3), sail: 0, heel: 0, boom: 0, w: n(7), r: n(8), rudder: n(9), sheet: 0.5, attack: 0 };
    b.v = Math.hypot(b.u, b.w); G.dinTgt = b;
  }
  function dinFrame(dt, t) {
    const sd = G.state.dinghy;
    let oars = 0;
    if (sd.on !== 'water') { G.din = moored(G.boat.x, G.boat.z, G.boat.h); G.dinTgt = null; }
    else if (sd.oars === G.seat) {
      const ch = G.inDin && controls.mode === 'walk' ? controls.hands : { rudder: 0, sail: 0, oars: 0 };
      oars = clamp(ch.sail + ch.oars, -1, 1);
      for (let left = dt; left > 1e-4;) { const s2 = Math.min(left, 0.05); left -= s2; G.din = sailStep(G.din, { oars, wheel: ch.rudder }, windAt(G.din.x, G.din.z, t), s2, DINGHY, currentAt(G.din.x, G.din.z, t)); G.din.x = wrapX(G.din.x); }
      const b = G.din;
      G.net.dinghy([b.x, b.z, b.h, b.u, 0, b.heel, 0, b.w, b.r, b.rudder, 0.5, 0]);
    } else if (sd.oars && G.dinTgt) {
      const k = 1 - Math.exp(-dt * 10), tg = G.dinTgt, b = G.din;
      if (dist(tg.x, tg.z, b.x, b.z) > 30) Object.assign(b, tg);
      else { b.x = wrapX(b.x + wrapDx(tg.x - b.x) * k); b.z += (tg.z - b.z) * k; b.h += angleDiff(tg.h, b.h) * k; for (const f of ['u', 'w', 'r', 'v', 'rudder']) b[f] += (tg[f] - b[f]) * k; }
    } else { G.dinTgt = null; G.din = moored(sd.x, sd.z, sd.h); }
    dinObj.set({ ...G.din, on: sd.on, oars }, t);
  }
  function enterDin() {
    if (!G.state || G.state.dinghy.on !== 'water') return;
    if (G.aboard && !G.inDin) leftBoat();
    G.inDin = true; G.aboard = true; G.helm = false; G.local = nearDeck(dinSeat()); G.prevH = G.din.h; setMode('walk'); syncAboard();
    sound('porta', 0.4);
  }
  function unrow() {
    const b = G.din, r = G.net.send({ k: 'oars', on: false, at: { x: b.x, z: b.z, h: b.h } });
    if (r.ok) { controls.helmMode = false; document.body.classList.remove('m-row');  }
  }
  /** A place within 3 m of my feet where one can stand: dry, or in water the feet reach (up to chest deep). */
  function shallowSpot() {
    const sw = world.SWIM ?? 1.2;
    let best = null, bs = Infinity;
    for (let r = 1; r <= 3.01; r += 0.5) for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, x = me.pos[0] + Math.cos(a) * r, z = me.pos[2] + Math.sin(a) * r, g = groundY(x, z), dep = depthAt(x, z);
      if (g === null && dep >= sw - 0.05) continue;
      const score = (g !== null ? 0 : 10) + r;
      if (score < bs) { bs = score; best = [x, g ?? terrainY(x, z), z]; }
    }
    return best;
  }
  function exitDin() {
    if (rowing()) unrow();
    for (const pt of boardPts()) {
      const w = boatObj.toWorld([pt[0], boatObj.deck(pt) ?? 0.8, pt[1]]);
      if (dist(w[0], w[2], me.pos[0], me.pos[2]) < 4.4) { G.inDin = false; G.aboard = false; board(pt); return; }
    }
    const spot = shallowSpot();
    if (!spot) { toast('Fundo demais para descer. C pula na água.'); return; }
    G.inDin = false; G.aboard = false; me.pos = spot; sound('agua', 0.3);
  }
  function dinghyAction() {
    if (!G.state) return;
    if (G.inDin) { exitDin(); return; }
    if (!G.aboard) { toast('O bote se baixa a bordo do barco.'); return; }
    const sd = G.state.dinghy;
    if (sd.on === 'boat') {
      const b = G.boat, sb = starboardOf(b.h);
      for (const side of [1, -1]) {
        const at = { x: b.x + sb[0] * 3.8 * side, z: b.z + sb[1] * 3.8 * side, h: b.h };
        if (!afloat(at.x, at.z, DINGHY)) continue;
        const r = G.net.send({ k: 'launch', at });
        if (r.ok) { toast('Bote na água, ao lado do barco. Entre nele com E.'); sound('agua', 0.6); return; }
        if (r.error === 'under-way') { toast('Lance a âncora antes de baixar o bote.'); return; }
      }
      toast('Não há água para o bote aqui.'); return;
    }
    const r = G.net.send({ k: 'stow' });
    if (r.ok) { toast('Bote içado.'); sound('tirar', 0.6); } else toast(r.error === 'far' ? 'Traga o bote para o lado do barco.' : r.error === 'under-way' ? 'Lance a âncora primeiro.' : r.error === 'oars-taken' ? 'A outra pessoa está nos remos.' : 'Não deu.');
  }
  // ----- swimming: in on purpose from a pier, the boat or the dinghy, out by a ladder, a shore or a side
  /** True where my feet float (the world's rule: deeper than chest, and not on a pier's deck). */
  const swimsAt = (p) => !G.aboard && (typeof world?.swims === 'function' ? world.swims(p[0], p[2], p[1]) : groundY(p[0], p[2]) === null && depthAt(p[0], p[2]) > 1.2);
  const boatStill = () => (G.boat.v ?? 0) < 1;
  const dinStill = () => (G.din.v ?? Math.hypot(G.din.u ?? 0, G.din.w ?? 0)) < 1;
  /** A world point lies over the deck of the boat or of the dinghy afloat. */
  function onAnyHull(x, z) {
    for (const o of [boatObj, G.state?.dinghy.on === 'water' ? dinObj : null]) {
      if (!o) continue;
      const l = o.toLocal([x, 0, z]);
      if (o.deck([l[0], l[2]]) !== null) return true;
    }
    return false;
  }
  /**
   * Where a deliberate jump would land from here, or { why } when it is not allowed, or null when there is no edge:
   * from a pier's edge or end, over the rail of the boat or of the dinghy when it lies still (under 1 m/s).
   */
  function jumpSpot() {
    if (!world || !G.state || G.swim || G.fish || G.placing) return null;
    let plat = null, over = 1.0;
    if (G.inDin) { if (!dinStill()) return { why: 'O bote anda: espere parar para pular.' }; plat = dinObj; }
    else if (G.aboard) { if (G.helm || !onOpenDeck()) return null; if (!boatStill()) return { why: 'O barco anda: lance a âncora ou espere parar para pular.' }; plat = boatObj; over = 1.5; }
    else if (!onPier(me.pos[0], me.pos[2])) return null;
    const f = forward(me.yaw, 0), a0 = Math.atan2(f[2], f[0]), reach = plat ? 1.6 : 1.3;
    const onPlat = (x, z) => { if (!plat) return groundY(x, z) !== null; const l = plat.toLocal([x, 0, z]); return plat.deck([l[0], l[2]]) !== null; };
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
      const a = a0 + k * Math.PI / 8, dx = Math.cos(a), dz = Math.sin(a);
      let r = 0.3;
      while (r <= reach && onPlat(me.pos[0] + dx * r, me.pos[2] + dz * r)) r += 0.2;
      if (r > reach) continue;
      const x = me.pos[0] + dx * (r + over), z = me.pos[2] + dz * (r + over);
      if (groundY(x, z) !== null || depthAt(x, z) < 0.35 || onAnyHull(x, z)) continue;
      const deep = world.swims?.(x, z) ?? depthAt(x, z) > 1.2;
      return { to: [x, deep ? (world.floatY?.(x, z, clock()) ?? SEA_LEVEL - 1.3) : terrainY(x, z), z] };
    }
    return null;
  }
  window.__game.jumpSpot = () => jumpSpot();
    window.__game.screenOf = (at) => { world.camera.updateMatrixWorld(true); const v = new world.T.Vector3(at[0], at[1], at[2]).project(world.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, v.z]; };
  /** Into the water on purpose. */
  function jump() {
    const j = jumpSpot();
    if (!j) { toast(G.swim ? 'Você já está na água.' : G.helm ? 'Solte o timão antes de pular.' : 'Aqui não dá para pular na água.'); return; }
    if (j.why) { toast(j.why); return; }
    if (rowing()) unrow();
    endFish(); endWork(); cancelPlacing(); if (G.mode === 'build') setMode('walk');
    if (G.inDin) { G.inDin = false; G.aboard = false; document.body.classList.remove('m-row'); }
    else if (G.aboard) { leftBoat(); G.aboard = false; }
    me.pos = j.to; G.swim = swimsAt(me.pos); me.moved = G.restMoved = true;
    world.splash?.([j.to[0], j.to[2]], 0.9); sound('mergulho', 0.7);
    
  }
  /** The ladder at a pier's end that I am within reach of, with the world's two points; or null. */
  function ladderNear() {
    if (typeof world.ladderAt !== 'function') return null;
    for (const isl of islandsNear(me.pos[0], me.pos[2], 80)) {
      const d = isl.dock; if (!d || dist(d.x, d.z, me.pos[0], me.pos[2]) > d.d1 + 14) continue;
      const l = world.ladderAt(isl);
      if (l && dist(l.water[0], l.water[2], me.pos[0], me.pos[2]) < 2.4) return l;
    }
    return null;
  }
  /** What swimming offers the use key: a ladder, the boat's side, the dinghy's side. */
  function swimContext() {
    const l = ladderNear();
    if (l) return { kind: 'ladder', label: 'subir pela escada', ladder: l };
    let near = null, nd = 3.4;
    for (const pt of boardPts()) {
      const w = boatObj.toWorld([pt[0], boatObj.deck(pt) ?? 0.8, pt[1]]), d = dist(w[0], w[2], me.pos[0], me.pos[2]);
      if (d < nd) { nd = d; near = pt; }
    }
    const dp = dinPos(), dd = dp ? dist(dp[0], dp[1], me.pos[0], me.pos[2]) : Infinity;
    if (dd < 3.4 && dd < nd) return dinStill() ? { kind: 'enterDin', label: 'subir no bote', from: 'water' } : { kind: 'info', label: 'o bote anda: não dá para subir' };
    if (near) return boatStill() ? { kind: 'board', label: 'subir a bordo', pt: near, from: 'water' } : { kind: 'info', label: 'o barco anda: não dá para subir' };
    return null;
  }
  function climbLadder(l) {
    me.pos = [l.deck[0], l.deck[1], l.deck[2]]; G.swim = false; me.moved = G.restMoved = true; sound('sair', 0.7);
  }
  /** Each step: I am in the water, or I am not; the hands empty when I am, and a sound at the change. */
  function swimTick() {
    const was = G.swim; G.swim = swimsAt(me.pos);
    if (G.swim && !was) { endFish(); endWork(); cancelPlacing(); if (G.mode === 'build') setMode('walk'); sound('mergulho', 0.5); }
    else if (!G.swim && was) sound('sair', 0.4);
  }

  /** The anchor goes down where the boat is: it stops, the sails come down, nobody sails it. */
  function dropAnchor() {
    const b = G.boat, r = G.net.send({ k: 'anchor', at: { x: b.x, z: b.z, h: b.h } });
    if (r.ok) { G.helm = false; controls.helmMode = false; document.body.classList.remove('m-helm'); G.sail = 0; G.thr = 1; G.vane = null; G.holdH = null; toast('Âncora lançada.'); sound('bloco', 0.6); }
    return r.ok;
  }
  function toggleVane() {
    if (!G.helm) { toast('O piloto de vento fica no timão.'); return; }
    if (G.vane != null) { G.vane = null; toast('Piloto desligado.'); return; }
    const m = meet(G.boat, windAt(G.boat.x, G.boat.z, clock()), currentAt(G.boat.x, G.boat.z, clock()));
    G.vane = Math.max(0.2, m.beta); G.centering = false; toast('Piloto de vento: segura o ângulo de agora. Mexer no timão o desliga.');
  }
  function anchorAction() {
    if (!G.aboard || !G.state) return;
    if (airAloft(G.state)) { toast('No ar não se fundeia: pouse primeiro.'); return; }
    const st = G.state.boat;
    if (!st.under) { const r = G.net.send({ k: 'watch' }); if (r.ok) { G.sail = 0; toast('Âncora levantada. Vela e timão são seus.'); sound('tirar', 0.6); } return; }
    if (st.under !== G.seat) { toast('O barco está com a outra pessoa.'); return; }
    dropAnchor();
  }
  /** Why the rules refused an air op (the codes of air.js). */
  const AIR_WORDS = {
    fit: 'O envelope já está dobrado.', 'under-way': 'O barco está sob vigia: lance a âncora e solte o timão.',
    need: 'Falta material: 24 pano, 10 corda e 6 tábua.', 'no-fit': 'O navio não tem envelope: dobre o balão primeiro.',
    aloft: 'O navio já está no ar.', slip: 'O barco está na carreira.', watch: 'Pegue o timão para levantar.',
    grounded: 'O navio já está na água.', alt: 'Altura inválida.', act: 'Não deu.',
  };
  /** Sends an air op; says why not when the rules refuse it. */
  function airSend(act, alt) {
    const r = G.net.send({ k: 'air', act, ...(alt != null ? { alt } : {}) });
    if (!r.ok) toast(AIR_WORDS[r.error] ?? 'Não deu.');
    return r.ok;
  }
  /** Bends the envelope on: the ship gains its balloon (at anchor, with nobody at the wheel). */
  function airFit() { if (airSend('fit')) { sound('bloco', 0.6); toast('Envelope dobrado: o navio pode voar. Pegue o timão para levantar.'); } }
  /** Lifts off: the watch at the helm, from the water to the air. */
  function airCast() { if (airSend('cast')) { sound('porta', 0.6); toast('No ar! A roda do mouse sobe e desce.'); } }
  /** Sets back down on the water. */
  function airLand() { if (airSend('land')) { G.airTarget = null; sound('bloco', 0.6); toast('Pousado.'); } }
  /** A climb step toward the target (or one step up/down from where the ship holds): gradual, 5 m a step. */
  function airStep(d) {
    if (!G.helm || !airAloft(G.state)) return;
    const cur = G.airTarget ?? airAltOf(G.state);
    G.airTarget = clamp(cur + d, 0, AIR_MAX);
  }
  /** The climb, a step at a time: the watch asks the rules for the next 2 m toward the target, twice a second. */
  function airClimb() {
    if (!G.helm || !airAloft(G.state) || G.airTarget == null) return;
    if (performance.now() - G.airAt < 400) return;
    const cur = airAltOf(G.state);
    if (Math.abs(G.airTarget - cur) < 1) { G.airTarget = null; return; }
    G.airAt = performance.now();
    airSend('alt', nextAlt(cur, G.airTarget));
  }
  /** I step off the boat: with the watch, the anchor goes down unless the other is aboard to take it. */
  function leftBoat() {
    const st = G.state.boat;
    if (st.under !== G.seat) return;
    if (G.peerOnline && peer.aboard && !st.helm) { toast('A outra pessoa fica com o barco.'); return; }
    dropAnchor();
  }

  // ----- resources: gathering, fishing, stations, bags
  const inv = () => G.state?.inv?.[G.seat] ?? {};
  const eyeNow = () => [me.pos[0], me.pos[1] + EYE, me.pos[2]];
  /** The bags within reach besides mine: the boat's hold (aboard, or within 6 m of it) and the stash by a fire. */
  function reach() {
    const out = [];
    if (!G.state) return out;
    const b = G.boat;
    if ((G.aboard && !G.inDin) || dist(me.pos[0], me.pos[2], b.x, b.z) < 6) out.push({ key: 'hold', label: 'Porão do barco', max: holdOf(G.state) });
    if (G.state.stations.some((s) => s.kind === 'fire' && dist(s.x, s.z, me.pos[0], me.pos[2]) < 6)) out.push({ key: 'stash', label: 'Estoque da fogueira', max: STASH });
    return out;
  }
  const backWords = (node) => {
    const t = clock(), at = G.state.gone[node.id];
    if (at == null || isBack(node, at, t)) return null;
    const rem = NODE_KINDS[node.kind].back - (t - at);
    return rem < 45 ? 'volta em instantes' : `volta em uns ${Math.ceil(rem / 60)} min`;
  };
  /** The node I look at within 3 m: the world's ray when it has one, else the nearest one in front from the numbers. */
  function aimNodeNow() {
    if (G.aboard || G.helm || !G.state) return null;
    let node = null;
    // The world's ray first (it knows the shapes); when it finds nothing (a low bush, a patch of shells), the nearest in front.
    if (typeof world.nodeAt === 'function') { try { const id = world.nodeAt(eyeNow(), forward(me.yaw, me.pitch), 3.5); node = id ? nodeById(id) : null; } catch { node = null; } }
    if (!node) {
      const f = forward(me.yaw, 0), fl = Math.hypot(f[0], f[2]) || 1; let bd = Infinity;
      for (const n of nodesNear(me.pos[0], me.pos[2], 3)) {
        const dx = wrapDx(n.x - me.pos[0]), dz = n.z - me.pos[2], d = Math.hypot(dx, dz);
        if (d > 3 || (d > 0.8 && (dx * f[0] + dz * f[2]) / (d * fl) < 0.6) || d >= bd) continue;
        bd = d; node = n;
      }
    }
    return node && dist(node.x, node.z, me.pos[0], me.pos[2]) <= 3.5 ? node : null;
  }
  function aimStationNow() {
    if (G.aboard || G.helm || !G.state) return null;
    if (typeof world.stationAt === 'function') { try { const id = world.stationAt(eyeNow(), forward(me.yaw, me.pitch), 3.2); return id != null ? G.state.stations.find((s) => s.id === id) ?? null : null; } catch { /* fall back */ } }
    const f = forward(me.yaw, 0), fl = Math.hypot(f[0], f[2]) || 1; let best = null, bd = Infinity;
    for (const s of G.state.stations) {
      const dx = wrapDx(s.x - me.pos[0]), dz = s.z - me.pos[2], d = Math.hypot(dx, dz);
      if (d > 3 || (d > 1.4 && (dx * f[0] + dz * f[2]) / (d * fl) < 0.3) || d >= bd) continue;
      bd = d; best = s;
    }
    return best;
  }
  /** Water ahead at the end of a pier or aboard: [x, z] of a spot to cast to, or null. */
  function waterAhead() {
    if (!inv().rod || G.helm || !(G.aboard || onPier(me.pos[0], me.pos[2]))) return null;
    const f = forward(me.yaw, 0), fl = Math.hypot(f[0], f[2]) || 1;
    for (const d of [4, 5.5, 7]) { const x = me.pos[0] + f[0] / fl * d, z = me.pos[2] + f[2] / fl * d; if (groundY(x, z) === null) return [x, z]; }
    return null;
  }
  function workKind(node) { return TOOL_OF[node.kind] ?? 0; }
  function startGather(node) {
    const k = NODE_KINDS[node.kind], fast = k.fast && inv()[k.fast];
    G.work = { node, t0: performance.now(), dur: fast ? 0.8 : 1.6 };
  }
  function endWork() { if (G.work) { world?.gatherFx?.(G.work.node.id, 0); G.work = null; stage?.progress(null); } }
  function finishGather() {
    const node = G.work.node; endWork();
    const r = G.net.send({ k: 'gather', node: node.id, t: clock() });
    if (r.ok) { sound('colher'); const np = nodeAtPos(node), f = forward(me.yaw, 0); for (const k of Object.keys(yieldOf(node))) stage.pop(k, np, [me.pos[0] + f[0] * 0.5, me.pos[1] + 0.5, me.pos[2] + f[2] * 0.5], 750); } else toast(GATHER_WHY[r.error] ?? 'Não deu.');
  }
  let bob = null;
  function startFish(at) {
    G.fish = { t0: performance.now(), dur: 4.5, at, from: me.pos.slice() };
    const T = world.T; bob = new T.Mesh(new T.SphereGeometry(0.14, 10, 8), new T.MeshBasicMaterial({ color: '#ff5a4a' })); world.scene.add(bob);
    sound('pescar'); toast('A linha foi ao mar.');
  }
  function endFish() { if (bob) { world.scene.remove(bob); bob.geometry.dispose(); bob.material.dispose(); bob = null; } if (G.fish) { G.fish = null; stage?.progress(null); } }
  function finishFish() {
    endFish();
    const r = G.net.send({ k: 'fish', t: clock() });
    if (r.ok) { sound('pescar'); const f = forward(me.yaw, 0); stage.pop('fish', [G.fish?.at?.[0] ?? me.pos[0], me.pos[1] + 0.6, G.fish?.at?.[1] ?? me.pos[2]], [me.pos[0] + f[0] * 0.5, me.pos[1] + 0.5, me.pos[2] + f[2] * 0.5], 750); } else toast(r.error === 'wait' ? 'Os peixes sumiram por um instante.' : r.error === 'full' ? GATHER_WHY.full : 'Não deu.');
  }
  // putting a station down: a ghost in front of me, use to confirm
  let placeMesh = null;
  const STATION_LOOK = { fire: ['#ff8a3a', 1.2, 0.5], bench: ['#8a5a3a', 1.6, 0.9], kiln: ['#b5593b', 1.3, 1.2], loom: ['#c9b79a', 1.5, 1.4], forge: ['#4a4a52', 1.3, 1.1], yard: ['#8a6a40', 2.6, 1.4], post: ['#9a8a60', 1.6, 1.6] };
  function startPlacing(kind) {
    G.placing = { kind }; document.body.classList.add('m-place');
    const T = world.T, [col, w, hgt] = STATION_LOOK[kind] ?? ['#999', 1, 1];
    placeMesh = new T.Mesh(new T.BoxGeometry(w, hgt, w), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.55, depthWrite: false })); placeMesh.userData.h = hgt; world.scene.add(placeMesh);
    toast(kind === 'yard' ? 'Mire a beira da água, de frente para o mar, e use: fica vermelho onde o estaleiro não serve.' : 'Mire onde quer pôr e use de novo.');
  }
  function cancelPlacing() {
    if (!G.placing) return; G.placing = null; document.body.classList.remove('m-place');
    if (placeMesh) { world.scene.remove(placeMesh); placeMesh.geometry.dispose(); placeMesh.material.dispose(); placeMesh = null; }
  }
  const placeSpot = () => { const f = forward(me.yaw, 0), fl = Math.hypot(f[0], f[2]) || 1, x = me.pos[0] + f[0] / fl * 2.4, z = me.pos[2] + f[2] / fl * 2.4; return groundY(x, z) === null ? null : [x, groundY(x, z), z]; };
  function putStation() {
    const sp = placeSpot(); if (!sp) { toast('Aqui não dá para pôr.'); return; }
    const r = G.net.send({ k: 'station', kind: G.placing.kind, at: [sp[0], sp[2]], yaw: me.yaw });
    if (r.ok) { toast(`${ITEMS[G.placing.kind].name} posta.`); sound('bloco'); cancelPlacing(); } else toast(r.error === 'full' ? 'Há estações demais.' : r.error === 'water' ? 'O estaleiro fica na beira da água, de frente para o mar: vire-se para a água (a carreira desce uns 16 m até onde o barco flutua).' : r.error === 'ground' ? 'Aqui não dá para pôr.' : r.error === 'need' ? 'Falta o estaleiro na mochila.' : 'Não deu.');
  }
  // the stations the world does not draw yet: simple volumes from the state
  let stFallback = null;
  function drawStations(list) {
    if (typeof world.stations === 'function') { world.stations(list); return; }
    const T = world.T; if (stFallback) { world.scene.remove(stFallback); }
    stFallback = new T.Group();
    for (const s of list) {
      const [col, w, hgt] = STATION_LOOK[s.kind] ?? ['#999', 1, 1], m = new T.Mesh(s.kind === 'kiln' ? new T.SphereGeometry(w / 2, 10, 8) : new T.BoxGeometry(w, hgt, w), new T.MeshLambertMaterial({ color: col }));
      m.position.set(s.x, (groundY(s.x, s.z) ?? 0) + hgt / 2, s.z); m.rotation.y = s.yaw; stFallback.add(m);
    }
    world.scene.add(stFallback);
  }
  function workFrame(now) {
    if (G.work) {
      const n = G.work.node;
      const tapped = now < (G.tapHold ?? 0);
      if ((!G.useHeld && !tapped) || (!tapped && G.aimNode?.id !== n.id) || G.helm || G.aboard) endWork();
      else { const p = Math.min(1, (now - G.work.t0) / 1000 / G.work.dur); world.gatherFx?.(n.id, p); stage.progress(nodeAtPos(n), p); if (p >= 1) finishGather(); }
    }
    if (G.fish) {
      const f = G.fish, p = Math.min(1, (now - f.t0) / 1000 / f.dur);
      if (dist(me.pos[0], me.pos[2], f.from[0], f.from[2]) > 2 && !G.aboard) endFish();
      else {
        stage.progress([f.at[0], (world.seaHeight?.(f.at[0], f.at[1], clock()) ?? -0.3) + 0.5, f.at[1]], p);
        if (bob) bob.position.set(f.at[0], (world.seaHeight?.(f.at[0], f.at[1], clock()) ?? -0.3) + 0.04 + Math.sin(now / 250) * 0.05, f.at[1]);
        if (p >= 1) finishFish();
      }
    }
    if (placeMesh && G.placing) { const sp = placeSpot(); placeMesh.visible = Boolean(sp); if (sp) { placeMesh.position.set(sp[0], sp[1] + placeMesh.userData.h / 2, sp[2]); placeMesh.material.color.set(G.placing.kind === 'yard' && sp && !yardFits(sp[0], sp[2], me.yaw) ? '#d04a3a' : STATION_LOOK[G.placing.kind]?.[0] ?? '#999'); } }
  }

  // ----- the weather heard: rain, the wind's voice, a louder sea in a swell, thunder a moment after a flash
  const voices = {};
  function startVoices() {
    for (const n of ['chuva', 'vento', 'rajada', 'ondas', 'respingo', 'rebentacao', 'panejar', 'raspar', 'motor', 'balao', 'panos', 'motorasa', 'motorasa2', 'corrida']) voices[n] ??= audio.start(n, { gain: 0 });
    G.voices = voices; G.voiceLevels = { rain: 0, wind: 0, gust: 0, swell: 0 }; G.thunders = 0;
  }
  const hash01 = (n) => { let x = Math.imul(n | 0, 0x9e3779b1) >>> 0; x = Math.imul(x ^ (x >>> 15), 0x85ebca6b) >>> 0; x = (x ^ (x >>> 13)) >>> 0; return x / 4294967296; };
  let weatherAtMs = 0, flashOn = false, thunderAt = 0, lastBucket = -1;
  /** What the sky does where I am: the world's own reading when it has one, else the numbers. G.forceWeather is for tests. */
  const weatherNow = (t) => ({ flash: 0, ...(G.forceWeather ?? world.weather ?? weatherAt(me.pos[0], me.pos[2], t)) });
  function weatherFrame(t, now) {
    if (!voices.chuva || now - weatherAtMs < 200) return;
    weatherAtMs = now;
    const w = weatherNow(t), wind = windAt(me.pos[0], me.pos[2], t), sp = Math.hypot(wind[0], wind[1]);
    const L = { rain: clamp(w.rain, 0, 1) * 0.55, wind: clamp((sp - 2) / 10, 0, 1) * 0.5, gust: clamp((sp - 7.5) / 7, 0, 1) * 0.38, swell: clamp(((w.swell ?? 1) - 0.8) / 1.8, 0, 1) * 0.5 };
    // The bow's spray (the world's number), the shore's surf, and the sail shaking when it luffs under way.
    const bt = G.boat, felt = meet(bt, wind, currentAt(bt.x, bt.z, t)).speed;
    L.spray = G.aboard && !G.inDin && boatObj ? clamp(Number(boatObj.spray) || 0, 0, 1) * 0.45 : 0;
    L.surf = clamp(Number(world.surf) || 0, 0, 1) * 0.5;
    L.luff = G.aboard && !G.inDin && G.state?.boat.under && bt.sail > 0.3 && (bt.attack ?? 1) < 0.06 ? Math.min(1, felt / 8) * 0.4 : 0;
    voices.chuva.gain(L.rain); voices.vento.gain(L.wind); voices.rajada.gain(L.gust); voices.ondas.gain(L.swell);
    L.scrape = G.aboard && !G.inDin && (bt.touch || underKeel(bt.x, bt.z, makeOf(G.state)) < 0.1) ? 0.35 : 0;
    voices.raspar.gain(L.scrape);
    L.engine = G.state && hasEngine() && steamingNow(t) && Math.abs(G.boat.throttle ?? 0) > 0.01 ? (0.12 + 0.3 * Math.abs(G.boat.throttle)) * (G.aboard && !G.inDin ? 1 : 0.4) : 0;
    voices.motor?.gain(L.engine);
    voices.respingo.gain(L.spray); voices.rebentacao.gain(L.surf); voices.panejar.gain(L.luff);
    G.voiceLevels = L;
    // Thunder follows a flash by a moment (the sky's flash when the world reports one; else the storm's own slow beat).
    let flash = w.flash > 0.5;
    if (!world.weather && !G.forceWeather && w.storm > 0.6) { const b = Math.floor(t / 11); if (b !== lastBucket) { lastBucket = b; if (hash01(b + 7) < 0.45) { flash = true; flashOn = false; } } }
    if (flash && !flashOn) { flashOn = true; if (!thunderAt) thunderAt = now + 800 + hash01(Math.floor(now / 100)) * 2200; G.thunderPending = true; }
    if (!flash && (w.flash ?? 0) < 0.2) flashOn = false;
    if (thunderAt && now >= thunderAt) { thunderAt = 0; G.thunderPending = false; G.thunders++; audio.play('trovao', { gain: 0.35 + 0.3 * clamp(w.storm ?? 0.5, 0, 1) }); }
  }

  // ----- aboard: the deck carries me
  /** Stand where the ship's wheel is (its anchor, in 3D). */
  function atHelm() {
    const ha = boatObj.anchors?.helm?.at;
    if (ha) { G.lf = [ha[0], boatObj.stand?.(ha[0], ha[2], ha[1]) ?? ha[1], ha[2]]; G.local = [ha[0], ha[2]]; G.lastLocal = G.local; }
    else G.local = nearDeck(helmAt());
  }
  /** Where the deck is open to the sky: not below decks, not in a deckhouse. */
  const onOpenDeck = () => !(G.aboard && !G.inDin && boatObj.inside?.(G.lf));
  const helmNear = () => { const hp = helmAt(), ha = boatObj.anchors?.helm?.at; return Math.hypot(G.local[0] - hp[0], G.local[1] - hp[1]) < 2.4 && (!ha || !G.lf || Math.abs(G.lf[1] - ha[1]) < 1.3); };
  const helmAt = () => boatObj.helmAt ?? [0, 3.4];
  const boardPts = () => { const b = typeof boatObj.boardAt === 'function' ? boatObj.boardAt() : boatObj.boardAt; return Array.isArray(b) ? (Array.isArray(b[0]) ? b : [b]) : [[1, 0], [-1, 0]]; };
  /** My feet from my place in the boat's frame. */
  function syncAboard() {
    if (G.inDin) {
      const o = dinObj, y = o.deck(G.local) ?? 0.3, w = o.toWorld([G.local[0], y, G.local[1]]);
      me.pos = [w[0], w[1], w[2]]; return;
    }
    // On the ship I stand in its frame, in 3D (G.lf). Whoever sets the 2D place G.local (boarding, the wheel, a test)
    // gets the height the ship's own walk finds there, near the height I had.
    const o = boatObj;
    if (!G.lf || G.local !== G.lastLocal) {
      const y = o.stand?.(G.local[0], G.local[1], G.lf?.[1]) ?? o.stand?.(G.local[0], G.local[1]) ?? o.deck(G.local) ?? 0.8;
      G.lf = [G.local[0], y, G.local[1]];
    }
    const w = o.toWorld(G.lf);
    me.pos = [w[0], w[1], w[2]];
    G.local = [G.lf[0], G.lf[2]]; G.lastLocal = G.local;
  }
  const nearDeck = (p) => { const o = platObj(); let q = p; for (let i = 0; i < 12 && o.deck(q) === null; i++) q = [q[0] * 0.85, q[1] * 0.85]; return o.deck(q) === null ? [0, 0] : q; };
  function board(pt) {
    G.aboard = true; G.local = nearDeck(pt); G.prevH = G.boat.h; setMode('walk'); syncAboard(); sound('porta', 0.5);
  }
  /** A place on a pier or dry ground within 3 m of my feet, or null. */
  function landing() {
    let best = null, bd = Infinity;
    for (let r = 1; r <= 3.01; r += 0.5) for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, x = me.pos[0] + Math.cos(a) * r, z = me.pos[2] + Math.sin(a) * r, g = groundY(x, z);
      if (g !== null && Math.abs(g - me.pos[1]) < 2.2 && r < bd) { bd = r; best = [x, g, z]; }
    }
    return best;
  }
  function useContext() { const c = context(); if (c) useCtx(c); }
  function useCtx(c) {
    if (c.kind === 'info') return;
    if (c.kind === 'fight') { fight?.use(c); return; }
    if (c.kind === 'thing') { G.useAt = performance.now(); G.heldDone = false; c.entry.act(false); return; }
    if (c.kind === 'put') { putStation(); return; }
    if (c.kind === 'haul') { haulYard(c.stn); return; }
    if (c.kind === 'shipPanel') { if (G.mode !== 'ship') { sound('bip'); setMode('ship'); } else shipPut(); return; }
    if (c.kind === 'station') { sound('bip'); const ps = yardObj?.pointers(c.stn.id) ?? []; if (ps.length) G.point = { list: ps, at: performance.now() }; toast(haulWhy(c.stn) ? `Agora não: ${haulWhy(c.stn)}. A mesa e o guincho ficam ao lado.` : 'A mesa tem os modelos; o guincho puxa o barco.'); return; }
    if (c.kind === 'make') { openBook('make', { station: { kind: c.stn.kind, id: c.stn.id } }); return; }
    if (c.kind === 'gather') { startGather(c.node); return; }
    if (c.kind === 'fish') { startFish(c.at); return; }
    if (c.kind === 'reel') { endFish(); toast('Linha recolhida.'); return; }
    if (c.kind === 'ladder') { climbLadder(c.ladder); return; }
    if (c.kind === 'enterDin') { enterDin(); if (c.from === 'water') sound('sair', 0.6); return; }
    if (c.kind === 'row') { const r = G.net.send({ k: 'oars', on: true }); if (r.ok) { controls.helmMode = true; document.body.classList.add('m-row'); G.din = { ...G.din }; sound('porta', 0.4); } else toast('Não deu.'); return; }
    if (c.kind === 'unrow') { unrow(); return; }
    if (c.kind === 'board') { board(c.pt); if (c.from === 'water') { G.swim = false; sound('sair', 0.7); } return; }
    if (c.kind === 'airfit') { airFit(); return; }
    if (c.kind === 'leave') { leftBoat(); G.aboard = false; me.pos = c.to; sound('porta', 0.5); return; }
    if (c.kind === 'helm') {
      const st = G.state.boat;
      if (st.helm && st.helm !== G.seat) { toast('O timão está com a outra pessoa.'); return; }
      G.taking = true;
      const r = G.net.send({ k: 'helm', on: true });
      G.taking = false;
      if (!r.ok) { toast(r.error === 'helm-taken' ? 'O timão está com a outra pessoa.' : 'Não deu.'); return; }
      G.helm = true; dialState.rel = null; G.holdH = null; G.sail = G.state.boat.under === G.seat ? G.sail : (G.boat.sail ?? 0); G.wheel = G.boat.rudder; G.vane = null; controls.helmMode = true; document.body.classList.add('m-helm');
      atHelm(); G.prevH = G.boat.h; me.yaw = G.boat.h; me.pitch = -0.05; setMode('walk'); syncAboard();
      return;
    }
    if (c.kind === 'unhelm') {
      G.net.send({ k: 'helm', on: false });
      G.helm = false; controls.helmMode = false; document.body.classList.remove('m-helm'); 
    }
  }
  const THINGS = new Set(['site', 'card', 'packItem', 'otherItem', 'chest', 'hold', 'peer', 'paper', 'tag', 'scales', 'quay', 'fitting', 'event']);
  const nodeAtPos = (n) => [n.x, (groundY(n.x, n.z) ?? 0) + 0.9 * (n.s ?? 1), n.z];
  /** What a press does to a gatherable thing: gather it, or say why not. */
  function nodeCtx(nd) {
    const k = NODE_KINDS[nd.kind], bw = backWords(nd);
    if (bw) return { kind: 'info', label: `${k.name}: ${bw}`, node: nd };
    if (k.tool && !inv()[k.tool]) return { kind: 'info', label: `${k.name}: precisa de ${ITEMS[k.tool].name}`, node: nd };
    return { kind: 'gather', label: `colher ${k.name}`, node: nd };
  }
  /** A station seen: the yard offers the slip; the others are looked at (the recipe cards hang behind them) and taken back by the second verb. */
  function stationCtx(s) {
    if (s.kind === 'yard') {
      if (G.state.slip) return { kind: 'shipPanel', label: 'ver o navio na carreira', stn: s };
      if (!haulWhy(s)) return { kind: 'haul', label: 'o estaleiro: puxar o barco para a carreira', stn: s };
      return { kind: 'station', label: 'estaleiro', stn: s };
    }
    const back = s.kind === 'fire' || s.kind === 'post' ? null : { label: 'pegar de volta', act: () => { const r = G.net.send({ k: 'station', id: s.id }); if (r.ok) sound('tirar', 0.6); else toast('não deu'); } };
    if (s.kind === 'post') return { kind: 'info', label: STATIONS[s.kind] ?? 'estação', stn: s, verb2: back };
    return { kind: 'make', label: `${STATIONS[s.kind] ?? 'estação'}: fazer`, stn: s, verb2: back };
  }
  /** The galley aboard, when I stand by it: its stove is the ship's fire, so the book opens on the fire recipes. */
  function galleyCtx() {
    if (!G.aboard || G.inDin || !boatObj?.nav?.furniture) return null;
    const f = boatObj.nav.furniture.find((q) => q.kind === 'galley');
    if (!f) return null;
    const at = boatObj.toWorld([(f.x0 + f.x1) / 2, (f.y0 + f.y1) / 2, (f.z0 + f.z1) / 2]);
    if (Math.hypot(at[0] - me.pos[0], at[2] - me.pos[2]) > 2.5 || Math.abs(at[1] - me.pos[1]) > 2) return null;
    return { kind: 'make', label: 'cozinha: fazer', stn: { kind: 'fire', id: 'galley' }, at };
  }
  /** What the use key does now: { kind, label, ... } or null. */
  function context() {
    if (!world || !boatObj || !G.state) return null;
    if (G.placing) return { kind: 'put', label: 'pôr aqui' };
    if (G.fish) return { kind: 'reel', label: 'recolher a linha' };
    // A gun that stands on the deck offers itself before the wheel: at the wheel it is the wheel the person wants,
    // so a gun's offer gives way to it (the deck is small and the guns stand within its reach).
    { const fc = fight?.context(); if (fc && !(fc.act === 'gun' && G.aboard && !G.inDin && helmNear())) return fc; }
    if (G.swim) return swimContext();
    if (G.mode === 'ship') return { kind: 'shipPanel', label: 'ver o navio e lançar' };
    if (G.helm) return { kind: 'unhelm', label: 'soltar o timão', verb2: { label: 'centrar o leme', act: () => { G.centering = true; G.vane = null; } } };
    if (G.inDin) {
      const sd = G.state.dinghy;
      const out = { label: 'sair do bote', act: () => exitDin() };
      if (sd.oars === G.seat) return { kind: 'unrow', label: 'recolher os remos', verb2: out };
      if (sd.oars) return { kind: 'info', label: 'os remos estão com a outra pessoa', verb2: out };
      return { kind: 'row', label: 'remar', verb2: out };
    }
    const fe = G.focusEntry;
    if (fe?.act && THINGS.has(fe.kind) && !((fe.kind === 'hold' || fe.kind === 'peer') && G.aboard && !G.inDin && helmNear())) return { kind: 'thing', label: fe.word, entry: fe };
    const dn = nearDinghy();
    if (dn && !G.aboard) return { kind: 'enterDin', label: 'entrar no bote' };
    if (G.aboard) {
      const hp = helmAt();
      if (helmNear()) return { kind: 'helm', label: 'pegar o timão' };
      if (!onOpenDeck()) return galleyCtx();
      if (dn) return { kind: 'enterDin', label: 'entrar no bote' };
      const to = landing();
      // Looking towards the pier it is "desembarcar"; looking out to the water, with a rod, it is "pescar".
      const wa = waterAhead(), f = forward(me.yaw, 0);
      const toward = to && (to[0] - me.pos[0]) * f[0] + (to[2] - me.pos[2]) * f[2] > 0.3 * Math.hypot(to[0] - me.pos[0], to[2] - me.pos[2]);
      if (to && (toward || !wa)) return { kind: 'leave', label: 'desembarcar', to };
      // The envelope: bent on at anchor, with nobody at the wheel and none under way.
      const bst = G.state.boat;
      if (!airFitted(G.state) && !bst.under && !bst.helm) return { kind: 'airfit', label: 'envelope · dobrar o balão (24 pano, 10 corda, 6 tábua)' };
      return wa ? { kind: 'fish', label: 'pescar', at: wa } : null;
    }
    for (const pt of boardPts()) {
      const w = boatObj.toWorld([pt[0], boatObj.deck(pt) ?? 0.8, pt[1]]);
      if (dist(w[0], w[2], me.pos[0], me.pos[2]) < 3 && Math.abs(w[1] - me.pos[1]) < 2.5) return { kind: 'board', label: 'embarcar', pt };
    }
    // Near a yard, the yard is what the first prompt offers (arriving at home, the slip is in front of the eye).
    const stn = G.aimStation ?? (G.aimNode ? null : G.state.stations.find((y) => y.kind === 'yard' && dist(y.x, y.z, me.pos[0], me.pos[2]) < 9) ?? null);
    if (stn?.kind === 'yard') {
      if (G.state.slip) return { kind: 'shipPanel', label: 'ver o navio na carreira' };
      if (!haulWhy(stn)) return { kind: 'haul', label: 'o estaleiro: puxar o barco para a carreira', stn };
      if (G.aimStation) return { kind: 'station', label: 'estaleiro', stn };
    } else if (stn && !G.aimStation) { /* not a yard: nothing */ }
    if (stn && G.aimStation) return stationCtx(stn);
    const nd = G.aimNode;
    if (nd) {
      const k = NODE_KINDS[nd.kind], bw = backWords(nd);
      return nodeCtx(nd);
    }
    const wa = waterAhead();
    return wa ? { kind: 'fish', label: 'pescar', at: wa } : (explore?.digCtx() ?? null);
  }

  // ----- the net
  function onStatus(s) {
    const was = G.status; G.status = s;
        if (s === 'full') showFull();
  }
  function showFull() {
    G.started = false; controls.mode = 'panel';
    firstPage?.close(); firstPage = createFirstPage({ invited: null, note: 'Este mar já tem duas pessoas.', only: [['Voltar ao começo', () => { forgetIsland(); location.hash = ''; location.reload(); }]], onStart() {}, redraw: () => overlay.invalidate() });
    controls.lock(false); overlay.invalidate();
  }
  function start({ mode, island, avatar, tone, fresh }) {
    G.ownChoice = { avatar, tone };
    audio.resume(); G.sea ??= audio.start('ambiente', { gain: 0.55 }); startVoices();
    G.started = true; controls.mode = 'walk'; G.globeReady = mode === 'local';
    G.inviteOnWelcome = fresh && mode === 'online';
    G.net = openIsland({ id: island?.id, key: island?.key, local: mode === 'local', onState: (s, i) => onState(s, i), onPresence, onPeer, onEmote, onStatus, onBoat, onDinghy, onGlobe, onFoe: (s, l) => fight?.onFoe(s, l), onKeeper: (id, by, at) => fight?.onKeeper(id, by, at) });
    window.__game.net = G.net;
    setStyle(G.style);
    if (G.net.state) onState(G.net.state, { why: 'welcome' });
      }

  // ----- islands found, the areas entered and their names, fast travel
  /** The area's name as it is lettered over the world as one enters: the kind, small and spaced, over the name. */
  const KIND_NEW = { oceano: 'NOVO OCEANO', mar: 'NOVO MAR', golfo: 'NOVO GOLFO', 'baía': 'NOVA BAÍA', estreito: 'NOVO ESTREITO', canal: 'NOVO CANAL', gelo: 'NOVO GELO' };
  /** A name to show: one at a time, the next waits its turn; a big one for a first sight stays longer. */
  function pushTitle(t) {
    if (G.title && G.title.key === t.key) return;
    if (G.titles.some((q) => q.key === t.key)) return;
    if (!G.title) { G.title = { ...t, t0: performance.now(), dur: t.big ? 5200 : 2400 }; return; }
    if (G.titles.length < 3) G.titles.push(t);
  }
  function titleFrame(now) {
    const T = G.title; if (!T) return;
    if (now - T.t0 > T.dur) { G.title = null; const n = G.titles.shift(); if (n) G.title = { ...n, t0: now, dur: n.big ? 5200 : 2400 }; }
  }
  /** What the HUD draws of the title: the words and an opacity in 5% steps (it fades in, holds and fades out). */
  function titleModel(now) {
    const T = G.title; if (!T) return null;
    const e = now - T.t0, a = Math.min(1, e / 450, (T.dur - e) / 900);
    return { cap: T.cap, name: T.name, big: Boolean(T.big), a: Math.round(clamp(a, 0, 1) * 20) / 20 };
  }
  /** Sends `find` for an island; says so, and names a continent the first time one of its lands is seen. */
  function findIsland(isl, how) {
    if (!isl || G.state.found[isl.id] || G.finding.has(isl.id)) return;
    G.finding.add(isl.id);
    const ct = isl.continent != null ? continents()[isl.continent] : null, firstOfContinent = Boolean(ct) && !ct.islands.some((i) => G.state.found[i]);
    const r = G.net.send({ k: 'find', island: isl.id });
    if (!r.ok) return;
    toast(`${how} · ${isl.name}`); sound('luz');
    if (firstOfContinent) pushTitle({ key: `ct${ct.id}`, cap: 'NOVO CONTINENTE', name: ct.name, big: true });
  }
  function checkFound() {
    if (G.aboard || !G.state) return;
    const { island, inland } = nearestIsland(me.pos[0], me.pos[2]);
    if (!island || inland < 0.5) return;
    findIsland(island, 'ilha nova');
  }
  /** Twice a second: lands in sight of the ship, the areas the ship and I are in (their names), the first sight of a sea. */
  function discoverFrame(now) {
    if (!G.state || !G.net || !G.started || G.passage || now - G.discAt < 450) return;
    G.discAt = now;
    const st = G.state, onBoard = G.aboard && !G.inDin;
    if (onBoard && !st.slip) for (const isl of islandsNear(G.boat.x, G.boat.z, 150)) findIsland(isl, 'ilha avistada');
    const spots = [[G.boat.x, G.boat.z, onBoard]];
    if (!onBoard) spots.push([me.pos[0], me.pos[2], true]);
    for (const [x, z, focal] of spots) {
      const ar = areaAt(x, z); if (!ar) continue;
      const first = !st.areas?.[ar.id] || G.entering.has(ar.id);   // a sea the rules took in a moment ago is still new to the eye
      if (!st.areas?.[ar.id] && !G.entering.has(ar.id)) { G.entering.add(ar.id); G.net.send({ k: 'enter', area: ar.id }); }
      if (!focal) continue;
      // a place counts once it has held for two looks (a shore line is not a flicker of names)
      if (G.areaCand === ar.id) G.areaCount++; else { G.areaCand = ar.id; G.areaCount = 1; }
      if (G.areaCount >= 2 && G.areaShown !== ar.id) {
        G.areaShown = ar.id; if (first && st.areas?.[ar.id]) G.entering.delete(ar.id);
        pushTitle({ key: `a${ar.id}${first ? 'n' : ''}`, cap: first ? KIND_NEW[ar.kind] ?? 'NOVO LUGAR' : '', name: ar.name, big: first });
      }
    }
  }

  // ----- fast travel: the chart offers it, the rules do it, the screen lies in between
  const TRAVEL_WORDS = {
    slip: 'O navio está na carreira do estaleiro.', watch: 'Só quem está no comando do navio pode viajar.', port: 'Esse porto ainda não foi descoberto.',
    dinghy: 'O bote está na água: içe-o a bordo antes.', same: 'O navio já está nesse porto.', shallow: 'O navio é fundo demais para esse porto.',
  };
  /** Why a fast travel to the port on island `id` is not offered now, in words; null when it is. */
  function travelWhy(id) {
    const st = G.state, isl = islands()[id];
    if (!st || !isl) return 'sem mar';
    if (G.fly) return 'Pouse antes de viajar.';
    if (!st.found[id] || !portOf(st, id)) return TRAVEL_WORDS.port;
    if (st.slip) return TRAVEL_WORDS.slip;
    if ((st.boat.under && st.boat.under !== G.seat) || (st.boat.helm && st.boat.helm !== G.seat)) return TRAVEL_WORDS.watch;
    if (!G.aboard || G.inDin) return G.inDin ? 'Saia do bote e suba a bordo do navio.' : 'Suba a bordo do navio para viajar.';
    if (G.peerOnline && !peer.aboard) return 'A outra pessoa precisa estar a bordo.';
    if (G.peerOnline && peer.inDin) return 'A outra pessoa está no bote: ela precisa estar a bordo.';
    if (st.dinghy.on !== 'boat') return TRAVEL_WORDS.dinghy;
    if (atPort(st, id)) return TRAVEL_WORDS.same;
    if (!anchorageOf(isl, makeOf(st).draft)) return TRAVEL_WORDS.shallow;
    return null;
  }
  const worldReady = () => { try { if (typeof world.ready === 'function') return Boolean(world.ready()); const s = world.stats?.(); return !(s && s.building > 0); } catch { return true; } };
  /** The between-screen: fades to the chart with the course drawn, does `act` once it is opaque, holds until the world has drawn the new place. */
  function startPassage(P) {
    if (G.passage) return false;
    if (book?.isOpen) book.close();
    controls.releaseTouch?.(); controls.mode = 'panel'; controls.lock(false);
    G.passage = { phase: 'out', t0: performance.now(), a: 0, k: 0, min: 2200, ...P };
    overlay?.invalidate(); return true;
  }
  function passageFrame(now) {
    const P = G.passage; if (!P) return;
    const el = now - P.t0;
    if (P.phase === 'out') {
      P.a = clamp(el / 450, 0, 1);
      if (el >= 450) {
        const r = P.act();
        if (!r.ok) { P.phase = 'back'; P.t1 = now; toast(TRAVEL_WORDS[r.error] ?? 'Não deu para viajar.'); } else { P.phase = 'hold'; P.t1 = now; }
      }
    } else if (P.phase === 'hold') {
      const h = now - P.t1; P.a = 1; P.k = clamp(h / P.min, 0, 1);
      if (h >= P.min && (worldReady() || h > 9000)) { P.phase = 'back'; P.t1 = now; }
    } else {
      P.a = clamp(1 - (now - P.t1) / 650, 0, 1);
      if (P.a <= 0) { G.passage = null; if (G.started && !book?.isOpen) bookClosed(); G.areaShown = null; G.areaCount = 0; sendRest(); }
    }
    overlay?.invalidate();
  }
  function startTravel(id) {
    const why = travelWhy(id);
    if (why) { toast(why); return false; }
    const st = G.state, isl = islands()[id], where = anchorageOf(isl, makeOf(st).draft) ?? pierHead(isl);
    return startPassage({
      from: { x: G.boat.x, z: G.boat.z }, to: { x: where.x, z: where.z }, name: portOf(st, id)?.name ?? isl.name, msg: 'Em viagem para',
      act: () => G.net.send({ k: 'travel', port: id, t: G.net.clock() }),
    });
  }
  /** The port where the ship lies now (within the reach the rules give a port), or null. */
  let shipPortAt = 0, shipPortId = null;
  function shipPort() {
    const now = performance.now();
    if (now - shipPortAt < 1000 || !G.state) return shipPortId;
    shipPortAt = now; shipPortId = null;
    for (const id of portIds(G.state)) if (atPort(G.state, id)) { shipPortId = id; break; }
    return shipPortId;
  }
  /** A person without the ship goes to the landing of the port where it lies: the game places people. */
  function goToShip(id) {
    if (G.fly) { toast('Pouse antes de ir ao barco.'); return false; }
    const isl = islands()[id], l = landingOf(isl), gy = groundY(l.x, l.z);
    if (gy === null) { toast('Não achei o cais.'); return false; }
    return startPassage({
      from: { x: me.pos[0], z: me.pos[2] }, to: { x: l.x, z: l.z }, name: portOf(G.state, id)?.name ?? isl.name, msg: 'A caminho do barco, em', min: 1500,
      act: () => {
        const at = pierHead(isl), yaw = Math.atan2(l.x - at.x, l.z - at.z) + Math.PI;
        me.pos = [l.x, gy, l.z]; me.yaw = yaw; me.pitch = 0; G.swim = false; G.lf = null; me.moved = G.restMoved = true;
        return { ok: true };
      },
    });
  }

  // ----- the helm's reading: what the panel's instruments say, read once a frame aboard
  /** Words follow the wind through a soft filter (it turns, it never jumps), and change only after holding a moment. */
  const dialState = { rel: null, kn: 0, stuck: false, squall: false, stallW: false };
  /** A word that has to stay true for 1.6 s before it replaces the old one. */
  function held(D, key, cand, now) {
    const pk = key + 'Pend';
    if (cand === D[key]) D[pk] = null; else if (!D[pk] || D[pk].v !== cand) D[pk] = { v: cand, at: now }; else if (now - D[pk].at > 1.6) { D[key] = cand; D[pk] = null; }
    return D[key];
  }
  const fullWind = (w) => Math.hypot(w[0], w[1]) * KNOT;
  /** The helm's model: every instrument of the panel, for the screen's copy and the world's dials. */
  function helmModel(t, dt) {
    const b = G.boat, w = windAt(b.x, b.z, t), D = dialState, now = performance.now() / 1000;
    const m = meet(b, w, currentAt(b.x, b.z, t)), raw = m.beta * m.side;   // where the felt wind comes from, off the bow (right is positive)
    if (D.rel === null) { D.rel = raw; D.kn = Math.abs(b.v ?? 0) * KNOT; }
    D.rel += angleDiff(raw, D.rel) * (1 - Math.exp(-dt * 2.5));
    D.kn += (Math.abs(b.v ?? 0) * KNOT - D.kn) * (1 - Math.exp(-dt * 2));
    const sailUp = (b.sail ?? 0) > 0.05, att = b.attack ?? 0;
    const luffing = held(D, 'stuck', sailUp && (Math.abs(D.rel) < NO_GO + 0.06 || att < 0.05), now);
    const stalled = held(D, 'stallW', sailUp && att > 0.75, now);
    const wx = weatherNow(t), storm = wx.storm ?? 0;
    D.squall = D.squall ? storm > 0.25 : storm > 0.4;
    const sailWord = !sailUp ? 'arriadas' : luffing ? 'panejando' : stalled ? 'estolada' : 'cheia';
    const against = luffing && Math.abs(D.rel) < NO_GO + 0.06;
    const windWord = against ? 'contra o vento' : D.squall ? 'aguaceiro' : sailWord === 'panejando' || sailWord === 'estolada' ? sailWord : '';
    const uk = Math.max(0, underKeel(b.x, b.z, makeOf(G.state))), st = G.state;
    const eng = hasEngine(), left = eng ? coalLeft(t) : 0, steam = eng && G.thr !== 1 && steamingNow(t), coal = st.hold?.charcoal ?? 0;
    const fuelWord = !eng ? 'sem motor' : st.free ? 'livre' : G.thr === 1 ? 'parado' : steam ? `fogo ${Math.ceil(left)} s` : 'sem carvão';
    return {
      heading: -b.h, holding: G.holdH != null, rudder: b.rudder ?? 0, wheel: G.wheel ?? b.rudder ?? 0, h: b.h,
      wind: { rel: D.rel, kn: fullWind(w), noGo: NO_GO }, windWord, windWarn: Boolean(windWord),
      kn: D.kn, depth: uk, shoal: uk < 1.5 || Boolean(b.touch),
      thr: G.thr, steaming: steam, fuelWord, fuelWarn: eng && G.thr !== 1 && !steam && !st.free, fuelK: st.free ? 1 : Math.min(1, left / FUEL_LASTS), fuelLeft: st.free ? FUEL_LASTS : left, coal,
      sail: b.sail ?? G.sail ?? 0, sailWord, sheet: G.manual ? G.sheetV : null, side: (b.boom ?? 0) >= 0 ? 1 : -1,
      outside: G.outside, anchored: !st.boat.under, glass: storm > 0.5 ? 'tempestade' : (wx.rain ?? 0) > 0.3 ? 'chuva' : (wx.cover ?? 0) > 0.6 ? 'nublado' : 'bom', glassWarn: storm > 0.4,
      air: { fit: airFitted(st), aloft: airAloft(st), alt: airAltOf(st) },
    };
  }
  /** The heading the ship holds by itself ("manter rumo"): set to where the bow points; a turn of the wheel lets go. */
  function toggleHold() {
    if (!G.helm) return;
    if (G.holdH != null) { G.holdH = null; toast('Rumo livre.'); } else { G.holdH = G.boat.h; G.vane = null; G.centering = false; G.holdPrev = G.boat.h; toast('Mantendo o rumo.'); }
    sound('bip', 0.3);
  }
  const helmAct = {
    turn: (d) => { controls.wheelDelta += d / (1.5 * Math.PI); },
    thrTo: (i) => { if (i !== G.thr) setThrottle(i - G.thr); },
    sailHold: (dir) => { controls.hold.sail = dir; },
    sheet: (d) => { if (!G.manual) { G.manual = true; G.sheetV = G.boat.sheet ?? 0.5; } G.sheetV = clamp(G.sheetV + d * 0.12, 0, 1); sound('tirar', 0.25); },
    anchor: () => anchorAction(), hold: () => toggleHold(),
    auto: () => { G.manual = !G.manual; if (G.manual) G.sheetV = G.boat.sheet ?? 0.5; sound('bip', 0.3); },
    leave: () => useCtx({ kind: 'unhelm', label: 'soltar o timão' }),
    view: () => emit('view', true),
    cast: () => airCast(), land: () => airLand(), airStep: (d) => airStep(d),
  };
  function frameHud(t, dt = 0.016) {
    const idle = !panels.kind && G.started;
    const jmp = idle && !G.swim ? jumpSpot() : null, canJump = Boolean(jmp?.to);
    document.body.classList.toggle('m-jump', canJump);
    document.body.classList.toggle('m-swim', G.swim);
    const pl = G.mode === 'build' && G.state ? (G.aim ? buildPlan() : null) : null, one = ROOM_COST[G.style];
    const costText = !G.state ? '' : G.state.free ? ' · construção livre' : ` · custa ${listed(pl?.cost && Object.keys(pl.cost).length ? pl.cost : one)}${pl && !pl.pay ? ` · falta: ${listed(pl.miss)}` : ''}${pl && pl.cost && (payment(inv(), pl.cost).use.plank ?? 0) > (pl.cost.plank ?? 0) ? ' · tábua serve de madeira' : ''}`;
    let shipText = '';
    if (G.mode === 'ship' && G.state?.slip) {
      const o = G.shipOp, bs = brushNow(), pc = o ? shipCost(G.state.slip.design, o.op) : null;
      shipText = `Estaleiro · pincel: ${bs.name}${!o ? ' · aponte para o navio' : G.state.free ? ' · livre' : ` · custa ${listed(pc.cost) || 'nada'}${pc.pay ? '' : ` · falta: ${listed(pc.miss)}`}`}`;
    }
    const modeText = shipText || (G.mode === 'build' ? `Construindo (${STYLES[G.style]})${G.lift ? ` · altura +${G.lift}` : ''}${costText}` : G.placing ? 'Pondo ' + (ITEMS[G.placing.kind]?.name ?? '') + ': mire e use' : '');
    G.modeText = !modeText || !idle || G.placing || (G.mode !== 'build' && G.mode !== 'ship') ? '' : modeText;
    G.buildM = null;
    if (idle && !G.placing && G.state && (G.mode === 'build' || G.mode === 'ship')) {
      const ship = G.mode === 'ship' && G.state.slip, o = G.shipOp, pc = ship && o ? shipCost(G.state.slip.design, o.op) : null;
      const cost = G.state.free ? 'livre' : ship ? (!o ? '' : `custa ${listed(pc.cost) || 'nada'}`) : `custa ${listed(pl?.cost && Object.keys(pl.cost).length ? pl.cost : one)}`;
      const short = G.state.free ? '' : ship ? (pc && !pc.pay ? `falta: ${listed(pc.miss)}` : '') : (pl && !pl.pay ? `falta: ${listed(pl.miss)}` : '');
      G.buildM = {
        title: ship ? `Estaleiro · ${brushNow().name}` : `Construir · ${STYLES[G.style]}${G.lift ? ` · altura +${G.lift}` : ''}`, cost, short,
        keys: ship ? [['Clique', 'pôr'], ['Dir.', 'tirar'], ['T', 'pincel'], ['B', 'sair']] : [['Clique', 'pôr'], ['Dir.', 'tirar'], ['T', 'material'], ['Roda', 'altura'], ['B', 'sair']],
        buttons: ship
          ? [{ id: 'put', label: 'Pôr' }, { id: 'take', label: 'Tirar' }, { id: 'brush', label: 'Pincel' }, { id: 'out', label: 'Sair' }]
          : [{ id: 'put', label: 'Pôr' }, { id: 'take', label: 'Tirar' }, { id: 'style', label: 'Material' }, { id: 'lift', label: 'Altura' }, { id: 'out', label: 'Sair' }],
      };
    }
    const onBoat = G.aboard && !G.inDin;
    G.helmM = onBoat && G.state ? helmModel(t, dt) : null;
    document.body.classList.toggle('m-aboard', onBoat);
    document.body.classList.toggle('m-row', G.inDin && G.state?.dinghy.oars === G.seat);
    if (!G.work && !G.fish) stage?.progress(null);
  }

  // ----- the look and the press: the focused thing, its word, its outline; a tap and a long press on a phone
  const upBy = (p, h) => [p[0], p[1] + h, p[2]];
  const frontOfEye = () => { const e = eyeNow(), f = forward(me.yaw, me.pitch); return [e[0] + f[0] * 1.6, e[1] + f[1] * 1.6 - 0.2, e[2] + f[2] * 1.6]; };
  /** What a context is called in the world and where its word stands: "o que é · o que o aperto faz". */
  function describe(c) {
    if (!c) return null;
    const stationAt = (s) => [s.x, (groundY(s.x, s.z) ?? 0) + 1.4, s.z];
    switch (c.kind) {
      case 'thing': return { word: c.entry.word, at: c.entry.at, radius: c.entry.radius, target: c.entry.target ?? null };
      case 'gather': return { word: `${NODE_KINDS[c.node.kind].name} · colher`, at: nodeAtPos(c.node), radius: 0.9, target: { node: c.node.id } };
      case 'info': {
        const w = c.label.replace(': ', ' · ');
        if (c.stn) return { word: c.verb2 ? `${w} · ${document.body.classList.contains('touch') ? 'segure' : 'Q'}: pegar de volta` : w, at: stationAt(c.stn), radius: 1.0, target: { station: c.stn.id } };
        return { word: w, at: c.node ? nodeAtPos(c.node) : frontOfEye(), radius: 0.9, target: c.node ? { node: c.node.id } : null };
      }
      case 'make': { const nm = c.stn.id === 'galley' ? 'cozinha' : (STATIONS[c.stn.kind] ?? 'estação'); return { word: `${nm} · fazer${c.verb2 ? ` · ${document.body.classList.contains('touch') ? 'segure' : 'Q'}: pegar de volta` : ''}`, at: c.at ?? stationAt(c.stn), radius: 1.0, target: c.stn.id === 'galley' ? null : { station: c.stn.id } }; }
      case 'station': return { word: 'estaleiro · ver', at: stationAt(c.stn), radius: 1.5, target: { station: c.stn.id } };
      case 'haul': return { word: 'estaleiro · puxar o barco', at: stationAt(c.stn), radius: 1.5, target: { station: c.stn.id } };
      case 'shipPanel': return { word: G.mode === 'ship' ? (G.modeText || 'navio · pôr') : 'navio · trabalhar nele', at: c.stn ? stationAt(c.stn) : frontOfEye(), radius: 1.5, target: c.stn ? { station: c.stn.id } : null };
      case 'board': { const w = boatObj.toWorld([c.pt[0], boatObj.deck(c.pt) ?? 0.8, c.pt[1]]); return { word: c.from === 'water' ? 'barco · subir a bordo' : 'barco · embarcar', at: upBy(w, 1.0), radius: 0.8, target: { boat: 'hull' } }; }
      case 'leave': return { word: `${onPier(c.to[0], c.to[2]) ? 'cais' : 'terra'} · desembarcar`, at: upBy(c.to, 0.6), radius: 0.7 };
      case 'fish': return { word: 'água · pescar', at: [c.at[0], (world.seaHeight?.(c.at[0], c.at[1], clock()) ?? -0.3) + 0.6, c.at[1]], radius: 0.9 };
      case 'reel': return { word: 'linha · recolher', at: G.fish ? [G.fish.at[0], 0.4, G.fish.at[1]] : frontOfEye(), radius: 0.6 };
      case 'helm': case 'unhelm': { const ha = boatObj.anchors?.helm?.at, w = ha ? boatObj.toWorld(ha) : boatObj.toWorld([helmAt()[0], 0.8, helmAt()[1]]); return { word: c.kind === 'helm' ? 'timão · pegar' : `timão · soltar · ${document.body.classList.contains('touch') ? 'segure' : 'Q'}: centrar`, at: upBy(w, 1.0), radius: 0.7, target: { boat: 'wheel' } }; }
      case 'enterDin': return { word: c.from === 'water' ? 'bote · subir no bote' : 'bote · entrar', at: [G.din.x, 0.7, G.din.z], radius: 1.1, target: { dinghy: true } };
      case 'row': return { word: `bote · remar · ${document.body.classList.contains('touch') ? 'segure' : 'Q'}: sair do bote`, at: frontOfEye(), radius: 0.5, target: { dinghy: true } };
      case 'unrow': return { word: `remos · recolher · ${document.body.classList.contains('touch') ? 'segure' : 'Q'}: sair do bote`, at: frontOfEye(), radius: 0.5 };
      case 'ladder': return { word: 'escada · subir pela escada', at: upBy(c.ladder.water, 0.8), radius: 0.9, target: { ladder: [c.ladder.water[0], c.ladder.water[c.ladder.water.length - 1]] } };
      case 'put': return { word: `${ITEMS[G.placing.kind]?.name ?? 'estação'} · pôr aqui`, at: placeSpot() ? upBy(placeSpot(), 0.9) : frontOfEye(), radius: 0.9 };
      default: return { word: c.label, at: frontOfEye(), radius: 0.6 };
    }
  }
  /** The things a tap on the screen can land on besides the ones the hands bring: each with what a press on it does. */
  function tapEntries() {
    const out = [], st = G.state;
    if (!st) return out;
    if (G.swim) { const c = swimContext(); if (c && c.kind !== 'info') { const d = describe(c); out.push({ id: 'swim', kind: 'ctx', at: d.at, radius: 2.2, reach: 8, ctx: c }); } return out; }
    if (!G.aboard) {
      for (const n of nodesNear(me.pos[0], me.pos[2], 7)) out.push({ id: `n:${n.id}`, kind: 'ctx', at: nodeAtPos(n), radius: 0.9 * (n.s ?? 1) + 0.3, reach: 7, ctx: nodeCtx(n) });
      for (const sx of st.stations) { if (dist(sx.x, sx.z, me.pos[0], me.pos[2]) < 8) out.push({ id: `s:${sx.id}`, kind: 'ctx', at: [sx.x, (groundY(sx.x, sx.z) ?? 0) + 0.8, sx.z], radius: 1.0, reach: 8, ctx: stationCtx(sx) }); }
      for (const pt of boardPts()) { const w = boatObj.toWorld([pt[0], boatObj.deck(pt) ?? 0.8, pt[1]]); if (dist(w[0], w[2], me.pos[0], me.pos[2]) < 3.5) out.push({ id: `b:${pt}`, kind: 'ctx', at: upBy(w, 0.8), radius: 1.0, reach: 6, ctx: { kind: 'board', label: 'embarcar', pt } }); }
      const dn = nearDinghy(); if (dn) out.push({ id: 'din', kind: 'ctx', at: [G.din.x, 0.7, G.din.z], radius: 1.2, reach: 6, ctx: { kind: 'enterDin', label: 'entrar no bote' } });
    } else if (!G.inDin) {
      if (helmNear()) { const c = context(); if (c?.kind === 'helm' || c?.kind === 'unhelm') out.push({ id: 'helm', kind: 'ctx', at: describe(c).at, radius: 1.0, reach: 6, ctx: c }); }
      if (G.helm) out.push({ id: 'unhelm', kind: 'ctx', at: describe({ kind: 'unhelm' }).at, radius: 1.0, reach: 6, ctx: { kind: 'unhelm', label: 'soltar o timão' } });
      const to = landing(); if (to && !G.helm) out.push({ id: 'leave', kind: 'ctx', at: upBy(to, 0.6), radius: 1.2, reach: 6, ctx: { kind: 'leave', label: 'desembarcar', to } });
      const wa = waterAhead(); if (wa) out.push({ id: 'fish', kind: 'ctx', at: [wa[0], 0.2, wa[1]], radius: 1.4, reach: 9, ctx: { kind: 'fish', label: 'pescar', at: wa } });
      const dn = nearDinghy(); if (dn) out.push({ id: 'din', kind: 'ctx', at: [G.din.x, 0.7, G.din.z], radius: 1.2, reach: 6, ctx: { kind: 'enterDin', label: 'entrar no bote' } });
    }
    return out;
  }
  // ----- the chart: a sheet in the world, held up before the eye (M, a press on the chart table, a press on the folded chart in the pack)
  function chartSpec() {
    const st = G.state, pw = peer.cur && G.peerOnline ? peerWorld() : null;
    return {
      islands: Object.keys(st.found ?? { 0: 1 }).map((id) => ({ id: Number(id), found: true })),
      ports: portIds(st).map((id) => ({ id, name: portOf(st, id)?.name ?? '', level: levelOf(st, id) })),
      routes: routesOf(st).filter((r) => r.open).map((r) => [r.a, r.b]),
      cargo: (st.cargo ?? []).map((x) => ({ to: x.to })),
      ship: { x: G.boat.x, z: G.boat.z, h: G.boat.h }, me: { x: me.pos[0], z: me.pos[2] }, ...(pw ? { peer: { x: pw[0], z: pw[2] } } : {}),
    };
  }
  /** What the chart screen draws: where the ship, I and the other person are, the routes and the cargo's marks. */
  function chartData() {
    const st = G.state, pw = peer.cur && G.peerOnline ? peerWorld() : null, b = st.slip ? st.boat : G.boat;
    return {
      ship: { x: b.x, z: b.z, h: b.h }, me: { x: me.pos[0], z: me.pos[2] }, peer: pw ? { x: pw[0], z: pw[2] } : null, aboard: G.aboard && !G.inDin, t: clock(),
      routes: routesOf(st).filter((r) => r.open).map((r) => [r.a, r.b]),
      wreck: st.wreck ? { x: st.wreck.x, z: st.wreck.z } : null, wild: fight?.wildWords() ?? '', tiers: fight?.tiers() ?? [],
      cargoAt: (st.cargo ?? []).map((x) => { const i = islands()[x.to]; return i ? (i.dock ? pierHead(i) : { x: i.x, z: i.z }) : null; }).filter(Boolean),
      marks: explore?.marks() ?? null,
    };
  }
  /** The weather where I am, in a few words for the chart. */
  function weatherWords() {
    const t = clock(), w = windAt(me.pos[0], me.pos[2], t), kn = Math.hypot(w[0], w[1]) * KNOT, from = (Math.atan2(-w[0], w[1]) * 180) / Math.PI;
    const pts = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'], wx = weatherNow(t);
    const sky = wx.storm > 0.5 ? 'tempestade' : wx.rain > 0.3 ? 'chuva' : 'tempo bom';
    return `vento ${Math.round(kn)} nós de ${pts[Math.round((((from % 360) + 360) % 360) / 45) % 8]} · ${sky}${fight ? ` · ${fight.wildWords()}` : ''}`;
  }
  /** The highlight is the thing's own ink outline (the world draws it): an object, or a description the world resolves.
   *  Called only when the target changes, by a key; no object, no outline. */
  const targetKeep = new Map(); let targetKey = null;
  function outlineTarget(t) {
    const key = !t ? null : t.isObject3D ? t : JSON.stringify(t);
    if (key === targetKey) return;
    targetKey = key;
    let arg = t ?? null;
    if (t && !t.isObject3D) { if (!targetKeep.has(key)) targetKeep.set(key, t); arg = targetKeep.get(key); }
    G.outlined = key && typeof key === 'string' ? key : (t ? 'object' : null); G.outlinedArg = arg;
    try { world.outline?.(arg); } catch { /* a target the world does not know draws nothing */ }
  }
  /** What the look rests on, as the foot of the screen says it: { name, verb, verb2 } (the words of `describe`, split). */
  function focusOf(c, d) {
    if (!d?.word) return null;
    const parts = d.word.split(' · ').map((x) => x.trim()).filter(Boolean);
    let verb2 = c?.verb2?.label ?? (c?.kind === 'thing' ? c.entry.verb2 : null) ?? null;
    const rest = [];
    for (const p of parts.slice(1)) { const m = /^(?:segure|Q): (.+)$/.exec(p); if (m) verb2 ??= m[1]; else rest.push(p); }
    if (!verb2 && (c?.verb2 || (c?.kind === 'thing' && c.entry.act2))) verb2 = 'outro';
    return { name: parts[0], verb: rest.join(' · ') || null, verb2 };
  }
  /** Once a frame: lays out what is open, finds what the look rests on, and draws its outline and its word. */
  function frameFocus(eye, now) {
    const idle = G.started && !panels.kind && stage && !G.fly;
    if (!idle) { outlineTarget(null); G.focusEntry = null; G.ctxNow = null; G.hudFocus = null; G.said = stage?.update() ?? null; overlay?.ring(G.fly && !panels.kind && controls.device === 'touch' ? controls.thumb() : null); return; }
    const entries = [...bags.frame(), ...(town ? town.frame(eye) : []), ...(explore ? explore.frame() : []), ...(fittings ? fittings.frame(eye) : []), ...(yardObj ? yardObj.frame(eye) : []), ...(evUI ? evUI.frame(G.eventActive ?? null) : [])], ex = tapEntries();
    focus.scan([...entries, ...ex]);
    bags.peerHand(peerView());
    const dir = forward(me.yaw, me.pitch);
    G.focusEntry = G.swim || G.helm || G.placing || G.fish ? null : focus.pick(eye, dir, { only: (e) => THINGS.has(e.kind) });
    const c = context(); G.ctxNow = c;
    let d = describe(c);
    const said = stage.update(), jmp = !G.swim && !G.placing ? jumpSpot() : null;
    const modal = Boolean(G.modeText) && c?.kind !== 'thing';
    G.word = d?.word ?? ''; G.said = said; G.at = d?.at ?? null; G.jumpNow = Boolean(jmp?.to);
    G.hudFocus = modal ? null : focusOf(c, d);
    stage.setHand(G.hand ?? (G.work ? TOOLS[workKind(G.work.node)] : G.fish ? 'rod' : null));
    if (G.hand && !(inv()[G.hand] > 0)) G.hand = null;
    { const pt = G.point, k = pt ? Math.floor((performance.now() - pt.at) / 1300) : -1; if (pt && k >= pt.list.length) G.point = null; outlineTarget(pt && k < pt.list.length ? pt.list[k] : modal || G.outside ? null : d?.target ?? null); }
    // the left thumb's ring: where it rests while held, a faint mark where it lands when not
    const touchy = controls.device === 'touch', sf = overlay?.ui.safe ?? { l: 0, b: 0 };
    overlay?.ring(touchy ? controls.thumb() : null, touchy && !G.helm ? { x: sf.l + 96, y: innerHeight - sf.b - 120 } : null);
    if (G.useHeld && c?.kind === 'thing' && String(c.entry.id).startsWith('fit:sheet') && G.manual && now - (G.sheetStep ?? 0) > 260) { G.sheetStep = now; c.entry.act(); }
    // holding a press on a card or a pile does more of it
    if (G.useHeld && !G.heldDone && c?.kind === 'thing' && now - G.useAt > 650 && ['card', 'packItem', 'otherItem', 'tag', 'scales'].includes(c.entry.kind)) { G.heldDone = true; c.entry.act(true); }
  }
  // ----- the builder's mallet: in the hand while building (B, or from the pack); its sample says what is put
  let mallet = null, sampleMesh = null;
  const SAMPLE = { v: '#c8704a', s: '#ececf4' }, BRUSH_COLOR = ['#8a5a3a', '#d8c8a0', '#a07a50', '#e8e0c8', '#4a4a56', '#c05a3a'];
  function malletFrame() {
    const on = G.started && (G.mode === 'build' || G.mode === 'ship') && !panels.kind;
    if (!on) { if (mallet) mallet.object.visible = false; return; }
    if (!mallet && typeof world.mallet === 'function') {
      try {
        mallet = world.mallet(); const hold = mallet.hold ?? { pos: [0.3, -0.28, -0.55], rot: [0, 0, 0] };
        mallet.object.position.set(...hold.pos); mallet.object.rotation.set(...(hold.rot ?? [0, 0, 0]));
        mallet.object.traverse((o) => { o.frustumCulled = false; o.renderOrder = 920; if (o.material) o.material.depthTest = false; });
        const sz = mallet.sample?.size ?? 0.05;
        sampleMesh = new world.T.Mesh(new world.T.BoxGeometry(sz, sz, sz), new world.T.MeshBasicMaterial({ color: '#c8704a', depthTest: false }));
        sampleMesh.position.set(...(mallet.sample?.pos ?? [0, 0.05, 0])); sampleMesh.renderOrder = 921; mallet.object.add(sampleMesh);
      } catch { mallet = null; return; }
    }
    if (!mallet) return;
    if (mallet.object.parent !== world.camera) { world.camera.add(mallet.object); if (!world.camera.parent) world.scene.add(world.camera); }
    mallet.object.visible = true; { const hp = mallet.hold?.pos ?? [0.3, -0.28, -0.55]; mallet.object.scale.setScalar(0.5); mallet.object.position.set(hp[0] * Math.min(1, world.camera.aspect / 1.2) + 0.05, hp[1] - 0.04, hp[2]); }
    sampleMesh.material.color.set(G.mode === 'ship' ? BRUSH_COLOR[G.brush % BRUSH_COLOR.length] : SAMPLE[G.style] ?? '#c8704a');
  }
  /** Where the mallet's handle and its sample are on the screen, in pixels: [{ x, y }, { x, y }] or null. */
  function malletScreen() {
    if (!mallet?.object.visible) return null;
    world.camera.updateMatrixWorld(true); mallet.object.updateMatrixWorld(true);
    const at = (v) => { const p = v.clone().project(world.camera); return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight }; };
    const T3 = world.T, hv = new T3.Vector3(); mallet.object.getWorldPosition(hv);
    const sv = sampleMesh.getWorldPosition(new T3.Vector3());
    return { handle: at(hv), sample: at(sv) };
  }
  function takeMallet() { if (G.mode !== 'walk') { setMode('walk'); return; } setMode(G.state?.slip && nearSlip() ? 'ship' : 'build'); }
  /** The ray of a tap on the screen, as [origin, direction]. */
  function rayAt(x, y) {
    const T = world.T, cam = world.camera; cam.updateMatrixWorld(true);
    const v = new T.Vector3((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(cam), e = eyeNow();
    return [e, [v.x - cam.position.x, v.y - cam.position.y, v.z - cam.position.z]];
  }
  /** A tap (or a long press) on the screen: the strap opens the pack; a thing is used along the tap's ray; the empty step back. */
  function tapAt(x, y, long) {
    if (!G.started || panels.kind || !stage || !G.state) return;
    if (G.placing) { if (long) cancelPlacing(); else putStation(); return; }
    if (G.mode === 'build' || G.mode === 'ship') {
      const m = malletScreen(), near = (q, r) => q && Math.hypot(x - q.x, y - q.y) < r;
      if (near(m?.sample, 56)) { if (long) { if (G.mode === 'build') { G.lift = (G.lift + 1) % MAX_LEVELS; sound('bip', 0.3); } } else if (G.mode === 'ship') cycleBrush(); else setStyle(G.style === 'v' ? 's' : 'v'); return; }
      if (!long && near(m?.handle, 90)) { setMode('walk'); return; }
      const [o2, d2] = rayAt(x, y), yd = focus.pick(o2, d2, { grow: 1.6, only: (e) => /^(plan|winch)/.test(e.id) });
      if (yd) { if (long) yd.act2?.(); else yd.act?.(false); return; }
      if (long) { if (G.mode === 'build') takeBlock(); else shipTake(); } else if (G.mode === 'build') putBlock(); else shipPut();
      return;
    }
    const [o, d] = rayAt(x, y);
    const e = focus.pick(o, d, { grow: 1.9 });
    if (!e) {
      if (long) { if (G.placing) cancelPlacing(); else if (jumpSpot()?.to) jump(); return; }
      if (G.placing) { putStation(); return; }
      return;
    }
    if (long) {
      if (e.act2) e.act2(); else if (e.ctx?.verb2) e.ctx.verb2.act(); else if (e.kind === 'packItem' || e.kind === 'card' || e.kind === 'otherItem') e.act?.(true); else if (jumpSpot()?.to) jump();
      return;
    }
    if (e.act) { e.act(false); return; }
    if (e.ctx) {
      if (e.ctx.kind === 'gather') { G.tapHold = performance.now() + 2600; G.aimNode = e.ctx.node; }
      useCtx(e.ctx);
    }
  }
  /** The other thing the thing in focus does (Q, the pad's X, a long press); with nothing in focus, a jump where one may. */
  function useVerb2() {
    if (G.placing) { cancelPlacing(); return; }
    const c = G.ctxNow ?? context();
    if (c?.verb2) { c.verb2.act(); return; }
    if (c?.kind === 'thing' && c.entry.act2) { c.entry.act2(); return; }
    if (jumpSpot()?.to) jump();
  }

  // ----- the screens drawn over the frame
  /** The helm's model rounded to what the panel draws, so the overlay redraws only when a needle visibly moves. */
  const r2 = (v, k = 100) => Math.round(v * k) / k;
  function helmView(m) {
    return { ...m, heading: r2(m.heading), rudder: r2(m.rudder, 50), wheel: r2(m.wheel, 50), h: 0, wind: { rel: r2(m.wind.rel, 50), kn: Math.round(m.wind.kn), noGo: m.wind.noGo }, kn: r2(m.kn, 10), depth: r2(Math.min(m.depth, 99), 10), fuelK: r2(m.fuelK, 50), fuelLeft: Math.round(m.fuelLeft), sail: r2(m.sail, 50), sheet: m.sheet == null ? null : r2(m.sheet, 50) };
  }
  /** What the HUD shows this frame: plain data, so its JSON is the overlay's signature. */
  function hudModel() {
    if (!G.started || !G.state) return null;
    const lost = G.status === 'offline' || (G.status === 'connecting' && G.net?.mode === 'online');
    const idle = !panels.kind;
    return {
      touch: controls.device === 'touch', lost, helm: idle && G.helm && G.helmM ? helmView(G.helmM) : null, menu: Boolean(book?.isOpen),
      build: idle ? G.buildM : null,
      focus: idle && !G.buildM && !G.fly ? G.hudFocus : null,
      jump: idle && G.jumpNow && !G.helm && !G.fly ? 'pular' : null,
      dot: idle && controls.device !== 'touch' && !G.helm && !G.fly,
      fly: idle && G.fly ? flyModel() : null,
      wings: idle && !G.fly && !G.helm && !G.placing ? { ready: G.pack.gas } : null,
      say: G.said ?? null,
      fight: idle && !G.passage ? (fight?.hud() ?? null) : null,
      ex: idle ? explore?.model() ?? null : null,
      event: idle ? G.eventMark : null,
      title: titleModel(performance.now()),
    };
  }
  const BUILD_ACT = {
    put: () => (G.mode === 'ship' ? shipPut() : putBlock()), take: () => (G.mode === 'ship' ? shipTake() : takeBlock()),
    brush: () => cycleBrush(), style: () => setStyle(G.style === 'v' ? 's' : 'v'),
    lift: () => { G.lift = (G.lift + 1) % MAX_LEVELS; sound('bip', 0.3); }, out: () => setMode('walk'),
  };
  const hudAct = {
    wings: () => emit('wings', true), fly: { wings: () => emit('wings', true), thr: (v) => { G.flyThr = v; } },
    use: (down) => emit('use', down), verb2: () => emit('verb2', true), pack: () => openBook('pack'), pause: () => openBook('pause'), jump: () => emit('swim', true), helm: helmAct,
  };
  const exploreAct = { picture: (cl) => { try { return world?.cluePicture?.(cl, { size: 256 }) ?? null; } catch { return null; } }, icons: () => icons, state: () => G.state, openClue: (cl) => { openBook('clue'); book.state.clue = cl.id; }, invalidate: () => overlay?.invalidate(), pos2 };
  const fightAct = { cycle: () => fight?.cycleArm(), swing: () => fight?.primary(), mend: () => fight?.mend(), flare: () => fight?.flare(), fire: () => fight?.fireGun(), leave: () => fight?.leaveGun() };
  let hudM = null, hudSig = '';
  function drawScreens(g, ui) {
    ui.phone = controls.device === 'touch' || Math.min(ui.W, ui.H) < 560;
    if (firstPage?.isOpen) return firstPage.draw(g, ui);
    if (!world) {
      // between the first page and the sea: the same sky, and a word that it is coming
      const sky = g.createLinearGradient(0, 0, 0, ui.H); sky.addColorStop(0, '#ffd9a0'); sky.addColorStop(0.58, '#8fd0e8'); sky.addColorStop(0.581, '#3a9ab0'); sky.addColorStop(1, '#1f5878');
      g.fillStyle = sky; g.fillRect(0, 0, ui.W, ui.H);
      g.font = '700 22px Georgia, serif'; g.fillStyle = '#1f2954'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(G.status === 'full' ? '' : 'Abrindo o mar…', ui.W / 2, ui.H * 0.45);
      return true;
    }
    let any = false;
    if (hudM) {
      const m = hudM.build ? { ...hudM, build: { ...hudM.build, buttons: hudM.build.buttons.map((b) => ({ ...b, act: BUILD_ACT[b.id] })) } } : hudM;
      any = drawHud(g, ui, m, hudAct) || any;
      const fm = hudM.fight;
      if (fm) { any = drawFight(g, ui, { ...fm, lost: hudM.lost }, fightAct, { touch: hudM.touch, helm: Boolean(hudM.helm) }) || any; if (fm.gun) any = drawGuns(g, ui, fm.gun, fightAct, { touch: hudM.touch }) || any; }
    }
    if (hudM?.ex && !book?.isOpen) any = drawExploreHud(g, ui, hudM.ex, explore, exploreAct) || any;
    if (hudM?.event && evUI) any = evUI.draw(g, ui, hudM.event) || any;
    if (book?.isOpen) any = book.draw(g, ui) || any;
    if (G.passage && G.state) { drawPassage(g, ui, G.passage, G.state, { t: clock() }); any = true; }
    return any;
  }
  const screensSig = () => { hudM = hudModel(); hudSig = hudM ? JSON.stringify(hudM) : ''; return `${innerWidth}x${innerHeight}|${controls.device}|${firstPage?.isOpen ? firstPage.sig() : world ? 'w' : 'loading'}|${hudSig}|${book?.isOpen ? book.sig() : ''}|${G.passage ? `${G.passage.phase}${Math.floor(performance.now() / 60)}` : ''}`; };

  // ----- the pack: a balloon from the water or open sky, then a motor hang-glider (src/flight.js is the model; this is
  // how the game feeds it the world, the hands and the camera, and what it does when the flight ends)
  const HARNESS = 1.1, FLY_CODE = { inflate: 1, rise: 2, unfold: 3, wing: 4, fall: 5, run: 6, tumble: 6 };
  const FLY_NAME = ['', 'inflate', 'balloon', 'unfold', 'glide', 'landing', 'landing'];
  G.dinV = [0, 0];
  let flyWindAt = 0, flyWind = [0, 0], flyRough = 0, stickX = 0, stickY = 0;
  const flyBalloon = () => Boolean(G.fly) && (G.fly.mode === 'inflate' || G.fly.mode === 'rise');
  const nativePack = (h) => Boolean(h && ('points' in h || (h._av && 'points' in h._av)));
  /** True when something built is over my head. */
  function roofOver(p) {
    const gx = Math.floor(p[0] / CELL), gz = Math.floor(p[2] / CELL), l0 = Math.floor((p[1] + 0.5) / LEVEL);
    if (G.cols.has(`${gx},${gz}`)) for (let l = l0; l <= l0 + MAX_LEVELS + 1; l++) if (hasBlock([gx, l, gz])) return true;
    return Boolean(bld?.nav?.inside?.(p));
  }
  /** The pack opens: the balloon inflates here, in the water or under open sky. */
  function wings() {
    if (!G.started || !G.state || !world) return;
    if (G.fly) { const m = G.fly.mode; if (m === 'inflate' || m === 'rise') G.flyRelease = true; else if (m === 'wing') G.flyFold = true; return; }
    if (G.passage) return;
    if (G.helm) { toast('Largue o timão (E) antes de abrir a mochila de voo.'); return; }
    if (rowing()) { toast('Largue os remos (E) antes de abrir a mochila de voo.'); return; }
    if (G.aboard && !G.inDin && boatObj.inside?.(G.lf)) { toast('Sob um teto não dá: suba ao convés.'); return; }
    if (roofOver(me.pos)) { toast('Há um teto aqui: saia para o céu aberto.'); return; }
    const pk = G.pack;
    if (!pk.gas) { toast(`A mochila ainda carrega: faltam ${Math.max(1, Math.ceil(Flight.P.rechargeS - (pk.rest ?? 0)))} s.`); sound('bip', 0.2); return; }
    if (G.mode !== 'walk') setMode('walk');
    endFish(); endWork(); cancelPlacing();
    if (rowing()) unrow();
    if (G.inDin) { G.inDin = false; G.aboard = false; document.body.classList.remove('m-row'); }
    else if (G.aboard) { leftBoat(); G.aboard = false; G.lf = null; }
    const pos = me.pos.slice(), t = clock();
    if (G.swim) { const fy = world.floatY?.(pos[0], pos[2], t); if (Number.isFinite(fy)) pos[1] = fy; }
    G.swim = false; G.useHeld = false;
    G.fly = Flight.start(pos, { heading: me.yaw, charge: pk.charge }); G.pack = { charge: pk.charge, gas: false, rest: 0 };
    G.flyThr = 0; stickX = stickY = 0; G.camBack = null;
    controls.flying = 'balloon'; controls.releaseTouch?.();
    flyCam.reset([pos[0], pos[1] + EYE, pos[2]], me.yaw);
    sound('inflar', 0.9); me.moved = G.restMoved = true;
  }
  /** What the pilot asks of the model this step. */
  function flyInput() {
    const f = controls.fly, inv = flyCam.invert ? -1 : 1, out = { release: G.flyRelease, fold: G.flyFold };
    G.flyRelease = G.flyFold = false;
    if (flyBalloon()) {
      const c = Math.cos(me.yaw), s = Math.sin(me.yaw);
      out.steer = [-s * f.pitch + c * f.bank, -c * f.pitch - s * f.bank]; out.heading = me.yaw;
      return out;
    }
    G.flyThr = clamp(G.flyThr + f.thr * 0.7 * STEP, 0, 1);
    out.bank = clamp(f.bank + stickX, -1, 1); out.pitch = clamp((f.pitch + stickY) * inv, -1, 1); out.throttle = G.flyThr; out.heading = me.yaw;
    return out;
  }
  /** The ground the wing meets at (x, z), for something at height y: land, a pier, a built floor, the ship's deck, the water. */
  function flyGround(x, z, y) {
    const t = clock(), gy = groundY(x, z);
    let g;
    if (gy !== null) g = { y: gy, kind: onPier(x, z) ? 'pier' : 'ground' };
    else if (world.swims?.(x, z) ?? depthAt(x, z) > 1.2) g = { y: world.floatY?.(x, z, t) ?? SEA_LEVEL - 1.3, kind: 'water' };
    else g = { y: terrainY(x, z), kind: 'ground' };
    const fl = bld?.nav?.stand?.(x, z, y, groundY, t);
    if (fl != null && fl > g.y) g = { y: fl, kind: 'floor' };
    for (const [o, kind, v] of [[boatObj, 'deck', G.boatV], [G.state.dinghy.on === 'water' ? dinObj : null, 'dinghy', G.dinV]]) {
      if (!o || !o.deck) continue;
      const pb = kind === 'deck' ? G.boat : G.din;
      if (Math.abs(x - pb.x) > 70 || Math.abs(z - pb.z) > 70) continue;
      const l = o.toLocal([x, y, z]), dy = o.deck([l[0], l[2]]);
      if (dy === null || dy === undefined) continue;
      if (kind === 'deck' && o.inside?.([l[0], dy + 0.05, l[2]])) continue;   // under a roof: not a place to land
      const w = o.toWorld([l[0], dy, l[2]]);
      if (y > w[1] - 1.0 && w[1] > g.y - 0.5) g = { y: w[1], kind, vx: v[0], vz: v[1] };
    }
    return g;
  }
  /** Inside a wall, a room, a mast or a deckhouse: what stops a wing. `feetY` lets a floor one stands on pass. */
  function flySolid(x, y, z, feetY) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    if (G.cols.has(`${gx},${gz}`) && hasBlock([gx, Math.floor(y / LEVEL), gz])) {
      const f = bld?.nav?.stand?.(x, z, feetY, groundY, clock());
      if (f == null || Math.abs(f - feetY) > 0.8) return true;
    }
    const o = boatObj;
    if (o && Math.abs(x - G.boat.x) < 40 && Math.abs(z - G.boat.z) < 40 && o.toLocal) {
      const l = o.toLocal([x, y, z]);
      for (const m of o.anchors?.masts ?? []) {
        const mx = m.at?.[0] ?? 0, mz = m.at?.[2] ?? 0, lo = m.heel?.[1] ?? m.at?.[1] ?? 0, hi = m.top?.[1] ?? lo;
        if (Math.hypot(l[0] - mx, l[2] - mz) < (m.radius ?? 0.2) + 0.45 && l[1] >= lo && l[1] <= hi) return true;
      }
      const d = o.deck([l[0], l[2]]);
      if (d !== null && d !== undefined && l[1] > d + 0.1 && l[1] < d + 3.0 && o.inside?.([l[0], d + 0.05, l[2]])) return true;   // a deckhouse
    }
    return false;
  }
  /** The air and the world for this step. */
  function flyEnv(t) {
    const now = performance.now();
    if (now - flyWindAt > 150) {
      flyWindAt = now; const w = windAt(me.pos[0], me.pos[2], t); flyWind = [w[0], w[1]];
      flyRough = clamp(((weatherNow(t).storm ?? 0) - 0.12) * 1.4, 0, 1);
    }
    return { wind: flyWind, rough: flyRough, time: t, ground: flyGround, solid: flySolid };
  }
  /** Where harm would be reported (health belongs to the fight's rules): `ev` is { k: 'impact' | 'crash', speed }. Nothing hurts yet. */
  function flightHarm(ev) { fight?.onHarm(ev); G.onHarm?.(ev); }
  function flyEvents(evs, f) {
    for (const e of evs) {
      switch (e.k) {
        case 'unfold': sound('abrir', 0.9); if (!G.flyHinted) { G.flyHinted = true; toast(controls.device === 'touch' ? 'O polegar esquerdo inclina a asa; a barra à direita é o motor.' : controls.device === 'gamepad' ? 'O direcional inclina a asa; RT e LT são o motor.' : 'O mouse inclina a asa; R e F são o motor.'); } break;
        case 'stall': sound('alerta', 0.7); break;
        case 'empty': toast('A carga acabou: agora é só planar.'); break;
        case 'cancel': toast('Balão recolhido.'); sound('tirar', 0.5); break;
        case 'fold': sound('abrir', 0.6); break;
        case 'touch': sound('pouso', 0.8); break;
        case 'tumble': sound('tombo', 0.9); break;
        case 'splash': sound('mergulho', 0.8); world.splash?.([f.pos[0], f.pos[2]], clamp((e.speed ?? 6) / 12, 0.4, 1)); break;
        case 'impact': case 'crash': flightHarm(e); break;
        default: break;
      }
    }
  }
  /** A place to stand near `p` ashore: [x, y, z] or null (the water takes it). */
  function standNear(p) {
    const ok = (x, y, z) => { try { const r = walkAshore([x, y, z], 0, 0); return r && Number.isFinite(r[1]) && Math.abs(r[1] - y) < 1.6 ? r : null; } catch { return null; } };
    let r = groundY(p[0], p[2]) !== null ? ok(p[0], p[1], p[2]) : null;
    if (r) return r;
    for (let d = 1.5; d <= 18; d += 1.5) for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, x = p[0] + Math.cos(a) * d, z = p[2] + Math.sin(a) * d, gy = groundY(x, z);
      if (gy === null || flySolid(x, gy + 0.5, z, gy)) continue;
      r = ok(x, gy, z); if (r) return r;
    }
    return null;
  }
  /** The flight is over: the person stands, floats or is aboard where the wing came down. */
  function endFlight(f) {
    const land = f.land ?? { kind: 'ground' }, p = f.pos.slice();
    G.fly = null; controls.flying = null; G.flyRelease = G.flyFold = false;
    G.pack = { charge: f.charge, gas: f.gas, rest: 0 };
    G.swim = false; G.aboard = false; G.inDin = false; G.lf = null;
    let placed = false;
    if (land.kind === 'cancel') { me.pos = p; placed = true; }
    else if (land.kind === 'water') { me.pos = [p[0], world.floatY?.(p[0], p[2], clock()) ?? p[1], p[2]]; G.swim = swimsAt(me.pos); placed = true; }
    else if (land.kind === 'deck' || land.kind === 'dinghy') {
      const dinghy = land.kind === 'dinghy', o = dinghy ? dinObj : boatObj, l = o.toLocal(p);
      G.inDin = dinghy; G.aboard = true;
      const q = !dinghy ? boatObj.standPoint?.(l[0], l[2], l[1]) : null;
      if (q) { G.lf = [q[0], q[1], q[2]]; G.local = [q[0], q[2]]; G.lastLocal = G.local; } else { G.local = nearDeck([l[0], l[2]]); G.lf = null; }
      G.prevH = platB().h; syncAboard(); placed = true;
    }
    if (!placed) {
      const r = standNear(p);
      if (r) me.pos = r; else { me.pos = [p[0], world.floatY?.(p[0], p[2], clock()) ?? SEA_LEVEL - 1.3, p[2]]; G.swim = swimsAt(me.pos); }
    }
    me.pitch = 0; me.moved = G.restMoved = true; swimTick();
    if (G.camOut) G.camBack = { ...G.camOut, t: 0 };
    sendRest();
  }
  function flightStep(l) {
    const bal = flyBalloon(), t = clock();
    if (bal) { me.yaw += l.yaw; flyCam.orbit(0, -l.pitch * 0.8); }
    else if (controls.device !== 'touch') { stickX = clamp(stickX - l.yaw / 0.0022 / 240, -1, 1); stickY = clamp(stickY + l.pitch / 0.0022 / 240, -1, 1); }
    stickX *= Math.exp(-STEP * 1.1); stickY *= Math.exp(-STEP * 1.1);
    const f = Flight.step(G.fly, flyInput(), flyEnv(t), STEP);
    G.fly = f; f.pos[0] = wrapX(f.pos[0]);
    me.pos = f.pos.slice(); me.pitch = 0;
    if (f.mode !== 'inflate' && f.mode !== 'rise') me.yaw = f.psi;
    G.pack = { charge: f.charge, gas: false, rest: 0 };
    flyEvents(f.ev, f);
    if (f.mode === 'landed') endFlight(f);
  }
  /** The pose of a flight for the avatar: harness point, heading, bank, nose, throttle and speeds. */
  function flightPose(f, yawNow) {
    const code = FLY_CODE[f.mode] ?? 0, h = Math.hypot(f.vel[0], f.vel[2]), landing = code >= 5;
    let land = 'ground';
    if (landing) { const g = flyGround(f.pos[0], f.pos[2], f.pos[1]); land = g.kind === 'water' ? 'water' : g.kind === 'deck' || g.kind === 'dinghy' ? 'deck' : 'ground'; }
    return {
      pos: [f.pos[0], f.pos[1] + HARNESS, f.pos[2]], yaw: code <= 2 ? yawNow : f.psi, pitch: 0, moving: false, camera: false, tool: null, working: false, wheel: false, rowing: false, swimming: false,
      flight: FLY_NAME[code], bank: f.bank, nose: f.gam + f.alpha, throttle: f.throttle, speed: code <= 2 ? h : f.V, vspeed: f.vel[1], land: landing ? land : undefined, hard: landing ? f.mode === 'tumble' : undefined,
    };
  }
  /** My own figure in the air (and on its way down), with the stand-in pack when the avatar draws none. */
  function flyFigure(f) {
    if (!me.fig && world.avatar) {
      const s = G.state.seats?.[G.seat] ?? {};
      try { me.fig = world.avatar(`self-${G.seat}`, { avatar: s.avatar, tone: s.tone }); me.figNew = true; } catch (e) { console.warn('avatar:', e); me.fig = null; }
    }
    if (!me.fig) return;
    if (f) {
      const pose = flightPose(f, me.yaw); me.fig.set(pose);
      if (me.figNew) { me.figNew = false; me.fig._av?.snap?.(clock()); }
    } else {
      me.fig.set({ pos: me.pos, yaw: me.yaw, pitch: 0, moving: false, camera: false, tool: null, working: false, wheel: false, rowing: false, swimming: G.swim, flight: null });
    }
  }
  function dropSelfFigure() { if (me.fig) { try { me.fig.remove(); } catch { /* gone */ } me.fig = null; } }
  /** The camera behind and above, on springs; the avatar drawn where the wing is. */
  function flyView(dt, fov) {
    const f = G.fly, bal = flyBalloon(), harness = [me.pos[0], me.pos[1] + HARNESS, me.pos[2]], lv = SEA_LEVEL;
    const blocked = (x, y, z) => {
      const h = world.heightAt?.(x, z) ?? terrainY(x, z);
      if (h > lv - 0.3 && y < h + 1.2) return true;
      const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
      return G.cols.has(`${gx},${gz}`) && (hasBlock([gx, Math.floor(y / LEVEL), gz]));
    };
    const floor = (x, z) => Math.max((world.seaHeight?.(x, z) ?? lv) + 1.4, (world.heightAt?.(x, z) ?? -9) + 1.2);
    const speed = bal ? 0 : Math.hypot(f.vel[0], f.vel[2]);
    const v = flyCam.frame(dt, { target: harness, heading: bal ? me.yaw : f.psi, bank: bal ? 0 : f.bank, speed, balloon: bal, blocked, floor, fov });
    world.setView({ pos: [wrapX(v.pos[0]), v.pos[1], v.pos[2]], yaw: v.yaw, pitch: v.pitch, roll: v.roll, fov: v.fov });
    world.setShipEye?.(null);
    G.camOut = v; G.outside = false;
    G.flyAgl = Math.max(0, f.pos[1] - flyGround(f.pos[0], f.pos[2], f.pos[1]).y);
    flyFigure(f);
  }
  /** After the landing the camera eases from where it was to the walking eye. Returns true while it does. */
  function easeBack(dt, eye, fov) {
    const b = G.camBack; if (!b) return false;
    b.t += dt / 0.9;
    const k = Math.min(1, b.t), e = k * k * (3 - 2 * k);
    world.setView({ pos: [b.pos[0] + (eye[0] - b.pos[0]) * e, b.pos[1] + (eye[1] - b.pos[1]) * e, b.pos[2] + (eye[2] - b.pos[2]) * e], yaw: b.yaw + angleDiff(me.yaw, b.yaw) * e, pitch: b.pitch + (me.pitch - b.pitch) * e, roll: b.roll * (1 - e), fov: b.fov + (fov - b.fov) * e });
    world.setShipEye?.(null);
    flyFigure(null);
    if (b.t >= 1) { G.camBack = null; dropSelfFigure(); }
    return true;
  }
  /** What the pilot reads: plain, rounded data (its JSON is the screen's signature). */
  function flyModel() {
    const f = G.fly, bal = flyBalloon(), q = (v, s) => Math.round(v / s) * s, w = flyWind, psiW = Math.atan2(-w[0], -w[1]);
    const head = bal ? me.yaw : f.psi, rel = Math.atan2(Math.sin(head - psiW), Math.cos(head - psiW));
    const mode = bal ? 'balloon' : f.mode === 'wing' || f.mode === 'unfold' ? 'wing' : 'down';
    return {
      mode, touch: controls.device === 'touch', agl: G.flyAgl > 30 ? q(G.flyAgl, 2) : Math.round(G.flyAgl), kmh: q((bal ? Math.hypot(f.vel[0], f.vel[2]) : f.V) * 3.6, 2),
      charge: q(f.charge, 0.02), thr: q(f.charge > 0.001 ? G.flyThr : 0, 0.05), warn: q(f.warn, 0.1), stall: f.stall,
      wind: { rel: q(rel, 0.1), ms: Math.round(Math.hypot(w[0], w[1])) }, keyWord: bal ? 'balão subindo' : 'pouso',
    };
  }
  /** The pack's sounds: the balloon's gas, the cloth, the motor rising with the throttle, the wind's rush with speed. */
  function flightAudio() {
    const v = voices; if (!v.balao) return;
    const f = G.fly, sp = f ? (f.mode === 'inflate' || f.mode === 'rise' ? 0 : f.V) : 0;
    const bal = f && f.mode === 'inflate' ? 0.55 : f && f.mode === 'rise' ? 0.3 : 0;
    const cloth = f && (f.mode === 'wing' || f.mode === 'unfold') ? clamp(sp / 24, 0, 1) * 0.5 + (f.stall ? 0.25 : f.warn * 0.2) : 0;
    const thr = f && f.mode === 'wing' ? f.throttle * (f.charge > 0.001 ? 1 : 0) : 0;
    v.balao.gain(bal); v.panos.gain(cloth);
    v.motorasa.gain(thr > 0.02 ? (0.2 + 0.25 * thr) * (1 - 0.55 * thr) : 0); v.motorasa2.gain(thr > 0.02 ? 0.5 * thr * thr : 0);
    v.corrida.gain(f ? clamp((f.mode === 'wing' || f.mode === 'unfold' || f.mode === 'fall' ? Math.hypot(f.vel[0], f.vel[1], f.vel[2]) : 3) / 28, 0, 1) * 0.55 : 0);
  }
  window.__game.wings = () => wings(); window.__game.flyState = () => G.fly; window.__game.flightNow = () => (G.fly ? { ...Flight.read(G.fly), pos: G.fly.pos, agl: G.flyAgl } : null);

  // ----- the loop
  let stepAcc = 0;
  /** Ashore: the island decides the ground, the shore and its trees; the buildings their walls, floors, stairs and lifts. */
  function walkAshore(before, dx, dz) {
    const nav = bld?.nav, t = clock();
    if (!nav) return world.move(before, dx, dz, t);
    // In the water, or going into it: the world's walker (wading, then swimming); the buildings' nav only on land.
    if (typeof world.swims === 'function' && !nav.inside(before) && (groundY(before[0], before[2]) === null || G.swim || groundY(before[0] + dx, before[2] + dz) === null)) {
      const w = world.move(before, dx, dz, t);
      if (!nav.inside(w)) return w;
    }
    const built = nav.step(before, [before[0] + dx, before[1], before[2] + dz], { ground: groundY, t });
    if (nav.inside(before) || nav.inside(built) || groundY(built[0], built[2]) === null || groundY(before[0], before[2]) === null) return built;
    return nav.step(before, world.move(before, dx, dz), { ground: groundY, t });
  }
  function step() {
    controls.atWheel = Boolean(G.helm);
    controls.viewOk = Boolean(G.started && G.state && (G.helm || rowing()));
    controls.pinchOk = (controls.viewOk && chase.out) || Boolean(G.fly);
    const [mx, mz] = controls.poll();
    const l = look.take();
    if (!G.started || controls.mode !== 'walk' || !world || !G.state) return;
    if (G.fly) { flightStep(l); return; }
    if (controls.viewOk && chase.out) chase.look(l.yaw, l.pitch);
    else { me.yaw += l.yaw; me.pitch = clamp(me.pitch + l.pitch, -1.3, 1.3); }
    const m = G.helm || rowing() || fight?.frozen() ? 0 : Math.hypot(mx, mz);
    const k = SPEED * STEP / Math.max(1, m), c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    const dx = m > 0.01 ? (mx * c + mz * s) * k : 0, dz = m > 0.01 ? (-mx * s + mz * c) * k : 0;
    G.moving = false;
    if (G.aboard) {
      G.swim = false;
      if (m > 0.01) {
        const ph = platB().h, ch = Math.cos(ph), sh = Math.sin(ph), ldx = dx * ch - dz * sh, ldz = dx * sh + dz * ch;
        if (G.inDin) {
          const ok = (p) => dinObj.deck(p) !== null, n = [G.local[0] + ldx, G.local[1] + ldz];
          if (ok(n)) G.local = n; else if (ok([n[0], G.local[1]])) G.local = [n[0], G.local[1]]; else if (ok([G.local[0], n[1]])) G.local = [G.local[0], n[1]];
        } else {
          // The ship's own walk: decks, rails, stairs and ladders, cabins and the hold.
          const r = boatObj.walk(G.lf, ldx, ldz);
          if (r.off) {
            // Out through a gap in the rail: ashore only onto a pier or dry ground, never into the water by a slip.
            const w = boatObj.toWorld([r[0], r[1], r[2]]), g = groundY(w[0], w[2]);
            if (g !== null && Math.abs(g - me.pos[1]) < 1.3) { leftBoat(); G.aboard = false; me.pos = [w[0], g, w[2]]; G.lf = null; }
          } else { G.lf = [r[0], r[1], r[2]]; G.local = [r[0], r[2]]; G.lastLocal = G.local; }
        }
        G.moving = true; me.moved = G.restMoved = true; stepAcc += Math.hypot(ldx, ldz);
        if (stepAcc > 0.8) { stepAcc = 0; sound('passo', 0.5); }
      }
      return;
    }
    // Ashore: nav.step runs every step, even standing still, so a lift carries the walker.
    const before = me.pos, next = walkAshore(before, dx, dz), d = Math.hypot(next[0] - before[0], next[2] - before[2]);
    me.pos = next; if (me.pos[0] > 20480 || me.pos[0] < -20480) me.pos = [wrapX(me.pos[0]), me.pos[1], me.pos[2]]; swimTick();
    if (m > 0.01) { me.moved = G.restMoved = true; G.moving = d > 1e-4; stepAcc += d; if (G.swim) { if (stepAcc > 1.5) { stepAcc = 0; sound('braco', 0.4); } } else if (stepAcc > 0.8) { stepAcc = 0; if (groundY(next[0], next[2]) === null && depthAt(next[0], next[2]) > 0) sound('agua', 0.3); else sound('passo', 0.6); } }
    // Stepping from a pier onto the deck: aboard.
    if (boatObj && !G.swim && groundY(me.pos[0], me.pos[2]) !== null) {
      const loc = boatObj.toLocal(me.pos), dy = boatObj.deck([loc[0], loc[2]]);
      if (dy !== null && Math.abs(boatObj.toWorld([loc[0], dy, loc[2]])[1] - me.pos[1]) < 1.2) board([loc[0], loc[2]]);
    }
    if (!G.swim) checkFound();
  }
  let last = performance.now(), acc = 0, lastPresence = 0;
  /**
   * The view from outside (at the helm, or at the dinghy's oars, when the person chose it): sets the camera behind and
   * above the ship and draws my own figure where I stand. False when the view is the eye's own.
   */
  function outsideView(dt, eye, fov) {
    G.outside = Boolean(controls.viewOk && chase.out && G.started && !panels.kind);
    if (!G.outside) { if (me.fig) { try { me.fig.remove(); } catch { /* gone */ } me.fig = null; } return false; }
    const o = G.inDin ? dinObj : boatObj, d = o?.dims ?? { length: 4, deck: 0.4, zBow: -2, zStern: 2 };
    const length = G.inDin ? d.length || 4 : shipNow()?.length || d.length || 10;
    const zc = Number.isFinite(d.zBow) && Number.isFinite(d.zStern) ? (d.zBow + d.zStern) / 2 : 0;
    const target = o?.toWorld ? o.toWorld([0, (d.deck ?? 1) + 1.2 + length * 0.03, zc]) : [eye[0], eye[1], eye[2]];
    const lv = SEA_LEVEL;
    const blocked = (x, y, z) => {
      const h = world.heightAt?.(x, z) ?? terrainY(x, z);
      if (h > lv - 0.3 && y < h + 1.2) return true;
      const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL), lk = Math.floor(y / LEVEL);
      return hasBlock([gx, lk, gz]) || hasBlock([gx, lk - 1, gz]);
    };
    const floor = (x, z) => { const h = world.heightAt?.(x, z) ?? -9; return Math.max((world.seaHeight?.(x, z) ?? lv) + 1.5, h + (terrainY(x, z) > lv ? 8 : 2)); };   // on land, over the trees
    const v = chase.frame(dt, { target, heading: platB().h, length, blocked, floor });
    // the ship's panel covers the foot of the screen: the camera looks a little lower so the ship stands in what is left
    const sf = overlay?.safe ?? { b: 0 }, touchDev = controls.device === 'touch', portrait = innerWidth < innerHeight;
    const covered = G.helm ? ((touchDev ? (portrait ? 420 : 196) : 156) + (sf.b ?? 0)) / Math.max(1, innerHeight) : 0;
    const off = Math.atan(covered * Math.tan((fov * Math.PI) / 360));
    world.setView({ pos: [wrapX(v.pos[0]), v.pos[1], v.pos[2]], yaw: v.yaw, pitch: clamp(v.pitch - off, -1.55, 0.6), fov });
    // the steered ship drawn whole at any distance: it reckons itself seen from just outside its rail
    if (G.helm) {
      const dx = v.pos[0] - target[0], dz = v.pos[2] - target[2], m = Math.hypot(dx, dz) || 1, r = length / 2 + 26;
      world.setShipEye?.([target[0] + (dx / m) * r, target[1], target[2] + (dz / m) * r]);
    } else world.setShipEye?.(null);
    // my own figure, at the wheel or on the thwart
    if (!me.fig && world.avatar) {
      const s = G.state.seats?.[G.seat] ?? {};
      try { me.fig = world.avatar(`self-${G.seat}`, { avatar: s.avatar, tone: s.tone }); me.figNew = true; } catch (e) { console.warn('avatar:', e); me.fig = null; }
    }
    me.fig?.set({ pos: [me.pos[0], me.pos[1], me.pos[2]], yaw: me.yaw, pitch: 0, moving: false, camera: false, tool: null, working: false, wheel: Boolean(G.helm), rowing: rowing(), swimming: false });
    if (me.figNew) { me.figNew = false; me.fig?._av?.snap?.(clock()); }
    return true;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, (now - last) / 1000); last = now;
    if (!world || !G.state) {
      controls.poll();
      if (pre && overlay) { overlay.draw((g, ui) => drawScreens(g, ui), screensSig()); pre.clear(); overlay.render(); }
      else if (world && overlay && firstPage?.isOpen) { overlay.draw((g, ui) => drawScreens(g, ui), screensSig()); world.renderer.clear(); overlay.render(); }
      return;
    }
    acc += dt;
    while (acc >= STEP) { step(); acc -= STEP; }
    const t = clock();
    boatFrame(dt, t);
    if (dt > 0) {
      for (const [k, b, v] of [['boatLast', G.boat, 'boatV'], ['dinLast', G.din, 'dinV']]) {
        if (G[k]) { G[v] = [G[v][0] * 0.7 + wrapDx(b.x - G[k][0]) / dt * 0.3, G[v][1] * 0.7 + (b.z - G[k][1]) / dt * 0.3]; }
        G[k] = [b.x, b.z];
      }
      if (!G.fly) G.pack = Flight.recharge(G.pack, true, dt);
    }
    // On the deck my feet follow the boat, and my look turns with it.
    if (G.aboard) { me.yaw += angleDiff(platB().h, G.prevH); syncAboard(); }
    G.prevH = platB().h;
    if (G.started && G.net && G.restMoved && performance.now() - G.restAt > 30000) sendRest();
    const base = innerWidth < innerHeight ? 78 : 62, eye = [me.pos[0], me.pos[1] + EYE + (G.helm ? 0.5 : 0), me.pos[2]];
    world.setClock(t);
    if (G.fly) flyView(dt, base);
    else if (G.camBack && easeBack(dt, eye, base)) { /* the camera comes back to the walking eye */ }
    else if (!outsideView(dt, eye, base)) { const v0 = { pos: eye, yaw: me.yaw, pitch: me.pitch, fov: base }; world.setView(fight ? fight.view(v0) : v0); world.setShipEye?.(null); }
    flightAudio();
    world.setEye?.(eye);
    if (G.started && !panels.kind && G.mode === 'ship' && !G.aboard) shipFrame(eye);
    if (G.started && !panels.kind && G.mode === 'build' && !G.aboard) {
      G.aim = aimNow(hasBlock);
      const plan = buildPlan();
      if (plan) ghost.show(plan.cells, plan.ok && plan.pay, { around: G.state.built, style: G.style }); else ghost.hide();
    }
    if (G.started && !panels.kind && !G.swim && !G.fly) { G.aimNode = aimNodeNow(); G.aimStation = aimStationNow(); } else { G.aimNode = G.aimStation = null; }
    workFrame(now);
    world.update(t, dt);
    bld.update?.(t, { eye, budget: 6 });
    smoothPeer(dt);
    if (fight) { G.touchAim = controls.device === 'touch'; fight.update(dt, t); }
    weatherFrame(t, now);
    discoverFrame(now); explore?.tick(now); titleFrame(now); passageFrame(now);
    // the sea's events: the schedule read at the boat, its shapes drawn, its word and mark shown
    {
      const evs = G.evsOf ? G.evsOf() : [];
      const ev0 = evs[0] ?? null;
      try { evDraw?.update(evs, [G.boat.x, G.boat.z, G.boat.h], t); } catch { /* the drawing must never stop the game */ }
      try { evUI?.notice(ev0); } catch { /* none */ }
      G.eventActive = ev0 && Math.hypot(wrapDx(ev0.x - G.boat.x), ev0.z - G.boat.z) <= worldEvents.EVENT_MEET ? ev0 : null;
      G.eventMark = evUI?.mark(ev0, pos2()) ?? null;
    }
    if (panels.kind) panels.update(dt);
    frameFocus(eye, now);
        malletFrame();
    frameHud(t, dt);
    world.draw();
    overlay?.draw((g, ui) => drawScreens(g, ui), screensSig());
    overlay?.render();
    if (G.net && G.started && G.net.seat && now - lastPresence > 90) {
      lastPresence = now;
      const toolCode = G.work ? workKind(G.work.node) : G.fish ? 4 : 0, flags = (G.moving ? 1 : 0) | (G.mode === 'build' ? 4 : 0) | (G.aboard ? 16 : 0) | ((G.work || G.fish) ? 32 : 0) | (toolCode << 6) | (G.helm ? 1024 : 0) | (G.inDin ? 2048 : 0) | (G.swim ? 4096 : 0) | (book?.isOpen && book.tab === 'pack' ? 8192 : 0) | (fight?.flags() ?? 0), handIdx = (G.hand ?? (G.work ? TOOLS[workKind(G.work.node)] : G.fish ? 'rod' : null)) ? ITEM_KEYS.indexOf(G.hand ?? (G.work ? TOOLS[workKind(G.work.node)] : 'rod')) + 1 : 0;
      if (G.fly) {
        const f = G.fly, code = FLY_CODE[f.mode] ?? 0, fl = (code << 14) | (Math.round(f.throttle * 7) << 17) | (f.stall ? 1 << 20 : 0) | (f.mode === 'tumble' ? 1 << 21 : 0);
        G.net.presence([+wrapX(f.pos[0]).toFixed(2), +f.pos[1].toFixed(2), +f.pos[2].toFixed(2), +(code <= 2 ? me.yaw : f.psi).toFixed(3), +(f.gam + f.alpha).toFixed(3), fl, 0, code <= 2 ? 2 : 3, +f.bank.toFixed(3)]);   // the relay's pose: mode 2 balloon, 3 glide, then the roll
      } else if (G.aboard) G.net.presence([+G.local[0].toFixed(2), +myDeckY().toFixed(2), +G.local[1].toFixed(2), +(me.yaw - platB().h).toFixed(3), +me.pitch.toFixed(3), flags, handIdx, fight?.mode() ?? 0]);
      else G.net.presence([+wrapX(me.pos[0]).toFixed(2), +me.pos[1].toFixed(2), +me.pos[2].toFixed(2), +me.yaw.toFixed(3), +me.pitch.toFixed(3), flags, handIdx, fight?.mode() ?? (G.swim ? 1 : 0)]);
    }
  }
  requestAnimationFrame(frame);

  const invited = q.has('local') ? null : (() => { try { return islandFromLocation(); } catch { return null; } })();
  firstPage = createFirstPage({ invited, local: q.has('local') && !q.has('choose'), onStart: start, redraw: () => overlay.invalidate() });
  /** Begins a game with no first page: `enter({ create: true })` a new sea, `enter({ island })` or no argument the sea of the link, `enter({ local: true })` this device alone; `avatar` 0|1 and `tone` 0..5 are optional. */
  Object.assign(window.__game, { travelWhy, startTravel, goToShip, chartData, pushTitle, discoverFrame, shipPort });
  window.__game.enter = (o = {}) => { if (G.started) return false; firstPage?.close(); const local = Boolean(o.local), island = local ? null : (o.island ?? (o.create ? newIsland() : invited)); start({ mode: local ? 'local' : 'online', island, avatar: o.avatar ?? 0, tone: o.tone ?? 0, fresh: Boolean(o.create) }); return true; };
  controls.mode = 'panel';
  return window.__game;
}
