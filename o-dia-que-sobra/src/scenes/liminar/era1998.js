// The promotion's station (liminal space A): the pieces that dress the same station as it was in 1998. No other plan, no other
// scene: the posto stays where it is and a dozen pieces are put on or taken off (`visible`), with the light and the picture changed by
// parameters (systems/liminar/space-a.js does that part). What is here:
//   - the sign BEFORE the door (armed): a yellow light under the depot's door, the depot's own lamp lit warm, a new poster on its far wall;
//   - the dressing INSIDE: the promotion's poster over the shop's old one, the 1998 calendar hung where the clock will be one day, a wall clock
//     of 1998 over the front door (its own hour), the A-frame price board by the facade, the cardboard notice on the register, the new face and
//     the prices of the tall Sun sign, Valdir's car new and clean in bay 12, and an attendant of the old uniform, back turned, looking at the clock.
// Two pictures: the bodies of the poster, the calendar, the A-frame, the notice and the coin are the .glb of assets/liminar-posto/ in the new
// picture (baked by tools/liminar-posto/models.py) and simple boxes in the 1998 mode; every printed face (the poster, the sheet, the prices,
// the words) is a canvas painted here, the same in both. The files are fetched only when the space is first armed in the new picture; if
// they fail, the boxes stay (the game never stops). Nothing reads a clock or draws a random number. No secret is painted here.
import { paintSol, paintFuel, drawSeg, canvasTexture, lift, FUEL_KEYS } from '../paint.js';
import { buildHuman } from '../../models/human.js';
import { wearClean } from '../../models/liminar/carro-limpo.js';

export const MODEL_NAMES = ['cartaz-98', 'calendario-98', 'cavalete-98', 'aviso-98', 'moeda'];
export const DEPOT = { door: 'porta-deposito', x: 21, z: 17.5, spot: [22.1, 17.5] };

const PROMO = 'rgb(236,176,48)', INK = 'rgb(92,40,14)', CREAM = 'rgb(244,232,200)', RED = 'rgb(196,52,32)';

/** A canvas of w x h with `paint(g, w, h)` on it, and its texture. */
function canvasOf(r, w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  return canvasTexture(r, c);
}
const text = (g, s, x, y, px, color, align = 'center') => { g.fillStyle = color; g.font = `bold ${px}px monospace`; g.textBaseline = 'top'; g.textAlign = align; g.fillText(s, x, y); };
const sun = (smile = 0) => { const c = document.createElement('canvas'); c.width = c.height = 64; paintSol(c.getContext('2d'), 64, smile, -1); return c; };

