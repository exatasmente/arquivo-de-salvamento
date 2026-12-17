// The house inside the station (space D): Heitor's kitchen and bedroom, built far from the station (x = 300, in the empty ground east of it) and shown only
// while the player is in it. It is the same scene as the day off (scenes/casa.js, `buildCasa(r, { only: ['quarto', 'cozinha'] })`): no street and no pharmacy,
// so the new picture's house models and the 1998 meshes both come with it, and a new look of the house arrives here by itself.
//
// What this file adds to the house: the offset (everything the scene returns is in the house's own frame, x 0..9.4; the game's lists want station
// coordinates), the lights and colliders as plain data copies, the areas, and the STUB that the men's room door shows when the room is armed (the kitchen seen
// from its front door, 2.3 m of it and a painted rest) with the warm crack of light on the floor in front of the door.
// Everything is a function of its arguments: no clock, no unseeded random.
import { buildCasa } from '../casa.js';
import { canvasTexture, mulberry32 } from '../paint.js';

export const X = 40, Z = -52;                           // the house's north-west corner, in station coordinates: south-east of the station, inside the player's square (|x| <= 70, |z| <= 60) and away from the road
export const ONLY = ['quarto', 'cozinha'];
/** The men's room door of the station (posto frame): where the stub and the crack of light are. */
export const DOOR = { x: 18, z: 3, w: 0.95 };
/** The player's place going in (at the house's front door, facing the kitchen) and the way out is that same door. */
export const ENTRY = { x: X + 8.2, z: Z + 4.25, yaw: 0 };
/** The front door's box, in the house's own frame (x 0..9.4, z 0..5.5): `boxAt` of space-d.js moves it. */
export const DOOR_BOX = { x0: 7.7, x1: 8.7, z0: 5.0, z1: 5.5 };
const H = 2.6;

function cnv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

/** The kitchen as seen from its front door, 256 x 256, painted to match the remodelled kitchen inside: cream wall over a green wainscot, the tiled backsplash with the
 *  counter, the stove and the upper cabinets, the wall clock, the table with the papers and the note, two chairs, the parquet floor, the open door to the other room. */
