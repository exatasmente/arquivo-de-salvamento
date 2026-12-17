// The intercom on the island of the pumps (the liminal expansion, part 3): a post with a metal box, a speaker grille and the button a customer
// presses to call the attendant. It rings (a short chime, twice) when the Voice calls; the player walks up to it and answers.
//
// Two drawings, switched only by visibility (the rule of the stage-4 models):
//   - the 1998 mode (and the new picture until the file arrives, or if it fails): boxes of the posto's own painted textures, merged by
//     material (scenes/paint.js), plus a little face painted on a canvas (grille, button, a bell);
//   - the new picture: assets/liminar-interfone/interfone.glb, made and painted in Blender by script (tools/liminar-interfone/models.py,
//     tools/models/bake.py), fetched the first time it is needed with the new picture on. In the film mode, once the models are held
//     (models/swap.js `modelsHeld`), it never comes in.
// The little lamp that blinks while it rings is its own mesh, the same in both pictures. The collider, the aim and the speaker's point do not
// change between the two. Nothing here reads a clock or draws a random number: the blink follows the game's time given to `update`.
import { D, createBuilder, canvasTexture } from '../../scenes/paint.js';
// (models/swap.js is reached only when the model is fetched: it imports 'three' by the page's import map, which the node tests do not have)

/** Where it stands: the west tip of the island of pumps 3 and 4, the first thing past pump 2 (island top, y 0.15), its face to the shop (+z). */
export const INTERFONE_POS = [12.35, 0.15, -8.0];
export const INTERFONE_FILE = 'liminar-interfone/interfone';
// the measures both drawings share (local frame: metres, y up from the island's top, z the face)
const POST = { w: 0.07, h: 1.15 }, BOX = { w: 0.22, h: 0.32, d: 0.11, y: 1.3 }, FACE_Z = BOX.d / 2;
const LED = [0.072, 1.41, FACE_Z + 0.006];

