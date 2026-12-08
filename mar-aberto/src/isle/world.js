// The archipelago of the videos' island: the world every other part of the game draws on. Plain three.js, built the
// way the Breu's explainer draws the island (sets/ilha.js): a hemisphere light from the sky, the sun as a directional
// light with a real shadow map, the clear toon day (ilha-aquarela: no tone curve, four flat bands, thin ink) for most of
// the day, the golden hour (ilha-dourada: neutral tone curve, faceted matte surfaces) as the sun goes down, and a short
// blue night with the moon, the stars and the lamps. The light comes from the sea's shared clock (`setClock`), the same
// for both people; the blend is shared uniforms, never a recompile.
//
// Every island of the sea (island.js `useSea(seed)`) stands on the horizon as a silhouette; the near ones are built in
// full as the eye comes and dropped as it goes (islands.js). The sea, the sky, the wind's streaks and the sun's shadow
// box follow the eye anywhere in the sea.
//
//   const world = createWorld(canvas, { quality, seed });   // 'alta' | 'celular'; ?q= forces one; default by the screen
//   world.setView({ pos, yaw, pitch, fov }); world.setClock(net.clock()); world.update(t, dt); world.draw();
//
// The API is the one of the builders' contract; see the end of this file.
import { ITEMS } from '../world/craft.js';
import * as THREE from '../../vendor/three/three.module.js';
import { TIDES, STARTERS, CELL, LEVEL, SPAWN, EYE, groundY, baseLevel, columnGround, floorY, keyOf, forward, useSea, islands, windAt, weatherAt, nearestIsland, terrainY, mooringOf, columnOf } from '../world/island.js';
import { DAY_LENGTH, phaseOf, lightAt } from './looks.js';
import { createKit } from './kit.js';
import { createSea, shortTime } from './sea.js';
import { createSky } from './sky.js';
import { createWind } from './wind.js';
import { createIslands } from './islands.js';
import { createIce } from './ice.js';
import { LADDER_ACROSS } from './places.js';
import { createWorldShip } from './ship.js';
import { createShipGhost, shipCellBox } from '../build/ship/index.js';
import { createDinghy } from './dinghy.js';
import { createAvatar } from './avatar.js';
import { createWalker, SWIM, FLOAT } from './walk.js';
import { createRipples } from './swim.js';
import { createStations } from './stations.js';
import { createTowns } from './town.js';
import { createSites } from './sites.js';
import { createItems } from './items.js';
import { createWriting } from './writing.js';
import { createMarks } from './marks.js';
import { createGear } from './gear.js';
import { createInstruments } from './instruments.js';
import { createFolk } from './folk.js';
import { createTraders } from './traders.js';
import { createWeather, tint, flashAt } from './weather.js';
import { WASH, washDepth, createShoreSpray } from './shore.js';
import { createFloorMap } from './floor.js';
import { nodesNear, nodeById, isBack, NODE_KINDS } from '../world/nodes.js';

// One tone curve for the whole day: the golden hour's neutral curve blended to none (the toon day) by the renderer's
// exposure, which both styles keep at 1.0; so the turn of the day is a uniform, not a recompile.
if (!THREE.ShaderChunk.tonemapping_pars_fragment.includes('IsleNeutral')) {
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    'vec3 CustomToneMapping( vec3 color ) { return color; }',
    /* glsl */ `vec3 IsleNeutral( vec3 color ) {
      const float StartCompression = 0.8 - 0.04; const float Desaturation = 0.15;
      float x = min( color.r, min( color.g, color.b ) );
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      color -= offset;
      float peak = max( color.r, max( color.g, color.b ) );
      if ( peak < StartCompression ) return color;
      float d = 1. - StartCompression;
      float newPeak = 1. - d * d / ( peak + d - StartCompression );
      color *= newPeak / peak;
      float g = 1. - 1. / ( Desaturation * ( peak - newPeak ) + 1. );
      return mix( color, vec3( newPeak ), g );
    }
    vec3 CustomToneMapping( vec3 color ) { return mix( color, IsleNeutral( color ), toneMappingExposure ); }`);
}

/** What each quality turns: the shadow map and the box it covers, the outline, the render scale, the lamps that light. */
export const QUALITY = {
  alta: { shadowMap: 2048, shadowBox: 42, msaa: 4, ink: 1.6, scale: 1.5, lights: 3 },
  celular: { shadowMap: 1024, shadowBox: 26, msaa: 0, ink: 1.2, scale: 1.25, lights: 2 },
};

/** 'alta' on a computer, 'celular' on a small or touch screen; ?q=alta or ?q=celular forces one. */
export function pickQuality() {
  try {
    const q = new URLSearchParams(location.search).get('q');
    if (q === 'alta' || q === 'celular') return q;
    const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    const small = Math.min(screen.width, screen.height) < 700;
    return touch || small ? 'celular' : 'alta';
  } catch { return 'alta'; }
}

/** The cells of the starter boxes (island.js STARTERS), as keys. */
export function starterCells() {
  const out = new Set();
  for (const [gx0, gz0, w, d, storeys, lift = 0] of STARTERS) {
    for (let gx = gx0; gx < gx0 + w; gx++) for (let gz = gz0; gz < gz0 + d; gz++) {
      const b = baseLevel(gx, gz);
      if (b === null) continue;
      for (let l = 0; l < storeys; l++) out.add(keyOf([gx, b + lift + l, gz]));
    }
  }
  return out;
}