function paintVista(g, w, h, R) {
  const bar = (c, x, y, ww, hh) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.round(ww), Math.round(hh)); };
  const fy = h * 0.66;                                                                // the floor line
  bar('#d6c7a0', 0, 0, w, fy);                                                        // the cream wall
  bar('#cbbd96', 0, 0, w, h * 0.06);
  bar('#5f7a62', 0, fy - h * 0.2, w, h * 0.2); bar('#e8dfc4', 0, fy - h * 0.205, w, 2); // the green wainscot and its rail
  for (let k = 0; k < 40; k++) bar('rgba(110,100,70,0.10)', R() * w, R() * fy, 6 + R() * 20, 3 + R() * 12);   // stains on the plaster
  // the floor: parquet, the tiles darker and the rows converging a little
  bar('#9a5f32', 0, fy, w, h - fy);
  for (let y = fy, i = 0; y < h; y += 6 + i * 2.2, i++) { bar('#7c4a26', 0, y, w, 1); for (let x = ((i % 2) * 14); x < w; x += 28 + i * 2) bar('#7c4a26', x, y, 1, 7 + i * 2); }
  // the counter wall (right): tiles, upper cabinets, counter, lower cabinets, the stove
  const cx = w * 0.46;
  bar('#e6dcc0', cx, h * 0.22, w - cx, fy - h * 0.22 - h * 0.12);                      // the backsplash tiles
  for (let y = h * 0.22; y < fy - h * 0.12; y += 9) bar('#b9ad8c', cx, y, w - cx, 1);
  for (let x = cx; x < w; x += 9) bar('#b9ad8c', x, h * 0.22, 1, fy - h * 0.34);
  bar('#cfc9b4', cx + 2, h * 0.08, w - cx - 8, h * 0.17);                              // the upper cabinets
  for (let x = cx + 2; x < w - 8; x += (w - cx - 8) / 3) { bar('#9a9482', x, h * 0.08, 1, h * 0.17); bar('#7e7a6a', x + 10, h * 0.2, 2, 8); }
  bar('#a8aaa6', cx, fy - h * 0.3, w - cx, h * 0.045);                                 // the steel counter
  bar('#c4bfa8', cx, fy - h * 0.255, w - cx, h * 0.255);                               // the lower cabinets
  for (let x = cx + 28; x < w; x += 42) { bar('#8f8a76', x, fy - h * 0.255, 1, h * 0.255); bar('#6e6a5a', x + 5, fy - h * 0.2, 2, 8); }
  bar('#f0ece0', cx, fy - h * 0.3, 30, h * 0.3); bar('#d6d0bc', cx + 3, fy - h * 0.13, 24, h * 0.1); bar('#2a2622', cx + 6, fy - h * 0.12, 18, h * 0.07);  // the stove and its oven door
  bar('#1c1a18', cx + 4, fy - h * 0.325, 8, 3); bar('#1c1a18', cx + 18, fy - h * 0.325, 8, 3); bar('#2a2a2a', cx + 8, fy - h * 0.37, 10, h * 0.045);      // the burners and a pot
  bar('#7f8386', w * 0.74, fy - h * 0.285, 34, 4);                                      // the sink
  const grad = g.createRadialGradient(w * 0.55, 0, 2, w * 0.55, 0, w * 0.7); grad.addColorStop(0, 'rgba(255,226,150,0.42)'); grad.addColorStop(1, 'rgba(255,226,150,0)');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);                                           // the bulb's light on the wall
  g.fillStyle = '#efe6d0'; g.beginPath(); g.arc(w * 0.37, h * 0.17, 12, 0, Math.PI * 2); g.fill();     // the wall clock
  g.strokeStyle = '#a0461e'; g.lineWidth = 2; g.beginPath(); g.arc(w * 0.37, h * 0.17, 12, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = '#2a2622'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(w * 0.37, h * 0.17); g.lineTo(w * 0.37, h * 0.17 - 9); g.moveTo(w * 0.37, h * 0.17); g.lineTo(w * 0.37 + 6, h * 0.17 + 2); g.stroke();
  // the open door to the other room, on the left: a dark frame and a warm strip of the floor beyond
  bar('#e8e0cc', w * 0.02, h * 0.16, w * 0.2, fy - h * 0.12); bar('#5c4636', w * 0.045, h * 0.2, w * 0.15, fy - h * 0.15); bar('#8a5a3a', w * 0.045, fy - h * 0.06, w * 0.15, h * 0.06);
  // the table with the papers and the note, the chairs
  const tx = w * 0.18, ty = fy + h * 0.04, tw = w * 0.34;
  bar('#7a4a2a', tx + 8, ty + 8, 5, h * 0.16); bar('#7a4a2a', tx + tw - 13, ty + 8, 5, h * 0.16);       // the legs
  bar('#d8caa2', tx, ty, tw, 9); bar('#8f8468', tx, ty + 9, tw, 3);                                      // the top and its edge
  for (let k = 0; k < 5; k++) bar(k === 2 ? '#fff6d6' : '#e8e2cc', tx + 8 + k * 14, ty - 1 + (k % 2), 12, 4);
  bar('#3a3228', tx + tw * 0.48, ty + 1, 6, 1);                                                        // the writing on the note
  for (const sx of [tx - 26, tx + tw + 8]) { bar('#6a3a22', sx, ty - h * 0.07, 6, h * 0.06); bar('#6a3a22', sx, ty - 2, 20, 4); bar('#6a3a22', sx, ty, 3, h * 0.14); bar('#6a3a22', sx + 17, ty, 3, h * 0.14); bar('#b06040', sx + 1, ty - 2, 18, 2); }
  const id = g.getImageData(0, 0, w, h), d = id.data;                                                   // a little grain
  for (let i = 0; i < w * h; i++) { const k = 1 + (R() - 0.5) * 0.08; for (let j = 0; j < 3; j++) d[i * 4 + j] = Math.max(0, Math.min(255, d[i * 4 + j] * k)); }
  g.putImageData(id, 0, 0);
}