function paintFace(g, w, h) {
  // a dark steel plate; the grille (rows of holes in a circle), a bell pictogram and the round button
  g.fillStyle = 'rgb(88,90,88)'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgb(70,72,70)'; g.fillRect(0, 0, w, 1); g.fillRect(0, 0, 1, h);
  g.fillStyle = 'rgb(112,114,110)'; g.fillRect(w - 1, 0, 1, h); g.fillRect(0, h - 1, w, 1);
  const cx = w / 2, cy = 14;
  g.fillStyle = 'rgb(66,68,66)'; g.beginPath(); g.arc(cx, cy, 10, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgb(18,18,20)';
  for (let y = -8; y <= 8; y += 2) for (let x = -8; x <= 8; x += 2) if (x * x + y * y <= 64) g.fillRect(Math.round(cx + x), Math.round(cy + y), 1, 1);
  // the bell (a pictogram, no writing)
  g.fillStyle = 'rgb(210,196,150)';
  g.fillRect(cx - 2, 28, 4, 1); g.fillRect(cx - 3, 29, 6, 3); g.fillRect(cx - 4, 32, 8, 1); g.fillRect(cx - 1, 33, 2, 1);
  // the button: a cream ring and a red cap
  g.fillStyle = 'rgb(204,192,160)'; g.beginPath(); g.arc(cx, 40, 5, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgb(150,40,30)'; g.beginPath(); g.arc(cx, 40, 3.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgb(186,70,52)'; g.fillRect(cx - 2, 38, 2, 1);
}

/**
 * Builds the intercom. Returns { root, collider, aimCenter, speakerPos, setRinging(on), update(t, dt), setMode(mode), loadModel(), modelState, dispose() }.
 * `root` is placed in the world's frame (put it under the liminal pieces' group). `tint`: the area's light (the pump island, 0.9).
 */
export function buildIntercom(render, { pos = INTERFONE_POS, ry = 0, tint = 0.9 } = {}) {
  const T = render.THREE;
  const root = new T.Group(); root.name = 'interfone';
  root.position.set(...pos); root.rotation.y = ry;
  // ---- the 1998 drawing (boxes of the posto's textures, merged by material)
  const old = new T.Group(); old.name = 'interfone-1998'; root.add(old);
  const b = createBuilder(render, { tint: () => tint });
  const c = b.ctx({ area: 'bombas' });
  const steel = D('#ffffff', 'steel'), metal = D('#ffffff', 'doorMetal'), conc = D('#ffffff', 'concrete'), dark = D('#2a2622', 'rubber');
  c.box([0.24, 0.05, 0.24], conc, [0, 0.025, 0]);                                     // the foot bolted to the island
  c.box([POST.w, POST.h, POST.w], steel, [0, 0.05 + POST.h / 2, 0]);                  // the post
  c.box([BOX.w, BOX.h, BOX.d], metal, [0, BOX.y, 0]);                                 // the box
  c.box([BOX.w + 0.04, 0.022, BOX.d + 0.05], metal, [0, BOX.y + BOX.h / 2 + 0.011, 0.02]);   // the hood over it
  c.box([0.026, 0.026, 0.014], dark, [LED[0], LED[1], FACE_Z + 0.004]);              // the lamp's socket (the lamp itself is below)
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 48; paintFace(cv.getContext('2d'), 32, 48);
  const face = { key: 'liminar-interfone-face', color: '#ffffff', map: null, texture: canvasTexture(render, cv), opts: {} };
  c.quad(0.18, 0.27, face, [0, BOX.y - 0.005, FACE_Z + 0.0008], [0, 0, 0]);
  b.flush(old);
  // ---- the lamp that blinks while it rings (one small mesh, both pictures)
  const ledOff = new T.Mesh(new T.BoxGeometry(0.016, 0.016, 0.006), render.mat('#3a1810'));
  const ledOn = new T.Mesh(new T.BoxGeometry(0.018, 0.018, 0.007), render.glow ? render.glow('#ff7a3a') : render.mat('#ff7a3a', { emissive: 1 }));
  for (const m of [ledOff, ledOn]) { m.position.set(...LED); root.add(m); }
  ledOn.visible = false;
  // ---- the new picture's model, when it is in
  const modern = new T.Group(); modern.name = 'interfone-novo'; modern.visible = false; root.add(modern);
  let mode = render.mode === '1998' ? '1998' : 'novo', model = 'nenhum', ringing = false, loading = null;
  function apply() {
    const on = mode === 'novo' && model === 'pronto';
    modern.visible = on; old.visible = !on;
  }
  async function fetchModel() {
    const url = new URL(`../../../assets/${INTERFONE_FILE}.glb`, import.meta.url).href;
    const { GLTFLoader } = await import('../../../vendor/three/GLTFLoader.js');
    const g = await new GLTFLoader().loadAsync(url);
    g.scene.updateMatrixWorld(true);
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
      geo.computeBoundingSphere();
      const map = o.material?.map ?? null;
      if (map) { map.colorSpace = T.NoColorSpace; map.generateMipmaps = true; map.minFilter = T.LinearMipmapLinearFilter; map.magFilter = T.LinearFilter; map.anisotropy = 4; map.needsUpdate = true; }
      const m = new T.Mesh(geo, render.mat('#ffffff', { map }));
      m.name = 'interfone/' + o.name; m.userData.storeModel = true;
      modern.add(m);
    });
    if (!modern.children.length) throw new Error('no mesh');
  }
  const api = {
    root, old, modern,
    /** The solid post (the same in both pictures), in the world's frame. */
    collider: { id: 'liminar-interfone', min: [pos[0] - 0.13, 0, pos[2] - 0.13], max: [pos[0] + 0.13, 1.5, pos[2] + 0.13] },
    /** Where the player aims to answer, and where the chime and the line come from. */
    aimCenter: new T.Vector3(pos[0], pos[1] + BOX.y, pos[2] + FACE_Z),
    speakerPos: [pos[0], pos[1] + BOX.y + 0.06, pos[2] + FACE_Z + 0.02],
    get modelState() { return model; },
    get mode() { return mode; },
    setRinging(on) { ringing = Boolean(on); if (!ringing) ledOn.visible = false; },
    /** t: the game's time in seconds (simT). The lamp: on a quarter of a second, off the rest of 0.6 s. */
    update(t) { if (ringing) ledOn.visible = (t % 0.6) < 0.25; },
    /** '1998' or 'novo'. In the new picture, `loadModel()` brings the file. */
    setMode(m) { mode = m === '1998' ? '1998' : 'novo'; apply(); return mode; },
    /** Fetches the model once (never in the film mode once the models are held). Resolves to the state: 'pronto' | 'falhou' | 'retido'. */
    loadModel() {
      if (model === 'pronto' || model === 'falhou') return Promise.resolve(model);
      loading ??= import('../swap.js').then((m) => {
        if (m.modelsHeld()) { model = 'retido'; loading = null; return model; }
        return fetchModel().then(() => { model = 'pronto'; apply(); return model; }, (e) => { model = 'falhou'; console.info(`modelos: ${INTERFONE_FILE} não carregou (${e?.message ?? e}); o interfone fica com o desenho de antes`); return model; });
      });
      model = model === 'nenhum' ? 'carregando' : model;
      return loading;
    },
    dispose() {
      root.traverse((o) => { if (o.isMesh) o.geometry?.dispose?.(); });
      root.parent?.remove(root);
    },
  };
  apply();
  return api;
}