// ---- the printed faces ------------------------------------------------------------------------------------------------------------
function paintPoster98(lines) {
  return (g, w, h) => {
    g.fillStyle = PROMO; g.fillRect(0, 0, w, h);
    g.fillStyle = RED; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 4, w, 4);
    text(g, lines[0] || '', w / 2, 2, 11, CREAM);
    g.drawImage(sun(0), 4, 17, 44, 44);
    text(g, lines[1] || '', 88, 24, 10, INK); text(g, lines[2] || '', 88, 40, 10, INK);
  };
}
function paintCalendar98(g, w, h) {
  g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
  g.fillStyle = RED; g.fillRect(0, 0, w, 3);
  g.drawImage(sun(0), w / 2 - 9, 4, 18, 18);
  text(g, '1998', w / 2, 23, 8, INK);
  for (let wk = 0; wk < 5; wk++) for (let d = 0; d < 7; d++) { g.fillStyle = d === 6 ? 'rgb(190,80,50)' : 'rgb(96,78,58)'; g.fillRect(4 + d * 6, 34 + wk * 5, 4, 3); }
}
function paintAFrame(lines, price) {
  return (g, w, h) => {
    g.fillStyle = CREAM; g.fillRect(0, 0, w, h);
    g.fillStyle = RED; g.fillRect(0, 0, w, 16);
    text(g, lines[0] || '', w / 2, 3, 10, CREAM);
    g.drawImage(sun(0), w / 2 - 16, 20, 32, 32);
    text(g, lines[1] || '', w / 2, 56, 9, INK);
    g.fillStyle = INK; g.fillRect(6, 70, w - 12, 1);
    text(g, 'R$ ' + price, w / 2, 76, 12, RED);
  };
}
function paintNotice(lines) {
  return (g, w, h) => {
    g.fillStyle = 'rgb(206,168,110)'; g.fillRect(0, 0, w, h);
    text(g, lines[0] || '', w / 2, 8, 10, INK); text(g, lines[1] || '', w / 2, 26, 8, RED);
    g.fillStyle = INK; g.fillRect(6, 22, w - 12, 1);
  };
}
/** The sign's price board of 1998: the same four fuels, prices of the time (made up, no fact), lit amber. */
function paintPrices(prices) {
  return (g) => {
    g.fillStyle = 'rgb(30,24,20)'; g.fillRect(0, 0, 64, 48);
    FUEL_KEYS.forEach((k, i) => {
      const ico = document.createElement('canvas'); ico.width = ico.height = 16; paintFuel(ico.getContext('2d'), 0, 0, k); g.drawImage(ico, 2, 1 + i * 12, 11, 11);
      const digits = String(prices[i] || '').replace(',', '');
      for (let d = 0; d < 3; d++) drawSeg(g, 17 + d * 14, 2 + i * 12, 11, 9, digits[d] || ' ', 'rgb(255,170,60)', 'rgb(60,30,16)', 2);
      g.fillStyle = 'rgb(255,170,60)'; g.fillRect(17 + 14 - 3, 9 + i * 12, 1, 1);
    });
  };
}
function paintClockFace(g, w) {
  const c = w / 2;
  g.fillStyle = 'rgb(240,232,210)'; g.beginPath(); g.arc(c, c, c - 1, 0, Math.PI * 2); g.fill();
  g.fillStyle = INK;
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, x = c + Math.sin(a) * (c - 4), y = c - Math.cos(a) * (c - 4); g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2); }
  g.drawImage(sun(0), c - 6, c + 3, 12, 12);
}

/**
 * Builds the pieces (once; space-a.js calls it the first time the space is armed). `T` is data.liminar['espacos-a'].pecas.
 * Returns { setArmed(on), setInside(on), setClock(hours), setCoin(on), wantModels(), describe(), dispose() }.
 */