/** The dressing of the men's room door (posto frame): the STUB (the kitchen seen from its front door, 2.3 m of it and a painted rest) and the CRACK of warm light under the door. */
export function buildDoorway(r, { seed = 1 } = {}) {
  const T = r.THREE;
  const stub = new T.Group(); stub.name = 'casa-vista'; stub.visible = false;
  const crack = new T.Group(); crack.name = 'casa-fresta'; crack.visible = false;
  const stubLights = [], crackLights = [];
  {
    const R = mulberry32(seed * 977 + 31);
    const SW = 2.3, z0 = DOOR.z + 0.14, z1 = z0 + 2.3, cz = (z0 + z1) / 2, d = z1 - z0, x = DOOR.x;
    const tex = (name, w, h, fn) => { const [c, g] = cnv(w, h); fn(g, w, h); return canvasTexture(r, c, true); };
    const wood = tex('wood', 16, 16, (g, w, h) => { g.fillStyle = '#a07c58'; g.fillRect(0, 0, w, h); g.fillStyle = '#86653f'; for (let i = 0; i < w; i += 5) g.fillRect(i, 0, 1, h); });
    const wall = tex('wall', 16, 16, (g, w, h) => { g.fillStyle = '#d8c9a2'; g.fillRect(0, 0, w, h); g.fillStyle = '#cdbd94'; for (let i = 0; i < h; i += 4) g.fillRect(0, i, w, 1); });
    const plane = (w, h, ru, rv) => { const g = new T.PlaneGeometry(w, h), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / ru, uv.getY(i) * h / rv); return g; };
    const add = (grp, geo, mat, px, py, pz, ry = 0, rx = 0) => { const m = new T.Mesh(geo, mat); m.position.set(px, py, pz); m.rotation.set(rx, ry, 0, 'YXZ'); grp.add(m); return m; };
    const mFloor = r.mat('#ffffff', { map: wood }), mWall = r.mat('#ffffff', { map: wall }), mCeil = r.mat('#d8cdb0', { emissive: 0.1 });
    add(stub, plane(SW, d, 1.6, 1.6), mFloor, x, 0.012, cz, 0, -Math.PI / 2);
    add(stub, plane(SW, d, 1.6, 1.6), mCeil, x, H, cz, 0, Math.PI / 2);
    add(stub, plane(d, H, 1.6, 1.6), mWall, x - SW / 2, H / 2, cz, Math.PI / 2);
    add(stub, plane(d, H, 1.6, 1.6), mWall, x + SW / 2, H / 2, cz, -Math.PI / 2);
    add(stub, new T.SphereGeometry(0.07, 6, 4), r.glow('#f0d49a'), x, H - 0.28, z0 + 1.0);                        // the kitchen's bulb
    const [vc, vg] = cnv(256, 256); paintVista(vg, 256, 256, R);
    add(stub, new T.PlaneGeometry(SW, H), r.mat('#ffffff', { map: canvasTexture(r, vc, false), emissive: 0.22 }), x, H / 2, z1, Math.PI);
    add(stub, plane(SW, 0.05, 1, 1), r.mat('#2a2620'), x, 0.006, z0 - 0.02, 0, -Math.PI / 2);                     // the dark of the gap at the frame's foot
    stubLights.push({ id: 'casa-d-vista', area: 'casa-vista', kind: 'teto', pos: [x, H - 0.4, z0 + 1.0], color: '#f0d49a', range: 5.2, on: false, level: 1 });
    // the crack: a warm line along the foot of the door and a pool of light on the floor of the pump area in front of it
    const [gc, gg] = cnv(32, 32);
    const gr = gg.createRadialGradient(16, 4, 1, 16, 4, 20); gr.addColorStop(0, 'rgba(255,214,120,0.95)'); gr.addColorStop(1, 'rgba(255,190,90,0)'); gg.fillStyle = gr; gg.fillRect(0, 0, 32, 32);
    // the pool of light on the floor: three bands of a fan, widening away from the door, the brightest at the gap (flat, unlit, so that both pictures read it)
    const fan = (depth, w0, w1, color, y) => {
      const g = new T.BufferGeometry(), z0f = DOOR.z - 0.06, z1f = z0f - depth;
      g.setAttribute('position', new T.Float32BufferAttribute([x - w0 / 2, y, z0f, x + w0 / 2, y, z0f, x + w1 / 2, y, z1f, x - w1 / 2, y, z1f], 3));
      g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals();
      const m = r.glow(color); m.side = T.DoubleSide; return add(crack, g, m, 0, 0, 0);
    };
    fan(1.7, 1.0, 2.1, '#6a4d26', 0.020); fan(1.15, 0.95, 1.5, '#a97b3c', 0.026); fan(0.7, 0.9, 1.1, '#f4c872', 0.032);
    add(crack, new T.BoxGeometry(DOOR.w - 0.02, 0.04, 0.05), r.glow('#fff0b8'), x, 0.02, DOOR.z - 0.08);               // the bright line at the door's foot
    crackLights.push({ id: 'casa-d-fresta', area: 'casa-fresta', kind: 'fresta', pos: [x, 0.3, DOOR.z - 0.6], color: '#ffc870', range: 4.6, on: false, level: 1.6 });
  }

  return { stub, crack, stubLights, crackLights };
}