export function createWorld(canvas, opts = {}) {
  const T = THREE;
  const quality = opts.quality === 'alta' || opts.quality === 'celular' ? opts.quality : pickQuality();
  const Q = { ...QUALITY[quality], ...(opts.tune ?? {}) };
  const seed = (opts.seed ?? 0) >>> 0;
  useSea(seed);

  const renderer = new T.WebGLRenderer({ canvas, antialias: Q.msaa > 0, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.preserve });
  const dpr = (typeof devicePixelRatio === 'number' ? devicePixelRatio : 1);
  renderer.setPixelRatio(Math.min(dpr, Q.scale));
  renderer.toneMapping = T.CustomToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene();
  scene.fog = new T.Fog('#c9f0ff', 220, 3300);
  const camera = new T.PerspectiveCamera(70, 1, 0.1, 5200);
  camera.rotation.order = 'YXZ';
  const kit = createKit(T);

  // ---- light --------------------------------------------------------------------------------------------------
  const hemi = new T.HemisphereLight('#ffd6e8', '#6a5a8a', 1.1);
  const sun = new T.DirectionalLight('#ffd9a8', 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = quality === 'alta' ? 0.09 : 0.12;
  Object.assign(sun.shadow.camera, { left: -Q.shadowBox, right: Q.shadowBox, top: Q.shadowBox, bottom: -Q.shadowBox, near: 1, far: 420 });
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(hemi, sun, sun.target);
  const sunDir = new T.Vector3(0, 1, 0);
  // a fixed pool of lamps (the count never changes, so no material recompiles): hung on the nearest lamps at night
  const pool = Array.from({ length: Q.lights }, () => { const l = new T.PointLight('#ffc070', 0, 16, 1.6); l.position.set(0, -50, 0); scene.add(l); return l; });

  // ---- the sea, the sky, the wind, the islands ----------------------------------------------------------------
  const walker = createWalker();
  const sea = createSea(kit, { quality });
  const sky = createSky(kit, { quality });
  const wind = createWind(kit, sea, { quality });
  scene.add(sky.group, sea.mesh, wind.mesh);
  const isles = createIslands(kit, scene, walker, { quality });
  const ice = createIce(kit, scene, { quality });
  // the walker's water: the tide, the drawn surface, and the hulls afloat (a swimmer goes round them)
  const hullOf = (o, st) => {
    if (!o || !Number.isFinite(st?.x) || st.on === 'boat') return null;
    if (o.placed) st = { ...st, ...o.placed };   // where it is drawn (a long ship on a slip lies further out)
    const bx = -Math.sin(st.h ?? 0), bz = -Math.cos(st.h ?? 0), half = o.dims.beam / 2, l = Math.max(0, o.dims.length / 2 - half);
    return [st.x - bx * l, st.z - bz * l, st.x + bx * l, st.z + bz * l, half];
  };
  walker.setWater({
    level: () => sea.level,
    surface: (x, z, t) => sea.surfaceAt(x, z, t),
    hulls: () => [hullOf(theBoat, theBoat?.state), hullOf(theDinghy, theDinghy?.state), ...traders.hulls()].filter(Boolean),
  });
  const ripples = createRipples(T, sea, { quality });
  scene.add(ripples.mesh);
  const weather = createWeather(kit, scene, sea, { quality });
  // the floor map: the bottom round the eye, which the sea reads for its colour and its surf
  const floor = createFloorMap(T, renderer, scene, { quality });
  sea.U.uFloor.value = floor.texture; sea.U.uFloorBox.value = floor.box;
  isles.onBuilt = () => floor.touch();
  weather.setGround((x, z) => groundY(x, z));
  /** The weather at the eye, smoothed over a second or two, and the lightning's flash. */
  const WX = { cover: 0.2, rain: 0, storm: 0, fog: 0, swell: 1, ressaca: 0, runup: 0.5, flash: 0 }, Wlit = { ...WX };
  // the shore: the wash's shared uniforms (the same surf as the sea's), and the spray off rocks and piers' ends
  Object.assign(WASH, { uSurf: sea.U.uSurf, uSwellDir: sea.U.uSwellDir });
  WASH.uWater.value = new T.Color('#7ae8d0'); WASH.uFoam.value = new T.Color('#ffffff'); WASH.uWet.value = new T.Color('#3a2a22'); WASH.uFog.value = new T.Color();
  const shoreSpray = createShoreSpray(T, { quality });
  scene.add(shoreSpray.points);
  const swellDir = [1, 0];
  let surfLoud = 0;

  const stations = createStations(kit, scene, walker);
  stations.set([{ id: 1, kind: 'fire', x: 0, z: 6.5, yaw: 0 }]);

  // ---- the settlements, their people, and the trading ships of the routes ---------------------------------------
  const folk = createFolk(kit, { quality });
  scene.add(folk.group);
  // the interface's art: the things, the writing on things, the highlight and the word, the gear one acts at
  const items = createItems(kit, { renderer });
  const writing = createWriting(kit, { anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4), icons: (k) => items.icon(k), flatSheets: quality === 'celular' });
  const marks = createMarks(kit, scene, writing, { phone: quality === 'celular' });
  const gear = createGear(kit, { items });
  const instruments = createInstruments(kit, { islands, phone: quality === 'celular', anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4), weather: () => WX, clock: () => clockNow() });
  const towns = createTowns(kit, scene, walker, { quality, seed, folk, writing, items });
  const sites = createSites(kit, scene, walker, { quality, seed, writing });
  const traders = createTraders(kit, sea, scene, { quality, seed });
  // when the two's boat came to lie at a town's pier (seen here; a trader's is pure): { townId → clock }
  const boatIn = new Map();

  // ---- what is gathered: the nodes gone, coming back by the sea's clock; chips flying off what is worked on -------
  let goneMap = {};
  const clockNow = () => state.clock ?? state.t;
  const goneFn = (n) => goneMap[n.id] != null && !isBack(n, goneMap[n.id], clockNow());
  isles.setGone(goneFn);
  const CHIPS = 48;
  const chipMesh = new T.InstancedMesh(new T.TetrahedronGeometry(0.05, 0), new T.MeshBasicMaterial({ color: '#ffffff' }), CHIPS);
  chipMesh.name = 'chips'; chipMesh.frustumCulled = false;
  const chips = Array.from({ length: CHIPS }, () => ({ life: 0 }));
  const chipZero = new T.Matrix4().makeScale(0, 0, 0), chipM = new T.Matrix4(), chipC = new T.Color();
  for (let i = 0; i < CHIPS; i++) { chipMesh.setMatrixAt(i, chipZero); chipMesh.setColorAt(i, chipC.set('#ffffff')); }
  scene.add(chipMesh);
  const CHIP_COL = { tree: '#e8c890', palm: '#d8b080', bush: '#5aa84a', berry: '#ff5a7a', boulder: '#b0a8c0', ore: '#ffd84a', clay: '#b4583e', sand: '#f4dca8', shell: '#ffe4dc' };
  let chipNext = 0, chipAt = 0;
  const fxNow = new Map();   // node id -> last progress
  function spawnChips(n, k) {
    const y = (groundY(n.x, n.z) ?? 0) + (n.kind === 'tree' || n.kind === 'palm' ? 0.9 : n.kind === 'boulder' || n.kind === 'ore' ? 0.5 : 0.2);
    for (let j = 0; j < k; j++) {
      const c = chips[chipNext]; chipNext = (chipNext + 1) % CHIPS;
      const a = Math.random() * Math.PI * 2, sp = 1.2 + Math.random() * 1.6;
      Object.assign(c, { life: 0.55 + Math.random() * 0.3, x: n.x + Math.cos(a) * 0.3, y, z: n.z + Math.sin(a) * 0.3, vx: Math.cos(a) * sp, vy: 2 + Math.random() * 2, vz: Math.sin(a) * sp, r: Math.random() * 6 });
      chipMesh.setColorAt(chips.indexOf(c), chipC.set(CHIP_COL[n.kind] ?? '#ffffff'));
    }
    chipMesh.instanceColor.needsUpdate = true;
  }
  function animateChips(dt) {
    let any = false;
    chips.forEach((c, i) => {
      if (c.life <= 0) return;
      c.life -= dt; c.vy -= 9.8 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.r += dt * 9;
      const k = c.life > 0 ? Math.min(1, c.life * 4) : 0;
      chipM.makeRotationFromEuler(new T.Euler(c.r, c.r * 0.7, 0)).scale(new T.Vector3(k, k, k)).setPosition(c.x, c.y, c.z);
      chipMesh.setMatrixAt(i, c.life > 0 ? chipM : chipZero); any = true;
    });
    if (any) chipMesh.instanceMatrix.needsUpdate = true;
  }

  const mountGroup = new T.Group(); mountGroup.name = 'buildings';
  scene.add(mountGroup);

  // ---- the starter boxes, to judge scale and shadows (behind a flag; the game draws the real buildings) ----------
  let startersMesh = null;
  function makeStarters() {
    const parts = [];
    const cells = starterCells();
    for (const key of cells) {
      const [gx, l, gz] = key.split(',').map(Number);
      const g = new T.BoxGeometry(CELL - 0.04, LEVEL - 0.02, CELL - 0.04);
      kit.paint(g, '#fff1e0', '#ffffff');
      parts.push([g, new T.Matrix4().makeTranslation((gx + 0.5) * CELL, floorY(l) + LEVEL / 2, (gz + 0.5) * CELL)]);
      if (!cells.has(keyOf([gx, l + 1, gz]))) {
        const r = new T.BoxGeometry(CELL, 0.25, CELL); kit.paint(r, '#ff6f61', '#6a7cff');
        parts.push([r, new T.Matrix4().makeTranslation((gx + 0.5) * CELL, floorY(l + 1) + 0.1, (gz + 0.5) * CELL)]);
      }
      if (l === baseLevel(gx, gz) && !cells.has(keyOf([gx, l - 1, gz]))) {
        const cg = columnGround(gx, gz), h = floorY(l) - (cg.min - (cg.wet ? 1.2 : 0.3));
        const f = new T.BoxGeometry(CELL, h, CELL); kit.paint(f, '#c9b8cf', '#b8c4ff');
        parts.push([f, new T.Matrix4().makeTranslation((gx + 0.5) * CELL, floorY(l) - h / 2, (gz + 0.5) * CELL)]);
      }
    }
    const m = new T.Mesh(kit.merge(parts), kit.dual({ flat: true }));
    m.name = 'starters';
    kit.shadow(m); kit.outline(m);
    return m;
  }
  function showStarters(on) {
    if (on && !startersMesh) { startersMesh = makeStarters(); mountGroup.add(startersMesh); }
    if (startersMesh) startersMesh.visible = !!on;
  }
  if (opts.starters) showStarters(true);

  // ---- the boat -------------------------------------------------------------------------------------------------
  // the boat is the ship the two built (ship.js over the BUILD builder's ship), the starter until setDesign
  let theBoat = null;
  function boat() {
    if (!theBoat) { theBoat = createWorldShip(kit, sea, { quality, seed }); scene.add(theBoat.group, theBoat.wake, theBoat.sprayMesh, theBoat.smokeMesh); }
    return theBoat;
  }
  // the yard's ghost: what the design on the slip would become, over the ship standing there
  let theGhost = null;
  function shipGhost() {
    if (!theGhost) { theGhost = createShipGhost(T, kit, { seed }); boat().group.add(theGhost.group); theGhost.hide(); state.ghostWarm = true; }
    return theGhost;
  }
  /**
   * The yard's pick: a ray (world) → the cell of `design` it meets first ({ cell: [i, l, j] }), the empty cell next to
   * it on the face it meets ({ next }), the point and the face's normal in the ship's frame; null when it meets none.
   * Over the ship as drawn (its solution), so call it with the design the ship shows.
   */
  function shipPick(origin, dir, design = null) {
    const b = boat(), d = design ?? b.design, sol = b.ship.solution();
    if (!d || !sol) return null;
    const o = b.toLocal(origin), e = b.toLocal([origin[0] + dir[0], origin[1] + dir[1], origin[2] + dir[2]]);
    const v = [e[0] - o[0], e[1] - o[1], e[2] - o[2]], vl = Math.hypot(...v) || 1;
    for (let k = 0; k < 3; k++) v[k] /= vl;
    let best = null;
    for (const key of Object.keys(d.cells)) {
      const c = key.split(',').map(Number), bx = shipCellBox(d, sol, c);
      const lo = [bx.x - bx.w / 2, bx.y0, bx.z - bx.d / 2], hi = [bx.x + bx.w / 2, bx.y1, bx.z + bx.d / 2];
      let t0 = -Infinity, t1 = Infinity, ax = -1;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(v[k]) < 1e-9) { if (o[k] < lo[k] || o[k] > hi[k]) { t0 = Infinity; break; } continue; }
        let a = (lo[k] - o[k]) / v[k], bb = (hi[k] - o[k]) / v[k];
        if (a > bb) [a, bb] = [bb, a];
        if (a > t0) { t0 = a; ax = k; }
        t1 = Math.min(t1, bb);
      }
      if (t0 > t1 || t1 < 0 || t0 === Infinity) continue;
      if (!best || t0 < best.t) best = { t: t0, c, ax, sign: -Math.sign(v[ax] || 1) };
    }
    if (!best) return null;
    // the face's normal, in the ship's frame and in the design's steps: +x is +j, +y is +l, -z is +i (the bow)
    const n = [0, 0, 0]; if (best.ax >= 0) n[best.ax] = best.sign;
    const next = [best.c[0] - n[2], best.c[1] + n[1], best.c[2] + n[0]];
    const p = [o[0] + v[0] * best.t, o[1] + v[1] * best.t, o[2] + v[2] * best.t];
    return { cell: best.c, next: d.cells[next.join(',')] ? null : next, point: p, normal: n, distance: best.t };
  }

  // ---- the dinghy: on the boat's cabin roof, or afloat, or drawn up on the sand ------------------------------------
  let theDinghy = null;
  function dinghy() {
    if (!theDinghy) {
      const d = createDinghy(kit, sea, { quality });
      scene.add(d.group);
      theDinghy = { ...d, set: (st, t) => { d.set(st, t, boat()); return theDinghy; } };
      Object.defineProperty(theDinghy, 'state', { get: () => d.state });
      theDinghy.toWorld = d.toWorld; theDinghy.toLocal = d.toLocal; theDinghy.deck = d.deck;
    }
    return theDinghy;
  }

  // ---- the time of day ------------------------------------------------------------------------------------------
  const state = { taken: null, takenAt: -1, tide: 1, level: TIDES[1], targetLevel: TIDES[1], t: 0, clock: null, phaseOverride: null, phase: -1, eye: null, lightsAt: -1 };
  let light = null;
  function applyLight(p) {
    const base = lightAt(p);
    // the hour's light under the weather: cloud greys and dims it, a squall turns it grey-green, fog closes in
    const L = tint(base.L, WX);
    light = { ...base, L, base: base.L, key: base.key * (L.key / (base.L.key || 1)), lamps: Math.max(base.lamps, WX.storm * 0.75, WX.fog * 0.6, sm01(0.7, 1, WX.cover) * 0.4) };
    Object.assign(Wlit, WX);
    sunDir.set(...light.dir);
    hemi.color.set(L.skyLight); hemi.groundColor.set(L.groundLight); hemi.intensity = L.ambient;
    sun.color.set(L.sun); sun.intensity = light.key;
    scene.fog.color.set(L.fog); scene.fog.near = L.fogNear; scene.fog.far = L.fogFar;
    sky.setLook(L, new T.Vector3(...light.sun), new T.Vector3(...light.moon), light.night);
    sea.setLook(L, sunDir, 1 - light.night * 0.6);
    wind.setLook(L, light.night);
    isles.setLook(L, light.lamps);
    stations.setLook(L, light.lamps);
    const k = light.toon;
    kit.U.uEra.value = k; kit.U.uToon.value = k; kit.U.uFlat.value = 1 - k;
    kit.U.uLamps.value = light.lamps; kit.U.uLampCol.value.set(L.lamp); kit.U.uNight.value = light.night;
    kit.ink.uniforms.uColor.value.set(L.outline);
    kit.setInk(k > 0.5);
    renderer.toneMappingExposure = 1 - k;
  }
  function sm01(a, b, v) { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); }
  applyLight(phaseOf(0));
  sea.setLevel(state.level);

  // ---- the sun's shadow box follows the eye ---------------------------------------------------------------------
  const lx = new T.Vector3(), ly = new T.Vector3(), centre = new T.Vector3(), fwd = new T.Vector3();
  function shadowFollow(cam) {
    cam.getWorldDirection(fwd); fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
    fwd.normalize();
    const ground = Math.max(0, walker.heightAt(cam.position.x, cam.position.z));
    const lift = Math.max(0, cam.position.y - ground - 4);
    centre.copy(cam.position).addScaledVector(fwd, Q.shadowBox * 0.45 + Math.min(lift, 20) * 0.6);
    centre.y = ground;
    lx.set(0, 1, 0).cross(sunDir).normalize(); ly.copy(sunDir).cross(lx).normalize();
    const texel = (2 * Q.shadowBox) / Q.shadowMap;
    const a = Math.round(centre.dot(lx) / texel) * texel, b = Math.round(centre.dot(ly) / texel) * texel, c = centre.dot(sunDir);
    centre.copy(lx).multiplyScalar(a).addScaledVector(ly, b).addScaledVector(sunDir, c);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(sunDir, 200);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();
  }

  // ---- the people -------------------------------------------------------------------------------------------------
  const people = new Map();
  function avatar(seat, o = {}) {
    people.get(seat)?.remove();
    const av = createAvatar(kit, { avatar: o.avatar | 0, tone: o.tone | 0, echo: !!o.echo });
    scene.add(av.root);
    const handle = {
      set: (p) => av.set(p),
      wave: () => av.wave(),
      strike: (kind) => av.strike(kind),
      hurt: (dir) => av.hurt(dir),
      get points() { return av.points; },
      eyeHeight: av.eyeHeight,
      remove: () => { scene.remove(av.root); av.dispose(); if (people.get(seat) === handle) people.delete(seat); },
      _av: av,
    };
    people.set(seat, handle);
    return handle;
  }

  // ---- what the highlight and the word go on: a description resolved to what the world drew --------------------
  const unitBox = (x, y, z, hx, hy, hz, yaw = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw), new T.Vector3(hx, hy, hz));
  /**
   * A target as the game names it → what marks.js outlines ({ key, parts }), an Object3D as it is, or null when the
   * world has not drawn it (an unknown id, a node gathered or hidden under a building, a town not near).
   */
  function resolveTarget(t) {
    if (!t) return null;
    if (t.isObject3D) return t;
    if (typeof t !== 'object') return null;
    if (t.node != null) {
      const r = isles.nodeRec(t.node);
      if (!r || r.taken) return null;
      const parts = r.parts.filter((p) => p.when === 'both' || (p.when === 'gone') === !!r.gone).map((p) => ({ mesh: p.mesh, i: p.i }));
      return parts.length ? { key: `node:${t.node}`, parts } : null;
    }
    if (t.station != null) { const o = stations.objectOf(t.station); return o ? { key: `station:${t.station}`, parts: [{ object: o }] } : null; }
    if (t.boat != null) {
      if (!theBoat) return null;
      const g = theBoat.ship.group;
      if (t.boat === 'hull') { const o = g.getObjectByName('ship-outside'); return o ? { key: 'boat:hull', parts: [{ object: o }] } : null; }
      if (t.boat === 'wheel') { const w = g.children.find((c) => c.name === 'wheel'); if (w) return { key: 'boat:wheel', parts: [{ object: w }] }; }
      // a fitting: the part of the ship's meshes inside its pick box, in the ship's frame (it follows the ship at sea)
      const f = (theBoat.ship.fittings ?? []).find((x) => x.id === t.boat || (t.boat === 'wheel' && x.kind === 'wheel'));
      if (!f) return null;
      const [hx, hy, hz] = f.box ?? [0.3, 0.3, 0.3];
      return { key: `boat:${f.id}`, parts: [{ object: g, box: unitBox(f.pos[0], f.pos[1], f.pos[2], hx * 1.1, hy * 1.1, hz * 1.1), frame: g }] };
    }
    if (t.dinghy) return theDinghy ? { key: 'dinghy', parts: [{ object: theDinghy.group }] } : null;
    if (Array.isArray(t.ladder)) {
      // the pier's ladder nearest that point (within 8 m), cut out of the pier's mesh by a box in the pier's frame
      let best = null, bd = 64;
      for (const b of isles.built.values()) {
        const L = ladderAt(b.isl); if (!L) continue;
        const d = (L.deck[0] - t.ladder[0]) ** 2 + (L.deck[2] - t.ladder[1]) ** 2;
        if (d < bd) { bd = d; best = b; }
      }
      if (!best) return null;
      const p = best.isl.dock, len = p.d1 - p.d0, top = p.y, foot = -2.6;
      return { key: `ladder:${best.isl.id}`, parts: [{ object: best.pier.mesh, box: unitBox(len - 0.16, (foot + top + 0.85) / 2, LADDER_ACROSS, 0.3, (top + 0.85 - foot) / 2, 0.3), frame: best.pier.mesh }] };
    }
    if (t.peer) {
      let o = null;
      for (const h of people.values()) { const r = h._av?.root; if (r && r.visible && r.name !== 'echo') o = r; }
      return o ? { key: 'peer', parts: [{ object: o }] } : null;
    }
    if (t.town != null) return towns.target(t.town, t.what, t.i);
    if (t.site != null) { const o = sites.target(t.site, t.part, t.what); return o ? { key: `site:${t.site}${t.part ? `:${t.part}` : t.what ? `:${t.what}` : ''}`, parts: [{ object: o }] } : null; }
    if (t.trader != null) { const o = traders.objectOf(t.trader); return o ? { key: `trader:${t.trader}`, parts: [{ object: o }] } : null; }
    return null;
  }

  // ---- the frame -------------------------------------------------------------------------------------------------
  let W = 1, H = 1;
  function resize(w, h) {
    W = Math.max(1, w | 0); H = Math.max(1, h | 0);
    renderer.setSize(W, H, false);
    camera.aspect = W / H; camera.updateProjectionMatrix();
    kit.setInkWidth(Q.ink * renderer.getPixelRatio(), H * renderer.getPixelRatio(), camera.fov);
    sky.setPixelRatio(renderer.getPixelRatio());
  }
  function setView({ pos, yaw, pitch, fov, roll } = {}) {
    if (pos) camera.position.set(pos[0], pos[1], pos[2]);
    if (Number.isFinite(yaw)) camera.rotation.y = yaw;
    if (Number.isFinite(pitch)) camera.rotation.x = pitch;
    camera.rotation.z = Number.isFinite(roll) ? roll : 0;
    if (Number.isFinite(fov) && fov !== camera.fov) { camera.fov = fov; camera.updateProjectionMatrix(); kit.setInkWidth(Q.ink * renderer.getPixelRatio(), H * renderer.getPixelRatio(), fov); }
    camera.updateMatrixWorld();
  }
  const eyeV = new T.Vector3();
  const eye = () => (state.eye ? eyeV.set(...state.eye) : eyeV.copy(camera.position));

  const lampsTmp = [];
  function fadeLamps(e) {
    const L = light.L, k = (d) => 1 - sm01(L.fogNear + (L.fogFar - L.fogNear) * 0.15, L.fogFar * 0.85, d);
    for (const f of isles.fars.values()) if (f.glow.visible) { const g = f.glow.position, o = f.group.position; f.glow.material.opacity = 0.9 * light.lamps * k(Math.hypot(o.x + g.x - e.x, g.y - e.y, o.z + g.z - e.z)); }
    for (const b of isles.built.values()) b.pier.fade?.(k(b.pier.lampWorld.distanceTo(e)));
  }
  function hangLamps(e) {
    fadeLamps(e);
    lampsTmp.length = 0;
    for (const l of isles.lights()) lampsTmp.push(l);
    for (const l of stations.lights()) lampsTmp.push(l);
    for (const l of towns.lights()) lampsTmp.push(l);
    for (const l of sites.lights()) lampsTmp.push(l);
    for (const l of traders.lights()) lampsTmp.push(l);
    if (theBoat) { lampsTmp.push({ pos: theBoat.lanternWorld(), power: 8, range: 12, color: '#ffc070' }); for (const l of theBoat.insideLamps([e.x, e.y, e.z])) lampsTmp.push(l); }
    lampsTmp.sort((a, b) => a.pos.distanceToSquared(e) - b.pos.distanceToSquared(e));
    pool.forEach((pl, i) => {
      const l = lampsTmp[i];
      // a lamp marked `always` (below a ship's deck) burns by day too
      const on = l ? (l.always ? Math.max(light.lamps, 1) : light.lamps) : 0;
      if (!l || on < 0.01) { pl.intensity = 0; return; }
      pl.position.copy(l.pos); pl.distance = l.range; pl.color.set(l.color ?? '#ffc070');
      pl.intensity = l.power * on;
    });
  }

  function update(t, dt = 1 / 60) {
    state.t = t;
    dt = Math.max(0, Math.min(0.1, dt));
    const clock = state.clock ?? t;
    const p = state.phaseOverride ?? phaseOf(clock);
    // the weather at the eye, eased (a squall comes over in a few seconds, not in a frame)
    {
      const e0 = eye(), w = state.weatherForce ?? weatherAt(e0.x, e0.z, clock), k = state.weatherSnap ? 1 : 1 - Math.exp(-dt / 1.6);
      state.weatherSnap = false;
      for (const key of ['cover', 'rain', 'storm', 'fog', 'swell', 'ressaca', 'runup']) WX[key] += ((w[key] ?? WX[key]) - WX[key]) * k;
      WX.flash = flashAt(clock, WX.storm);
      sea.setSwell(WX.swell);
    }
    const moved = Math.abs(WX.cover - Wlit.cover) + Math.abs(WX.storm - Wlit.storm) + Math.abs(WX.fog - Wlit.fog) + Math.abs(WX.rain - Wlit.rain) + Math.abs(WX.flash - Wlit.flash);
    if (Math.abs(p - state.phase) > 1e-4 || moved > 0.004) { state.phase = p; applyLight(p); }
    if (state.level !== state.targetLevel) {
      const d = state.targetLevel - state.level, s = dt * 0.35;
      state.level = Math.abs(d) <= s ? state.targetLevel : state.level + Math.sign(d) * s;
      sea.setLevel(state.level);
    }
    const e = eye();
    const w = windAt(e.x, e.z, clock), ws = Math.hypot(w[0], w[1]) || 1;
    kit.U.uWind.value.set(w[0] / ws, w[1] / ws, 0.0021 * ws);
    // What moves on screen runs on the short time (see sea.js); the wind itself and the day are asked of the clock.
    const ts = shortTime(t);
    sea.time(t); sea.follow(e); floor.follow(e); ice.update(e, sea.level);
    kit.U.uTime.value = ts;
    sky.update(ts, camera.position);
    wind.update(clock, e, ts, dt);
    weather.update(camera.position, clock, ts, dt, WX, w, light.L);
    // the surf: the swell runs with the wind (eased over half a minute, as a swell turns slowly)
    {
      const kd = 1 - Math.exp(-dt / 30), wl = Math.hypot(w[0], w[1]) || 1;
      swellDir[0] += (w[0] / wl - swellDir[0]) * (state.weatherSnap === false && state.surfInit ? kd : 1); swellDir[1] += (w[1] / wl - swellDir[1]) * (state.surfInit ? kd : 1);
      state.surfInit = true;
      const l = Math.hypot(swellDir[0], swellDir[1]) || 1; swellDir[0] /= l; swellDir[1] /= l;
      sea.setSurf(WX.ressaca, WX.runup, WX.swell, swellDir);
      WASH.uST.value = ts; WASH.uWater.value.set(light.L.sea).lerp(WASH.uFoam.value, 0.3); WASH.uFoam.value.set(light.L.foam);
      WASH.uFog.value.set(light.L.fog); WASH.uNear.value = light.L.fogNear; WASH.uFar.value = light.L.fogFar;
      // what may throw spray near the eye: the rocks of a rocky shore, and each pier's end; and how loud the shore is
      const src = [];
      let loud = 0;
      for (const b of isles.built.values()) {
        const isl = b.isl, de = Math.hypot(e.x - isl.x, e.z - isl.z) - isl.reach;
        if (de > 150) continue;
        for (const [px, pz, a] of b.wash.pts) {
          const d = Math.hypot(px - e.x, pz - e.z);
          if (d < 90) loud = Math.max(loud, (1 - d / 90) * (0.25 + 0.75 * Math.min(1, WX.ressaca + (WX.swell - 1) * 0.3)) * (0.3 + 0.7 * Math.max(0.12, Math.min(1, 0.3 + 0.7 * -(Math.cos(a) * swellDir[0] + Math.sin(a) * swellDir[1])))));
          if (b.wash.rock && d < 90) src.push({ key: `${isl.id}:${a.toFixed(3)}`, x: px, z: pz, a, out: [Math.cos(a), Math.sin(a)], off: 0.5, rock: 1 });
        }
        const p = isl.dock, ex = p.x + p.c * p.d1, ez = p.z + p.s * p.d1;
        if (Math.hypot(ex - e.x, ez - e.z) < 140) src.push({ key: `pier${isl.id}`, x: ex, z: ez, a: p.a, out: [p.c, p.s], off: p.d1 - Math.hypot(ex - isl.x, ez - isl.z) + 18, rock: 2, y: p.y - 0.4 });
      }
      surfLoud += (loud - surfLoud) * (1 - Math.exp(-dt / 0.8));
      shoreSpray.update(src, ts, dt, w, sea.level, light.L ? WASH.uFoam.value : null);
    }
    state.buildMs = isles.update(e);
    isles.animate(t, dt);
    stations.update(t);
    animateChips(dt);
    if (t - (state.goneAt ?? -9) > 0.5 || t < state.goneAt) { state.goneAt = t; isles.setGone(goneFn); }
    if (theBoat) {
      theBoat.frame(t, light.lamps, light.L, WX, state.shipEye ?? [camera.position.x, camera.position.y, camera.position.z]);
      sea.setShip(theBoat.onSlip ? null : theBoat.group.matrixWorld, theBoat.waterplane());
    }
    for (const p2 of people.values()) p2._av.update(t, [camera.position.x, camera.position.y, camera.position.z]);
    // the trading ships by the clock, then the towns and their people (who go down to a ship lying at the pier)
    {
      const eyeA = [e.x, e.y, e.z];
      traders.update(t, clock, eyeA, light.lamps, light.L, WX);
      const b = theBoat?.state;
      for (const id of towns.ids) {
        const m = mooringOf(islands()[id]);
        const lying = b && Number.isFinite(b.x) && Math.hypot(b.x - m.x, b.z - m.z) < 30 && Math.abs(b.u ?? 0) < 0.6;
        if (lying && !boatIn.has(id)) boatIn.set(id, clock);
        else if (!lying) boatIn.delete(id);
      }
      const cam = [camera.position.x, camera.position.y, camera.position.z];
      towns.update(t, clock, state.eye ?? cam, {
        lamps: light.lamps, look: light.L, night: light.night, wind: w,
        ships: (id, tt) => traders.atPier(id, tt) || (boatIn.has(id) && tt >= boatIn.get(id) - 1),
        crew: traders.crew(t),
      });
    }
    // the places (and their dungeons): built nearby over frames, kept up with what the two did there
    sites.update([e.x, e.y, e.z], clock, dt, { lamps: light.lamps, wind: w });
    // feet in the shallows splash: the people drawn, and the eye's own feet when it walks
    {
      const feet = [...[...people.values()].map((p2) => p2._av.root.position)];
      if (state.eye) feet.push(new T.Vector3(state.eye[0], state.eye[1], state.eye[2]));
      state.splashAt = (state.splashAt ?? 0) + dt;
      if (state.splashAt > 0.18) {
        state.splashAt = 0;
        state.feetWas ??= new Map();
        feet.forEach((f, i) => {
          const was = state.feetWas.get(i), lv = sea.level;
          state.feetWas.set(i, [f.x, f.z]);
          if (!was || Math.hypot(f.x - was[0], f.z - was[1]) < 0.05) return;
          const dpt = lv - terrainY(f.x, f.z);
          if (dpt > 0.02 && dpt < SWIM && Math.abs(f.y - terrainY(f.x, f.z)) < 0.3) shoreSpray.splash(f.x, lv, f.z, 0.2 + dpt * 0.6);
        });
      }
    }
    // swimmers: rings round them, a trail when they swim, a splash where they go in
    {
      const ts = state.t;
      const swimmerAt = (key, x, z, yaw, moving, on) => {
        if (!on) { ripples.out(key); return; }
        if (ripples.swimmer(key, x, z, yaw, moving, ts)) splash([x, z], 0.8);
      };
      for (const [seat, p2] of people) { const ps = p2._av.pose; swimmerAt(`p${seat}`, ps.x, ps.z, ps.yaw, ps.moving, ps.swimming && ps.visible); }
      // my own going in splashes (lightly: it is at the eye); my own rings are for the other to see, not me
      const me = state.selfSwim, live = !!me && ts - me.t < 0.4 && ts >= me.t;
      if (live && !state.selfIn) splash([me.x, me.z], 0.35);
      state.selfIn = live;
      ripples.update(ts, dt);
    }
    if (t - state.lightsAt > 0.25 || t < state.lightsAt) { state.lightsAt = t; hangLamps(e); }
    if (t - state.takenAt > 0.5 || t < state.takenAt) { state.takenAt = t; readTaken(); }
  }
  // A low eye (a swimmer's) is kept a little over the drawn surface round it, so the camera's near plane never cuts
  // the water and one never sees the sea from under it when a crest passes; the game's eye is left as it set it.
  const GUARD = 0.2, guardPts = [[0, 0], [0.45, 0], [-0.45, 0], [0, 0.45], [0, -0.45]];
  /** Is the eye inside the ship's hull? The hull keeps the sea out: below its waterline there is no surface to stay over. */
  function eyeInHull(p) {
    const wp = theBoat && !theBoat.onSlip ? theBoat.waterplane?.() : null;
    if (!wp) return false;
    const l = theBoat.toLocal([p.x, p.y, p.z]);
    if (l[2] <= wp.z0 || l[2] >= wp.z1) return false;
    const i = Math.min(wp.n - 1, Math.max(0, Math.floor(((l[2] - wp.z0) / (wp.z1 - wp.z0)) * wp.n)));
    return Math.abs(l[0]) < wp.hb[i * 3 + 1] + 0.1;
  }
  function eyeGuard() {
    const p = camera.position, lv = sea.level;
    if (p.y > lv + 3.5 || p.y < lv - 4 || terrainY(p.x, p.z) > lv + 0.3) return null;
    if (eyeInHull(p)) return null;
    let top = -Infinity;
    for (const [ox, oz] of guardPts) top = Math.max(top, sea.surfaceAt(p.x + ox, p.z + oz, state.t));
    return p.y < top + GUARD ? top + GUARD - p.y : null;
  }
  function draw() {
    shadowFollow(camera);
    marks.update(camera, H * renderer.getPixelRatio(), state.t ?? 0, renderer.getPixelRatio());
    const lift = eyeGuard();
    if (lift) { camera.position.y += lift; camera.updateMatrixWorld(); }
    renderer.render(scene, camera);
    if (lift) { camera.position.y -= lift; camera.updateMatrixWorld(); }
    // the yard's ghost compiles its shaders once the scene has drawn with it in it, so its first show has no hitch
    if (state.ghostWarm) { state.ghostWarm = false; theGhost?.warm?.(renderer, camera)?.catch?.(() => {}); }
  }
  /** Where someone goes into the water: drops and rings at (x, z), `k` 0..1 how hard. */
  function splash([x, z], k = 1) {
    const y = sea.surfaceAt(x, z, state.t);
    for (let i = 0; i < 3; i++) shoreSpray.splash(x + (i - 1) * 0.25, y, z, 0.4 + 0.8 * k);
    ripples.burst(x, z, k);
  }
  /** The ladder at the end of island `pier`'s pier (its `dock`, or the island, or its id): { water, deck } [x, y, z]. */
  function ladderAt(pier) {
    const isl = typeof pier === 'number' ? islands()[pier] : pier?.dock ? pier : islands()[pier?.island];
    const p = isl?.dock;
    if (!p) return null;
    const at = (along, across) => [p.x + along * p.c - across * p.s, p.z + along * p.s + across * p.c];
    const [wx, wz] = at(p.d1 + 0.7, LADDER_ACROSS), [dx, dz] = at(p.d1 - 0.7, LADDER_ACROSS);
    return { water: [wx, walker.floatY(wx, wz, state.t), wz], deck: [dx, p.y, dz] };
  }

  // ---- what a building takes: the ground pressed under it, the plants hidden ------------------------------------
  function readTaken(force = false) {
    for (const b of isles.built.values()) {
      const cols = new Set();
      // a great land: only the columns of its nodes are asked (its reach is far too wide to scan)
      if (b.land) { if (state.taken) for (const n of b.L.nodes) { const [gx, gz] = columnOf(n.x, n.z); if (state.taken(gx, gz)) cols.add(`${gx},${gz}`); } }
      else if (state.taken) {
        const r = b.isl.reach + 2;
        const gx0 = Math.floor((b.isl.x - r) / CELL), gx1 = Math.floor((b.isl.x + r) / CELL);
        const gz0 = Math.floor((b.isl.z - r) / CELL), gz1 = Math.floor((b.isl.z + r) / CELL);
        for (let gx = gx0; gx <= gx1; gx++) for (let gz = gz0; gz <= gz1; gz++) if (state.taken(gx, gz)) cols.add(`${gx},${gz}`);
      }
      // a town's lots, square and streets are kept clear of plants too
      if (towns.ids.includes(b.isl.id)) for (const k of towns.clearCols()) {
        const [gx, gz] = k.split(',').map(Number);
        if (Math.abs((gx + 0.5) * CELL - b.isl.x) < b.isl.reach + 4 && Math.abs((gz + 0.5) * CELL - b.isl.z) < b.isl.reach + 4) cols.add(k);
      }
      // a place clears its ground (a dungeon's chain stays open and walkable)
      for (const k of sites.clearCols()) {
        const [gx, gz] = k.split(',').map(Number);
        if (Math.abs((gx + 0.5) * CELL - b.isl.x) < b.isl.reach + 4 && Math.abs((gz + 0.5) * CELL - b.isl.z) < b.isl.reach + 4) cols.add(k);
      }
      const sig = [...cols].join('|');
      if (sig === b.takenSig && !force) continue;
      b.takenSig = sig;
      b.ground.press(cols);
      b.flora.hideWhere(cols);
    }
  }

  function setTide(i, { instant = false } = {}) {
    const n = Math.max(0, Math.min(TIDES.length - 1, i | 0));
    state.tide = n; state.targetLevel = TIDES[n];
    if (instant) { state.level = state.targetLevel; sea.setLevel(state.level); }
  }

  // ---- what the others read -------------------------------------------------------------------------------------
  function stats() {
    const i = renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0, near: [...isles.built.keys()], building: isles.pending, buildMs: +(state.buildMs ?? 0).toFixed(2) };
  }

  // the island under the spawn is there from the first frame
  isles.ensure(SPAWN.a.pos[0], SPAWN.a.pos[2], 0);

  return {
    T, renderer, scene, camera, kit, quality, seed, dayLength: DAY_LENGTH,
    get islands() { return islands(); },
    resize, update, draw, setView, setTide, stats,
    /** The point the world builds round, draws the sea round and follows (null: the camera). */
    /** Where the ship reckons it is seen from (its inside near, its far shape far); null: from the camera. */
    setShipEye(p) { state.shipEye = Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? [...p] : null; },
    setEye(p) { state.eye = Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? [...p] : null; },
    /** The sea's shared clock (seconds): the time of day follows it. Until it is set, the clock is update's t. */
    setClock(t) { state.clock = Number.isFinite(t) ? t : null; },
    /** Holds the day at a phase (0..1, 0 = sunrise; see looks.js PHASES), for a tool or a photograph; null lets it run. */
    setDayPhase(p) { state.phaseOverride = Number.isFinite(p) ? ((p % 1) + 1) % 1 : null; state.phase = -1; },
    get phase() { return state.phase; },
    get light() { return light; },
    get night() { return light.night; },
    get tide() { return state.tide; },
    get look() { return light.L; },
    /**
     * Where the feet end trying to go by (dx, dz) from `feet`: [x, y, z]. Into the water too: on the bottom up to SWIM
     * (slower the deeper), then afloat at floatY (eased from the feet's last height) at the swimming pace. `t` is the
     * sea's clock (the one given to update); left out, the last update's.
     */
    move: (feet, dx, dz, t = state.t) => {
      const out = walker.move(feet, dx, dz, t);
      if (walker.swims(out[0], out[2], out[1])) {
        const m = Math.hypot(out[0] - feet[0], out[2] - feet[2]) > 1e-4;
        state.selfSwim = { x: out[0], z: out[2], t: state.t, moving: m, yaw: m ? Math.atan2(-(out[0] - feet[0]), -(out[2] - feet[2])) : state.selfSwim?.yaw ?? 0 };
      }
      return out;
    },
    /** True where a person floats: water deeper than SWIM (with the tide); given the feet's `y`, false on a pier's deck. */
    swims: (x, z, y) => walker.swims(x, z, y),
    /** The feet's height of a person floating at (x, z) at clock `t` (the surface there less FLOAT, never under the bottom). */
    floatY: (x, z, t = state.t) => walker.floatY(x, z, t),
    /** Where someone goes into the water: drops and rings at [x, z], `strength` 0..1 (the world splashes swimmers by itself). */
    splash: (at, strength = 1) => splash(at, strength),
    ladderAt,
    SWIM, FLOAT,
    heightAt: (x, z) => walker.heightAt(x, z),
    /** Walking only: a column `fn(gx, gz)` says is solid stops the feet from the ground up. */
    setSolid(fn) { walker.setSolid(fn); },
    /** Which columns hold anything at all: the ground is pressed under them and a tree, a rock or a tuft there hides. */
    setTaken(fn) { state.taken = typeof fn === 'function' ? fn : null; state.takenAt = -1; },
    /** Re-reads setTaken's function now (call after a build, instead of waiting half a second). */
    refreshTaken() { readTaken(); state.takenAt = state.t; },
    /** The gathered nodes (rules.js `state.gone`: { nodeId: clock when gathered }); each comes back by the clock. */
    setGone(map) { goneMap = map && typeof map === 'object' ? map : {}; isles.setGone(goneFn); state.goneAt = state.t; },
    /** True when node `id` shows as gathered now. */
    isGone(id) { const n = nodeById(id); return !!n && goneFn(n); },
    /**
     * The id of the node a look from `origin` along `dir` meets within `reach` metres (gathered ones too), or null.
     * Each kind is a simple shape: a trunk, a ball for a bush or a stone, a flat patch for clay, sand and shells.
     */
    nodeAt(origin, dir, reach = 3) {
      const [ox, oy, oz] = origin, l = Math.hypot(dir[0], dir[1], dir[2]) || 1, d = [dir[0] / l, dir[1] / l, dir[2] / l];
      const cand = nodesNear(ox, oz, reach + 2).map((n) => ({ n, y: groundY(n.x, n.z) ?? 0, rec: isles.nodeRec(n.id) })).filter((c) => !c.rec?.taken);
      if (!cand.length) return null;
      for (let s = 0; s <= reach; s += 0.06) {
        const x = ox + d[0] * s, y = oy + d[1] * s, z = oz + d[2] * s;
        for (const { n, y: g } of cand) {
          const h = Math.hypot(x - n.x, z - n.z), up = y - g, k = n.s;
          let hit = false;
          switch (n.kind) {
            case 'tree': case 'palm': hit = h < 0.55 * k + 0.15 && up > -0.2 && up < 3.4 * k; break;
            case 'bush': case 'berry': hit = Math.hypot(h, up - 0.4 * k) < 0.7 * k; break;
            case 'boulder': case 'ore': hit = Math.hypot(h, up - 0.3 * k) < 1.1 * k; break;
            case 'clay': hit = h < 1.1 * k && up < 0.4; break;
            case 'sand': hit = h < 1.4 * k && up < 0.5; break;
            case 'shell': hit = h < 0.7 * k && up < 0.35; break;
          }
          if (hit) return n.id;
        }
      }
      return null;
    },
    /** Someone works on node `id`: it shakes and chips fly while `progress` (0..1) grows; null or 1 stops it. */
    gatherFx(id, progress) {
      const n = nodeById(id); if (!n) return;
      isles.fx(id, progress);
      if (progress == null || progress >= 1) { if (progress >= 1) spawnChips(n, 8); fxNow.delete(id); return; }
      if (state.t - chipAt > 0.14 || state.t < chipAt) { chipAt = state.t; spawnChips(n, 2); }
      fxNow.set(id, progress);
    },
    /** The stations of the state ([{ id, kind, x, z, yaw }], station 1 the home fire). */
    stations: (list) => stations.set(list),
    /**
     * The sea's state, on every change (calling every frame costs nothing): the places look as they are — seen or not
     * (a place's sign shows its name once seen), done (an opened chest, a cold fire), each puzzle room's parts read at
     * the world's clock, and a dug treasure as a hole with its open chest. Before the first call every place is
     * untouched.
     */
    sites: (state) => sites.set(state),
    /** The things one acts on near (x, z) this frame: the place, its puzzle parts, its chest — world points. */
    siteThings: (x, z, radius) => sites.things(x, z, radius),
    /** Where one stands on a place: { site, top, inside } — on a tower's top, or inside one of its rooms. */
    siteAt: (x, z, y) => sites.at(x, z, y),
    /** The ground of place `id`, its top (a tower) and its room, for a quest's arrow or a camera. */
    sitePos: (id) => sites.pos(id),
    /** The height one stands at on a place's own floors (a room, a stair) at (x, z), or null. */
    siteFloor: (x, z, y) => sites.floor(x, z, y),
    /** The ids of the places drawn now within `from` metres of the eye (for `site { act: 'sight' }`). */
    sitesSeen: (eye, opts) => sites.seen(eye, opts),
    /** A dig made at [x, z] (and, when the op found one, the treasure's id): the hole and its heap, brief. */
    siteDig: (at, opts) => sites.dig(at, opts, clockNow()),
    /**
     * The settlements: [{ ...townOf(state, id), name, people, sells, buys }] (trade.js; `people` LEVELS[level].people,
     * `sells`/`buys` portView's lists or plain item names). Call when any of them changes; the rest is by the clock.
     */
    towns(list) { towns.set(list ?? []); readTaken(true); },
    /** The things one walks up to in town `id`: { board, market, quay, square } as [x, y, z] (null when not given). */
    townPoints: (id) => towns.points(id),
    /** The people of the towns drawn this frame: [{ key, x, y, z, yaw, act, role, … }] (for a tool or a prompt). */
    get townPeople() { return towns.people; },
    /** The town's plan (townplan.js: spots, roles, streets), for a tool. */
    townPlan: (id) => towns.plan(id),
    /**
     * The freight board of town `id`: { slots: [{ i, pos, yaw, normal, tilt, w, h }] (seven), set(i, paper | null),
     * clear() }. A paper: { thing, count, to, pay } (thing an ITEMS key) or { title, lines }. Null when not given.
     */
    townBoard: (id) => towns.board(id),
    /**
     * The market of town `id`: { kind: 'stall' | 'table', sells, buys (five places each: { i, pos, yaw, tag }), scales:
     * { pos, yaw, foot }, set('sells' | 'buys', i, { item, price, label? } | null) }. Null when not given.
     */
    townMarket: (id) => towns.market(id),
    /**
     * How town `id` is drawn now: 'near' (in full) or 'far' (its lights, smoke and plain blocks where the houses stand),
     * null when not given. On a phone, give the houses' solver only the towns drawn 'near'.
     */
    townDrawn: (id) => towns.drawn(id),
    /**
     * Writing in the world's look: kind 'card' | 'paper' | 'tag' | 'slate' | 'sign' | 'page', spec { title?, lines?,
     * icon?, parts?: [{ item, n, missing? }], faded?, stamp? } → { object (faces +z, middle at the origin), size: { w, h }
     * in metres, update(spec), dispose() }. `opts`: { w, h, pin, seed }. The caller adds the object where it goes.
     */
    written: (kind, spec, opts = {}) => writing.written(kind, spec, { names: ITEMS, ...opts }),
    /**
     * A thing of `kind` (every key of ITEMS, and 'coin'): { object, set(n), hold: { pos, rot } (the grip in the
     * camera's frame), base (0: the origin is the middle of its base), kind, n, size: [w, h, d], top, dispose() }.
     * `set(n)` lays the pile: one, a few side by side, many heaped (up to 14 drawn; coins exactly, to 120). One draw
     * call each.
     */
    item: (kind) => items.item(kind),
    /** A picture of the thing (a canvas of 128 px with an ink edge), drawn once from its model. */
    icon: (kind) => items.icon(kind),
    /**
     * The highlight: the thing's own outline, a warm band inside a dark one (one at a time; null takes it off). `target`
     * is a three.js object (every mesh in it) or a description the world resolves to what it drew: { node: id } (that
     * one tree, bush, rock or shell), { station: id }, { boat: 'hull' | 'wheel' | <fitting id> }, { dinghy: true },
     * { ladder: [x, z] } (the pier's ladder nearest that point), { peer: true } (the other person), { town: id, what:
     * 'board' | 'market' | 'sign', i? } (i: one paper; or one place of the market, 0..4 sells, 5..9 buys),
     * { trader: id }. Returns true when something is outlined, false when the target is unknown or not drawn (and
     * nothing is). Called each frame with the same target, it changes nothing.
     */
    outline: (target) => marks.outline(resolveTarget(target)),
    /**
     * The small word by `target` (as outline takes it; null: low in the middle of the eye), turned to the eye, at least
     * a thumb wide on a phone; no text hides it. Returns true when it stands by the target, false when by nothing.
     */
    word: (target, text) => { const r = resolveTarget(target); marks.word(r, text); return !!r; },
    /** The pack laid open: { object, rows (3 × 6), book: { pos, rot, w, h }, purse: { pos }, hand: { pos }, lid }. */
    pack: () => gear.pack(),
    /** The stash chest: { object, rows (2 × 5), setOpen(0..1), lid, label: { pos, rot, w, h } }. */
    chest: (opts) => gear.chest(opts),
    /** A hold's crate: { object, rows (2 × 3), label }. */
    crate: () => gear.crate(),
    /** The purse: { object, set(n) (coins in stacks of ten, to 120), coins, rows, tag: { pos, rot, w, h } }. */
    purse: (n) => gear.purse(n),
    /** The journal open: { object, pages: [left, right] ({ pos, rot, w: 0.3, h: 0.4 }: where written('page') lies) }. */
    journal: () => gear.journal(),
    /** The builder's mallet: { object, sample: { pos, size }, hold: { pos, rot } }. */
    mallet: () => gear.mallet(),
    /** A recipe board to stand behind a station: { object, cards: [{ pos, rot, w, h }] (cols × rows), rows }. */
    recipeBoard: (opts) => gear.recipeBoard(opts),
    /** The plans table: { object, models: [{ kind, object, pos, height }] (hull, cabin, mast, wheel, engine, davit), slate: { pos, rot, w, h }, rows }. */
    plansTable: () => gear.plansTable(),
    /** The yard's winch: { object, turn(a), drum, crank, handle: { pos }, lead: { pos } }. */
    winch: () => gear.winch(),
    /**
     * The sea chart as a sheet (faces +z, middle at the origin): spec { islands: [{ id, found }], ports: [{ id, name,
     * level }], routes: [[a, b]], cargo: [{ to }], ship: { x, z, h }, me: { x, z }, peer?: { x, z }, weather?: true (the
     * sea's clock now) | { t } | null (rain, hard wind and fog as the chart's marks, with a key) } → { object, size:
     * { w, h }, update(spec) (only what is given changes; the sheet is drawn again only when islands, ports or routes
     * change), at(x, z) → [u, v] (0..1 from the top left, north up), local(x, z) → [x, y, z] on the sheet, bounds }.
     * `center: [x, z]` and `span` (metres across, default 3000) show that stretch of the world instead of the home
     * waters (across the seam too); `found: [ids]` (as islands found) and `areas: [ids]` (their names on the water, and
     * the continents' and great islands' found on the land). `opts`: { w = 0.62, h = 0.44 }.
     */
    chart: (spec, opts) => instruments.chart(spec, opts),
    /**
     * The world as a globe (a sphere of diameter `size`, middle at the origin, seen from +z): spec { found: [ids],
     * areas: [ids], ship?, me?, peer? } → { object, size, update(spec), turn(dLon, dLat), zoom(k), face(x, z),
     * at(x, z) → { u, v, visible }, pick(u, v) → { port } | null, dispose() }. `opts`: { size = 0.5 }. See the contract.
     */
    globe: (spec, opts) => instruments.globe(spec, opts),
    /**
     * A binnacle dial (faces +z, middle at the origin): 'compass' (heading, radians) | 'wind' ({ from, noGo } from the
     * bow) | 'speed' (knots) | 'depth' (metres under the keel, or { under, draft }) | 'rudder' (-1 port .. 1
     * starboard) | 'fuel' or 'coal' (seconds of fire left, 0..FUEL_LASTS, or { left, sacks }) | 'sails' ({ set, sheet
     * (null: trims itself), side }) | 'anchor' (a lamp: true / 'down' lit, false / 'up' dark, 'moving') | 'glass' (0
     * fair .. 1 storm, or a weather; nothing: the world's at the eye, read at each set)
     * → { object, kind, radius, set(value), value }. `opts`: { radius = 0.07, max }.
     */
    dial: (kind, opts) => instruments.dial(kind, opts),
    /** The engine telegraph (foot at the origin, face to +z): { steps } → { object, steps, index, set(i), at(i) → { pos, angle }, face }. */
    lever: (opts) => instruments.lever(opts),
    /** What one hauls or turns: 'halyard' | 'sheet' | 'falls' | 'windlass' | 'winch' → { object, kind, value, set(0..1), grip: { pos } }. */
    handle: (kind) => instruments.handle(kind, { gear }),
    /** A small standing figure of one of the two (feet at the origin, facing +z): { object, height, set(avatar, tone), dispose() }. `opts`: { height = 0.12 }. */
    figure: (avatar, tone, opts) => instruments.figure(avatar, tone, opts),
    /** The trading ships: tradersOf(state) (trade.js); call when the routes change. */
    traders(list) { traders.set(list ?? []); },
    /** Where each trader is now (after update): Map id → { x, z, h, at, phase, d }. */
    get traderPoses() { return traders.poses; },
    /** The trading ships' hulls as capsules [x0, z0, x1, z1, half] (what a swimmer goes round; for the game's own boats). */
    hulls: () => traders.hulls(),
    /** The id of the station a look meets within `reach` metres, or null. */
    stationAt: (origin, dir, reach = 3) => stations.at(origin, dir, reach),
    /** The one group the buildings go in. */
    mount: () => mountGroup,
    showStarters,
    avatar,
    boat,
    /** The yard's ghost (the BUILD builder's createShipGhost), in the ship's frame over the ship on the slip: show(design, ok, { changed }), hide(). */
    shipGhost,
    shipPick,
    dinghy,
    /** Builds in full, now, the islands within r metres of (x, z) (before a jump, so nothing pops in). */
    ensure: (x, z, r = 40) => isles.ensure(x, z, r),
    /** Compiles every material now (call once before the first frame to avoid a hitch). */
    warm() {
      // one of every kind of island, the boat and the flags, compiled now; then the far ones go back to waiting
      boat();
      const kinds = new Set(), probes = [];
      for (const isl of islands()) if (!kinds.has(isl.kind) && !isles.built.has(isl.id)) { kinds.add(isl.kind); probes.push(isl); }
      for (const isl of probes) isles.ensure(isl.x, isl.z, -isl.reach + 1);
      shadowFollow(camera);
      weather.showAll(true);
      renderer.compile(scene, camera);
      // the shadow pass's own programs (the leaning plants' depth among them) are made when something first enters
      // the sun's box: draw each island built for this once, as one would see it from its shore, so none is made
      // mid-voyage
      const keep = { p: camera.position.clone(), r: camera.rotation.clone() };
      for (const b of isles.built.values()) {
        camera.position.set(b.isl.x + b.isl.reach + 30, 4, b.isl.z); camera.rotation.set(-0.05, Math.PI / 2, 0); camera.updateMatrixWorld();
        shadowFollow(camera); sun.shadow.needsUpdate = true; renderer.render(scene, camera);
        camera.position.set(b.isl.x, (b.isl.plateau ?? 2) + 2, b.isl.z); camera.updateMatrixWorld();
        shadowFollow(camera); sun.shadow.needsUpdate = true; renderer.render(scene, camera);
      }
      camera.position.copy(keep.p); camera.rotation.copy(keep.r); camera.updateMatrixWorld();
      weather.showAll(false);
    },
    seaHeight: (x, z, t = state.t) => sea.height(x, z, t),
    /** How deep the wash is over the ground at (x, z) now, in metres (0 when dry or in the sea): wet feet, the sound. */
    washAt(x, z) { const n = nearestIsland(x, z); return n.island && n.inland > -0.5 && n.inland < 8 ? washDepth(n.island, x, z, shortTime(state.t)) : 0; },
    /** How deep the water is at (x, z) now: the still water's depth plus the tide. */
    depthUnder: (x, z) => walker.depthUnder(x, z),
    /** How loud the shore near the eye is, 0..1 (the surf's sound). */
    get surf() { return surfLoud; },
    /** The weather at the eye now, smoothed: { cover, rain, storm, fog, swell, flash } (flash 0..1 while lightning lights the sky). */
    get weather() { return { ...WX }; },
    /** The wind at (x, z) at the sea's clock: [wx, wz], the way the air moves, m/s. */
    windAt: (x, z, t = state.clock ?? state.t) => windAt(x, z, t),
    parts: { sea, sky, wind, isles, ice, sun, hemi, walker, pool, stations, weather, floor, ripples, towns, sites, folk, traders },
    /** Takes the weather at the eye at once next frame, without easing (after a jump, for a photograph). */
    snapWeather() { state.weatherSnap = true; },
    /** For a tool only (a measurement, a test): holds the weather at the eye at `w` ({ cover, rain, storm, fog, swell }); null gives it back to the sea. */
    forceWeather(w) { state.weatherForce = w ? { cover: 0, rain: 0, storm: 0, fog: 0, swell: 1, ressaca: 0, runup: 0.5, ...w } : null; state.weatherSnap = true; },
    NODE_KINDS,
  };
}

/** The way a frame at `pose` looks, for a picker that wants it (the contract's forward). */
export const viewForward = (yaw, pitch) => forward(yaw, pitch);
export { EYE };