export function buildEra1998({ render: r, world, attach, T = {} }) {
  const THREE = r.THREE;
  const P = world.posto, mode = () => r.mode;
  const mat = (color, o = {}) => r.mat(color, o);
  const faceMat = (tex) => lift(mat('#ffffff', { map: tex }));
  const plane = (w, h, m) => new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  const boxMesh = (w, h, d, color, pos, rot = [0, 0, 0]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(color)); m.position.set(...pos); m.rotation.set(...rot); return m; };
  /** The printed face on one slope `s` (+1 front, -1 back) of an A-shaped piece of height h and half-angle a, `off` metres out of the board. */
  const slopeFace = (w, hh, tex, h, a, s, off) => {
    const f = plane(w, hh, faceMat(tex));
    f.position.set(0, h / 2 * Math.cos(a) + off * Math.sin(a), s * (Math.sin(a) * h / 2 + off * Math.cos(a)));
    if (s > 0) f.rotation.set(-a, 0, 0); else f.rotation.set(a, Math.PI, 0);
    return f;
  };
  const center = (id, fb) => { const b = world.aimBox(id, 0); if (!b) return new THREE.Vector3(...fb); const v = new THREE.Vector3(); b.getCenter(v); return v; };

  // every piece with a body has two: `proc` (boxes, the 1998 mode) and `glb` (the model, the new picture), and its printed faces
  const bodies = [];   // { name, proc: Group, glb: Group, scale }
  function piece(name, place, buildProc, scale = 1) {
    const root = new THREE.Group(); root.name = 'a98-' + name;
    root.position.copy(place.pos); root.rotation.y = place.ry ?? 0; root.scale.setScalar(scale);
    const proc = new THREE.Group(), glb = new THREE.Group(); glb.visible = false;
    buildProc(proc); root.add(proc, glb);
    bodies.push({ name, proc, glb, root });
    return root;
  }

  // ---------------------------------------------------------------- the sign before the door (armed)
  const sign = new THREE.Group(); sign.name = 'a98-sinal';
  const strip = plane(0.9, 0.035, r.glow('#ffc04a')); strip.position.set(DEPOT.x - 0.135, 0.02, DEPOT.z); strip.rotation.y = -Math.PI / 2; sign.add(strip);
  const depotPoster = piece('cartaz-98', { pos: new THREE.Vector3(23.86, 1.55, DEPOT.z), ry: -Math.PI / 2 }, (g) => posterProc(g), 0.6);
  const depotFace = plane(1.9, 0.95, faceMat(canvasOf(r, 128, 64, paintPoster98(T.cartaz || [])))); depotFace.position.set(0, 0, 0.024); depotPoster.add(depotFace);
  sign.add(depotPoster);
  const signLights = [
    { id: 'a98-fresta', area: 'liminar-a', kind: 'liminar', pos: [DEPOT.x - 0.5, 0.15, DEPOT.z], color: '#ffb040', range: 2.4, on: true, level: 1 },
    { id: 'a98-deposito', area: 'liminar-a', kind: 'liminar', pos: [22.5, 2.7, 17.0], color: '#ffd890', range: 5.5, on: true, level: 1 },
  ];
  const hSign = attach.add('a98-sinal', { object3D: sign, lights: signLights }, { visible: false });

  // ---------------------------------------------------------------- the dressing (inside)
  const dress = new THREE.Group(); dress.name = 'a98-1998';
  function posterProc(g) {
    g.add(boxMesh(1.92, 0.97, 0.012, '#c8bca0', [0, 0, 0.006]));
    for (const sy of [-1, 1]) g.add(boxMesh(2.02, 0.05, 0.045, '#9c6630', [0, sy * 0.495, 0.0225]));
    for (const sx of [-1, 1]) g.add(boxMesh(0.05, 0.94, 0.045, '#9c6630', [sx * 0.985, 0, 0.0225]));
  }
  // the promotion's poster, over the shop's own (a few millimetres in front of it)
  const cz = center('cartaz', [11.2, 2.0, 11.9]);
  const poster = piece('cartaz-98', { pos: new THREE.Vector3(cz.x, cz.y, 11.866), ry: Math.PI }, posterProc);
  const posterFace = plane(1.9, 0.95, faceMat(canvasOf(r, 128, 64, paintPoster98(T.cartaz || [])))); posterFace.position.set(0, 0, 0.024); poster.add(posterFace);
  dress.add(poster);
  // the 1998 calendar where the clock hangs today (the clock's hands are hidden while it is there)
  const cal = piece('calendario-98', { pos: new THREE.Vector3(9.6, 2.36, 11.845), ry: Math.PI }, (g) => {
    g.add(boxMesh(0.44, 0.56, 0.012, '#d8d0b8', [0, 0, 0.006]));
    g.add(boxMesh(0.42, 0.024, 0.024, '#a8a8a0', [0, 0.268, 0.012]));
  }, 1.2);                                                                                       // (a little larger than the clock it hides)
  const calFace = plane(0.42, 0.52, faceMat(canvasOf(r, 48, 60, paintCalendar98))); calFace.position.set(0, -0.012, 0.0135); cal.add(calFace);
  dress.add(cal);
  // the wall clock of 1998, over the front door, on the shop's side: its own hour
  const clock = new THREE.Group(); clock.name = 'a98-relogio'; clock.position.set(9, 2.52, 3.12);
  clock.add(boxMesh(0.4, 0.4, 0.03, '#2a2622', [0, 0, 0.015]));
  const dial = plane(0.36, 0.36, faceMat(canvasOf(r, 32, 32, paintClockFace))); dial.position.z = 0.032; clock.add(dial);
  const handH = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.1, 0.006), mat('#1c1a18')); handH.geometry.translate(0, 0.045, 0); handH.position.z = 0.038;
  const handM = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.15, 0.006), mat('#1c1a18')); handM.geometry.translate(0, 0.07, 0); handM.position.z = 0.042;
  clock.add(handH, handM);
  dress.add(clock);
  // the A-frame price board by the facade, between the window and the door
  const A_H = 0.92, A_W = 0.62, A_A = 0.22, prices = T.precos || ['1,05', '1,07', '0,89', '1,09'];
  const aframe = piece('cavalete-98', { pos: new THREE.Vector3(7.55, 0, 2.62), ry: 0 }, (g) => {
    for (const s of [-1, 1]) g.add(boxMesh(A_W, A_H, 0.018, '#a87a48', [0, A_H / 2 * Math.cos(A_A), s * Math.sin(A_A) * A_H / 2], [-s * A_A, 0, 0]));
  });
  const aTex = canvasOf(r, 64, 96, paintAFrame(T.cavalete || [], prices[0]));
  for (const s of [-1, 1]) aframe.add(slopeFace(A_W - 0.06, A_H - 0.12, aTex, A_H, A_A, s, 0.011));
  dress.add(aframe);
  // the cardboard notice on the counter, beside the register: only the coin
  const N_H = 0.16, N_W = 0.22, N_A = 0.35;
  const notice = piece('aviso-98', { pos: new THREE.Vector3(14.36, 1.0, 8.36), ry: Math.PI }, (g) => {
    for (const s of [-1, 1]) g.add(boxMesh(N_W, N_H, 0.004, '#b89060', [0, N_H / 2 * Math.cos(N_A), s * Math.sin(N_A) * N_H / 2], [-s * N_A, 0, 0]));
  });
  const nTex = canvasOf(r, 64, 48, paintNotice(T.aviso || []));
  for (const s of [-1, 1]) notice.add(slopeFace(N_W - 0.01, N_H - 0.01, nTex, N_H, N_A, s, 0.003));
  dress.add(notice);
  // the coin, once it has paid the drawer: lying on the counter by the notice
  const coin = piece('moeda', { pos: new THREE.Vector3(14.28, 1.0, 8.62), ry: 0.4 }, (g) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 0.003, 12), mat('#9a6034')); c.position.y = 0.0015; g.add(c);
  });
  coin.visible = false;
  dress.add(coin);
  // the attendant of 1998: the old uniform, back turned to whoever comes from the back, looking at the clock over the door; never turns
  const man = buildHuman(r, { seed: 1998, outfit: 'civil', glove: 'none', shirt: '#b48a3c', pants: '#3a3a42', height: 1.74, build: 'lean' });
  const MAN = [10.75, 9.45];
  man.root.position.set(MAN[0], 0, MAN[1]);
  man.root.rotation.y = Math.atan2(clock.position.x - MAN[0], clock.position.z - MAN[1]);
  if (man.joints.head) man.joints.head.rotation.x = -0.12;
  if (man.joints.neck) man.joints.neck.rotation.x = -0.05;
  dress.add(man.root);
  const manCol = { min: [MAN[0] - 0.25, 0, MAN[1] - 0.25], max: [MAN[0] + 0.25, 1.8, MAN[1] + 0.25], id: 'a98-frentista' };
  // Valdir's car, new and clean, where his old one rots today (bay 12): the same seed, not abandoned, lights off
  const oldCar = P.cars?.['carro-valdir'];
  const seed = P.seedInfo?.seed ?? 1;
  let newCar = null;
  if (oldCar) {
    newCar = world.car(seed * 3 + 1, { abandoned: false, flatTire: false, tint: 0.8 });       // (variant 1, the layout's own for carro-valdir)
    newCar.root.position.copy(oldCar.root.position); newCar.root.rotation.copy(oldCar.root.rotation);
    newCar.setLights?.(false); newCar.setDriver?.(false);
    dress.add(newCar.root);
  }
  // in the new picture, the car as it was new (models/liminar/carro-limpo.js; fetched with the other bodies, the 1998 mode keeps car.js's)
  const cleanCar = newCar ? wearClean(r, newCar) : null;
  cleanCar?.set(true);
  const hDress = attach.add('a98-1998', { object3D: dress, colliders: [manCol] }, { visible: false });

  // ---------------------------------------------------------------- the tall Sun sign: a new face, no failing ray, the prices of 1998
  const signProp = P.props?.['placa-sol'];
  const signKids = [];
  if (signProp?.mesh) {
    const faceTex = canvasTexture(r, sun(0));
    const priceTex = canvasOf(r, 64, 48, paintPrices(prices));
    const faceM = r.glow('#ffffff', { map: faceTex, fogged: 0.5 }), priceM = r.mat('#ffffff', { map: priceTex, emissive: 0.85, fogged: 0.6 });
    for (const m of signProp.mesh) {
      const f = plane(4.0, 4.0, faceM); f.position.z = 0.012; f.visible = false; m.add(f); signKids.push(f);
      const p = plane(2.2, 1.65, priceM); p.position.set(0, -3.2, -0.033); p.visible = false; m.add(p); signKids.push(p);
    }
  }

  // ---------------------------------------------------------------- the new picture's bodies
  let models = null, loading = null;
  async function loadOne(name) {
    const { GLTFLoader } = await import('../../../vendor/three/GLTFLoader.js');
    const g = await new GLTFLoader().loadAsync(new URL(`../../../assets/liminar-posto/${name}.glb`, import.meta.url).href);
    g.scene.updateMatrixWorld(true);
    const out = [];
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      const map = o.material?.map ?? null;
      if (map) { map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.needsUpdate = true; }
      out.push(new THREE.Mesh(geo, mat('#ffffff', { map })));
    });
    if (!out.length) throw new Error('no mesh');
    return [name, out];
  }
  /** Fetches the bodies once (only in the new picture); all or nothing: until they are all in, and if one fails, the boxes stay. */
  function wantModels() {
    if (mode() === 'novo') cleanCar?.load();
    if (loading || mode() !== 'novo') return loading;
    loading = Promise.all(MODEL_NAMES.map(loadOne)).then((list) => {
      models = new Map(list);
      for (const b of bodies) for (const m of models.get(b.name) || []) b.glb.add(m.clone());
      applyMode();
      return true;
    }, (e) => { console.info(`liminar-posto: os modelos não carregaram (${e?.message ?? e}); ficam as peças simples`); return false; });
    return loading;
  }
  function applyMode() {
    const useGlb = Boolean(models) && mode() === 'novo';
    for (const b of bodies) { b.glb.visible = useGlb; b.proc.visible = !useGlb; }
  }
  const offMode = r.onMode ? r.onMode(() => { if (mode() === 'novo') wantModels(); applyMode(); }) : null;
  applyMode();

  let armed = false, inside = false;
  return {
    /** The sign before the door: the yellow light under it, the depot lit warm, the new poster on its far wall. */
    setArmed(on) { armed = Boolean(on); hSign.show(armed || inside); strip.visible = armed && !inside; },
    /** The whole dressing of 1998 on or off (the depot's sign stays lit inside: it is 1998 there too). */
    setInside(on) {
      inside = Boolean(on);
      hDress.show(inside); hSign.show(armed || inside); strip.visible = armed && !inside;
      for (const k of signKids) k.visible = inside;
      if (oldCar) oldCar.root.visible = !inside;
    },
    /** The 1998 wall clock, in hours (23.833 is 23:50). */
    setClock(hours) { const h = ((hours % 12) + 12) % 12, m = ((hours % 1) + 1) % 1; handH.rotation.z = -h / 12 * Math.PI * 2; handM.rotation.z = -m * Math.PI * 2; },
    setCoin(on) { coin.visible = Boolean(on); },
    /** The look's shared uniforms (any material of the look holds the same objects): space-a.js turns the grime down in 1998. */
    uniforms: () => posterFace.material.uniforms || null,
    wantModels,
    get modelsIn() { return Boolean(models); },
    get armed() { return armed; },
    get inside() { return inside; },
    man, newCar,
    describe: () => ({ armado: armed, dentro: inside, modelos: models ? 'glb' : 'simples', pecas: bodies.map((b) => b.name) }),
    dispose() { offMode?.(); cleanCar?.dispose(); attach.remove('a98-sinal'); attach.remove('a98-1998'); for (const k of signKids) k.parent?.remove(k); },
  };
}
