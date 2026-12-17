// What the liminal expansion's reels share (the film mode only): the data files of the expansion, read once by film.js, and the pieces' world.
// The reels play in the cutscenes' posto (stagecraft.js), not in the game's world: `pieceWorld` gives the scene builders of the pieces
// (scenes/liminar/*.js, models/liminar/*.js) the few things they ask a world for (the group, the shared lists, `aimBox`, `car`), and an
// attach for them to hang their parts on, exactly as the game does it. No clock and no Math.random in here.
import { createAttach } from '../scenes/liminar/attach.js';
import { buildCar } from '../models/car.js';

/** data/liminar/<name>.pt-BR.json, filled by `loadLiminarData` (the same files the game reads). */
export const DATA = {};
export async function loadLiminarData() {
  for (const n of ['promotores', 'voz', 'espacos-a', 'espacos-b', 'espacos-c', 'substituto']) {
    if (DATA[n]) continue;
    try { const res = await fetch(new URL(`../../data/liminar/${n}.pt-BR.json`, import.meta.url)); if (res.ok) DATA[n] = await res.json(); } catch { /* the reel falls back on the pieces' own defaults */ }
  }
  return DATA;
}

/** { world, attach, hub } for the builders of the pieces, on the stage's world `W` (stagecraft.js createWorld). */
export function pieceWorld(W, r) {
  const T = r.THREE, posto = W.posto, box = new T.Box3();
  const world = {
    r, posto, group: W.group, colliders: posto.colliders || [], lights: posto.lights || [], interactables: posto.interactables || [], anchors: W.anchors,
    interactable: (id) => world.interactables.find((i) => i.id === id) || null,
    aimBox(id, grow = 0.08) {
      const it = world.interactable(id); if (!it?.object3D) return null;
      it.object3D.updateWorldMatrix(true, false); box.setFromObject(it.object3D);
      return box.clone().expandByScalar(grow);
    },
    car: (seed, extra = {}) => buildCar(r, { seed, ...extra }),
  };
  const attach = createAttach(world, r);
  return { world, attach, hub: { attach, data: DATA } };
}

/** Waits for `p` for at most `ms` (a file that does not come in leaves the reel with the pieces' own drawings: the frames stay a function of time either way). */
export const within = (p, ms = 20000) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((res) => setTimeout(res, ms))]);