export function buildCasaAnexo(render, { seed = 1 } = {}) {
  const r = render, T = r.THREE;
  const casa = buildCasa(r, { seed, darkness: 1, only: ONLY });
  const root = new T.Group(); root.name = 'casa-d'; root.visible = false;
  root.position.set(X, 0, Z); root.add(casa.group);

  // ---- the house's data in the game's frame (station coordinates): copies, so that the scene's own lists stay as they were ----
  const colliders = casa.colliders.map((c, i) => ({ id: 'casa-d-' + (c.id || c.door || i), min: [c.min[0] + X, c.min[1], c.min[2] + Z], max: [c.max[0] + X, c.max[1], c.max[2] + Z], enabled: c.enabled !== false, __src: c }));
  const lights = casa.lights.map((l) => ({ id: 'casa-d-' + l.id, area: 'casa-' + l.area, kind: l.kind, pos: [l.pos[0] + X, l.pos[1], l.pos[2] + Z], color: l.color, range: l.range, on: true, level: l.level ?? 1, __src: l }));
  const areas = Object.values(casa.areas).map((a) => ({ id: 'casa-' + a.id, min: [a.min[0] + X, a.min[1], a.min[2] + Z], max: [a.max[0] + X, a.max[1], a.max[2] + Z], perigo: 'nenhum' }));
  const point = (n) => { const p = casa.points[n]; return p ? [p[0] + X, p[1], p[2] + Z] : null; };
  const doorCol = colliders.find((c) => c.__src && c.__src.door === 'portaRua') || null;

  const { stub, crack, stubLights, crackLights } = buildDoorway(r, { seed });

  let mode = r.mode || '1998';
  const follow = (m) => { mode = m; };
  r.onMode?.(follow);

  return {
    root, stub, crack, casa, colliders, lights, areas, stubLights, crackLights, point, doorCol,
    anchor: (n) => { const a = casa.anchors[n]; return a ? { pos: [a.pos[0] + X, a.pos[1], a.pos[2] + Z], dir: a.dir } : null; },
    /** Every frame while in the house: the scene's own update (the answering machine's blink, the clock's hands, the door) and the copies follow it. */
    update(t, state) {
      casa.update(t, state);
      for (const c of colliders) if (c.__src) c.enabled = c.__src.enabled !== false;
      for (const l of lights) { l.level = l.__src.level ?? 1; }
    },
    get mode() { return mode; },
    /** What the picture is made of, for the report: triangles of the visible meshes and the lights. */
    stats() {
      let tris = 0, meshes = 0;
      root.traverse((o) => {
        if (!o.isMesh || !o.geometry) return;
        let v = o.visible; for (let p = o.parent; p && v; p = p.parent) v = v && p.visible;
        if (!v) return;
        meshes++; const g = o.geometry; tris += g.index ? g.index.count / 3 : (g.attributes.position?.count || 0) / 3;
      });
      return { triangles: Math.round(tris), meshes, lights: lights.length, colliders: colliders.length, models: casa.models ? casa.models.state ?? null : null };
    },
    dispose() { root.parent?.remove(root); stub.parent?.remove(stub); crack.parent?.remove(crack); },
  };
}
