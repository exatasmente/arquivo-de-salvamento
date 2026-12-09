// The shapes of the ordinary life, each a few painted solids made once and drawn instanced (fauna.js): gulls (a body
// and two wings that flap from the shoulder), shore birds on thin legs, fish (a dark back, a pale belly, a dorsal fin
// and a forked tail), flying fish with their long swept fins, dolphins (a body and a fluke that beats), turtles (a
// shell, a head, four flippers), crabs (with claws), chickens, butterflies (a body with antennae under two-lobed
// wings), octopuses (a dome and eight arms, on the shallow bottom), and the small fishing boats of the ports (a hull,
// a fisherman, a mast with a lateen sail).
// Every shape faces -z, its origin where it is pinned (a wing at its shoulder, a fluke at its root).
import { painted, M } from './foes-rig.js';

export function faunaShapes(kit, { low = false } = {}) {
  const T = kit.T, s = (n) => Math.max(3, Math.round(n * (low ? 0.6 : 1)));
  const wing = (span, chord, a, b, tip) => {
    // a gull's wing: broad at the shoulder, a swept, dark-tipped hand
    const g = new T.BufferGeometry(), v = [0, 0, -chord * 0.5, span * 0.5, 0.02, -chord * 0.45, span, 0, chord * 0.05, span * 0.55, 0, chord * 0.4, 0, 0, chord * 0.45];
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    g.setIndex([0, 1, 4, 1, 3, 4, 1, 2, 3, 0, 4, 1, 1, 4, 3, 1, 3, 2]);
    g.computeVertexNormals();
    const ca = [], cb = [], c = new T.Color();
    for (let i = 0; i < 5; i++) { c.set(i === 2 ? tip[0] : a); ca.push(c.r, c.g, c.b); c.set(i === 2 ? tip[1] : b); cb.push(c.r, c.g, c.b); }
    g.setAttribute('colA', new T.Float32BufferAttribute(ca, 3)); g.setAttribute('colB', new T.Float32BufferAttribute(cb, 3));
    return g.toNonIndexed();
  };
  const mirror = (g) => { const h = g.clone(); h.applyMatrix4(new T.Matrix4().makeScale(-1, 1, 1)); const idx = h.attributes.position; for (let i = 0; i < idx.count; i += 3) { for (const k of ['position', 'normal', 'colA', 'colB']) { const a = h.attributes[k]; if (!a) continue; for (let j = 0; j < a.itemSize; j++) { const t = a.array[i * a.itemSize + j]; a.array[i * a.itemSize + j] = a.array[(i + 2) * a.itemSize + j]; a.array[(i + 2) * a.itemSize + j] = t; } } } h.computeVertexNormals(); return h; };
  const gullWingR = wing(0.62, 0.22, '#f4f4f0', '#ffffff', ['#2a2a30', '#3a3a42']);
  return {
    gull: {
      body: painted(kit, [
        [new T.SphereGeometry(0.1, s(8), s(6)).scale(0.8, 0.75, 1.9), '#f2f2ee', '#ffffff'],
        [new T.SphereGeometry(0.065, s(6), 4), '#f2f2ee', '#ffffff', M(T, 0, 0.06, -0.2)],
        [new T.ConeGeometry(0.018, 0.08, 4).rotateX(-Math.PI / 2), '#e8b030', '#ffc840', M(T, 0, 0.05, -0.29)],
        [new T.ConeGeometry(0.05, 0.16, 4).rotateX(Math.PI / 2), '#e0e0dc', '#f0f0ec', M(T, 0, 0, 0.23, 0, 0, 0, 1.4, 0.4, 1)],
        [new T.SphereGeometry(0.012, 4, 3), '#141418', '#141418', M(T, 0.04, 0.08, -0.24)], [new T.SphereGeometry(0.012, 4, 3), '#141418', '#141418', M(T, -0.04, 0.08, -0.24)],
      ]),
      wingR: gullWingR, wingL: mirror(gullWingR),
    },
    shore: {
      body: painted(kit, [
        [new T.SphereGeometry(0.06, s(7), 5).scale(0.85, 0.8, 1.5), '#a88a68', '#c8a47c'],
        [new T.SphereGeometry(0.035, 5, 4), '#a88a68', '#c8a47c', M(T, 0, 0.06, -0.08)],
        [new T.SphereGeometry(0.05, 5, 4).scale(0.8, 0.5, 1.2), '#f4ece0', '#fffaf2', M(T, 0, -0.025, 0)],
        [new T.CylinderGeometry(0.005, 0.008, 0.08, 3).rotateX(-Math.PI / 2 - 0.2), '#2a2420', '#2a2420', M(T, 0, 0.055, -0.13)],
        [new T.CylinderGeometry(0.005, 0.005, 0.1, 3), '#d07a40', '#e88a4a', M(T, 0.018, -0.09, 0.01)], [new T.CylinderGeometry(0.005, 0.005, 0.1, 3), '#d07a40', '#e88a4a', M(T, -0.018, -0.09, 0.01)],
      ]),
    },
    fish: {
      body: painted(kit, [
        [new T.SphereGeometry(0.1, s(7), 4).scale(0.35, 0.6, 1.6), '#5a7a9a', '#7ab0d8'],
        // a pale belly under the dark back
        [new T.SphereGeometry(0.1, s(7), 4).scale(0.3, 0.45, 1.4), '#c8d8e8', '#e0ecf4', M(T, 0, -0.03, 0)],
        // a dorsal fin on the back
        [new T.ConeGeometry(0.05, 0.1, 3).scale(0.3, 1, 1.4), '#3a5a7a', '#4a6a8a', M(T, 0, 0.07, -0.01)],
        // a forked tail: two small fins spread apart
        [new T.ConeGeometry(0.035, 0.09, 3).rotateX(Math.PI / 2).scale(0.25, 1, 1), '#5a7a9a', '#7ab0d8', M(T, 0.03, 0.025, 0.19, 0, 0, -0.5)],
        [new T.ConeGeometry(0.035, 0.09, 3).rotateX(Math.PI / 2).scale(0.25, 1, 1), '#5a7a9a', '#7ab0d8', M(T, -0.03, -0.025, 0.19, 0, 0, 0.5)],
      ]),
    },
    flyfish: {
      body: painted(kit, [[new T.SphereGeometry(0.07, s(7), 4).scale(0.6, 0.6, 2.2), '#3a6a9a', '#5a9ad0'], [new T.SphereGeometry(0.07, s(7), 4).scale(0.5, 0.45, 2.0), '#b8d8e8', '#d0e8f4', M(T, 0, -0.02, 0)], [new T.ConeGeometry(0.05, 0.1, 3).rotateX(Math.PI / 2).scale(0.3, 1, 1), '#3a6a9a', '#5a9ad0', M(T, 0, 0, 0.2)]]),
      // the long pectoral fins, swept back and out like a glider's wings
      fins: painted(kit, [
        [new T.ConeGeometry(0.06, 0.24, 3).rotateX(Math.PI / 2).scale(1.5, 0.2, 1), '#b8d8f0', '#d8f0ff', M(T, 0.14, 0.02, -0.02, 0, 0.55, 0)],
        [new T.ConeGeometry(0.06, 0.24, 3).rotateX(Math.PI / 2).scale(1.5, 0.2, 1), '#b8d8f0', '#d8f0ff', M(T, -0.14, 0.02, -0.02, 0, -0.55, 0)],
      ]),
    },
    dolphin: {
      body: painted(kit, [
        [new T.SphereGeometry(0.28, s(10), s(7)).scale(0.95, 1, 4.2), '#5a6a80', '#6a8ab0'],
        [new T.SphereGeometry(0.2, s(8), 5).scale(0.9, 0.55, 2.4), '#d8dce4', '#eef2f8', M(T, 0, -0.12, -0.1)],
        [new T.CylinderGeometry(0.06, 0.09, 0.4, 4).scale(1, 1, 0.35), '#5a6a80', '#6a8ab0', M(T, 0, -0.08, -1.35, Math.PI / 2, 0, 0)],
        [new T.CylinderGeometry(0.02, 0.14, 0.4, 3).scale(0.3, 1, 1.6), '#4a5a70', '#5a7aa0', M(T, 0, 0.36, 0.1, -0.6, 0, 0)],
        [new T.CylinderGeometry(0.02, 0.1, 0.36, 3).scale(0.3, 1, 1.5), '#4a5a70', '#5a7aa0', M(T, 0.25, -0.12, -0.4, 0, 0, -1.2)], [new T.CylinderGeometry(0.02, 0.1, 0.36, 3).scale(0.3, 1, 1.5), '#4a5a70', '#5a7aa0', M(T, -0.25, -0.12, -0.4, 0, 0, 1.2)],
        [new T.SphereGeometry(0.03, 4, 3), '#141418', '#141418', M(T, 0.17, 0.04, -0.85)], [new T.SphereGeometry(0.03, 4, 3), '#141418', '#141418', M(T, -0.17, 0.04, -0.85)],
      ]),
      tail: painted(kit, [[new T.CylinderGeometry(0.09, 0.14, 0.6, s(6)).rotateX(Math.PI / 2).translate(0, 0, 0.3), '#5a6a80', '#6a8ab0'], [new T.BoxGeometry(0.7, 0.03, 0.22), '#4a5a70', '#5a7aa0', M(T, 0, 0, 0.66)]]),
    },
    turtle: {
      body: painted(kit, [
        [new T.SphereGeometry(0.4, s(10), s(6), 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1.25), '#5a6a3a', '#6e8448'],
        [new T.CylinderGeometry(0.4, 0.38, 0.06, s(10)).scale(1, 1, 1.25), '#c8b888', '#dccc9c', M(T, 0, -0.02, 0)],
        [new T.SphereGeometry(0.12, s(7), 5).scale(1, 0.85, 1.3), '#8a9a5a', '#a2b46a', M(T, 0, 0.02, -0.58)],
      ]),
      flipper: painted(kit, [[new T.BoxGeometry(0.42, 0.03, 0.16).translate(0.21, 0, 0), '#8a9a5a', '#a2b46a']]),
    },
    crab: {
      body: painted(kit, (() => {
        const p = [[new T.SphereGeometry(0.09, s(7), 4).scale(1.3, 0.5, 1), '#d0503a', '#ee6a4a'], [new T.SphereGeometry(0.035, 4, 3), '#d0503a', '#ee6a4a', M(T, 0.12, 0.02, -0.1)], [new T.SphereGeometry(0.035, 4, 3), '#d0503a', '#ee6a4a', M(T, -0.12, 0.02, -0.1)],
          [new T.SphereGeometry(0.012, 4, 3), '#141418', '#141418', M(T, 0.03, 0.06, -0.07)], [new T.SphereGeometry(0.012, 4, 3), '#141418', '#141418', M(T, -0.03, 0.06, -0.07)]];
        for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) p.push([new T.CylinderGeometry(0.008, 0.008, 0.12, 3), '#b8402e', '#d65a40', M(T, sx * 0.13, -0.02, -0.04 + k * 0.05, 0, 0, sx * 1.1)]);
        // the two front claws: a knuckle and a pale pincer pointing forward
        for (const sx of [-1, 1]) {
          p.push([new T.SphereGeometry(0.03, 4, 3), '#d0503a', '#ee6a4a', M(T, sx * 0.1, 0.03, -0.12)]);
          p.push([new T.ConeGeometry(0.015, 0.05, 4).rotateX(-Math.PI / 2), '#e8e0d0', '#f4ecdc', M(T, sx * 0.1, 0.03, -0.17)]);
        }
        return p;
      })()),
    },
    octopus: {
      body: painted(kit, (() => {
        const p = [
          // the mantle: a dome, darker on top, its head under it
          [new T.SphereGeometry(0.22, s(10), s(6), 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.1, 1.15), '#7a4a8a', '#9668a8', M(T, 0, 0.1, 0.05)],
          [new T.SphereGeometry(0.13, s(8), 5).scale(1, 0.8, 1), '#8a5a9a', '#a878b8', M(T, 0, 0.08, -0.08)],
          [new T.SphereGeometry(0.03, 4, 3), '#141418', '#141418', M(T, 0.07, 0.16, -0.2)], [new T.SphereGeometry(0.03, 4, 3), '#141418', '#141418', M(T, -0.07, 0.16, -0.2)],
        ];
        // eight arms: tapering, hanging from the head and splayed out around the base
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const arm = new T.CylinderGeometry(0.015, 0.045, 0.5, 4);
          arm.translate(0, -0.25, 0); // hang down from the origin
          p.push([arm, '#8a5a9a', '#a878b8', M(T, Math.cos(a) * 0.09, 0.08, -0.05 + Math.sin(a) * 0.09, -Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5)]);
        }
        return p;
      })()),
    },
    chicken: {
      body: painted(kit, [
        [new T.SphereGeometry(0.13, s(8), 5).scale(0.85, 0.9, 1.15), '#f2ece0', '#fffaf2'],
        [new T.SphereGeometry(0.07, s(6), 4), '#f2ece0', '#fffaf2', M(T, 0, 0.14, -0.11)],
        [new T.BoxGeometry(0.02, 0.05, 0.07), '#d0302a', '#f04030', M(T, 0, 0.21, -0.11)],
        [new T.ConeGeometry(0.018, 0.05, 4).rotateX(-Math.PI / 2), '#e8b030', '#ffc840', M(T, 0, 0.13, -0.18)],
        [new T.ConeGeometry(0.07, 0.14, 4).rotateX(-0.7), '#e8e0d0', '#f4ecdc', M(T, 0, 0.08, 0.13)],
        [new T.CylinderGeometry(0.008, 0.008, 0.12, 3), '#e8a030', '#ffb840', M(T, 0.04, -0.14, 0)], [new T.CylinderGeometry(0.008, 0.008, 0.12, 3), '#e8a030', '#ffb840', M(T, -0.04, -0.14, 0)],
      ]),
    },
    butterfly: {
      // a thin body with a head and two antennae, between the flapping wings
      body: painted(kit, [
        [new T.CylinderGeometry(0.008, 0.012, 0.09, 4).rotateX(Math.PI / 2), '#3a3230', '#4a4240', M(T, 0, 0.005, 0.01)],
        [new T.SphereGeometry(0.012, 4, 3), '#3a3230', '#4a4240', M(T, 0, 0.005, -0.04)],
        [new T.CylinderGeometry(0.002, 0.002, 0.04, 3), '#3a3230', '#3a3230', M(T, 0.008, 0.02, -0.05, -0.5, 0, -0.4)],
        [new T.CylinderGeometry(0.002, 0.002, 0.04, 3), '#3a3230', '#3a3230', M(T, -0.008, 0.02, -0.05, -0.5, 0, 0.4)],
      ]),
      wingR: painted(kit, [[new T.CircleGeometry(0.05, 6).rotateX(-Math.PI / 2).translate(0.05, 0, -0.01), '#f0a030', '#ffb840'], [new T.CircleGeometry(0.035, 5).rotateX(-Math.PI / 2).translate(0.035, 0, 0.04), '#e07020', '#f88830']]),
      wingL: painted(kit, [[new T.CircleGeometry(0.05, 6).rotateX(-Math.PI / 2).translate(-0.05, 0, -0.01), '#f0a030', '#ffb840'], [new T.CircleGeometry(0.035, 5).rotateX(-Math.PI / 2).translate(-0.035, 0, 0.04), '#e07020', '#f88830']]),
    },
    boat: {
      hull: painted(kit, [
        [new T.SphereGeometry(1, s(10), 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(0.9, 0.55, 2.6), '#8a5a3a', '#a06a44'],
        [new T.CylinderGeometry(0.9, 0.9, 0.1, s(10), 1).scale(1, 1, 2.9), '#c89a68', '#dcb07a', M(T, 0, 0.02, 0)],
        [new T.BoxGeometry(1.85, 0.12, 0.12), '#5a3a2a', '#6a4632', M(T, 0, 0.12, -1.6)],
        [new T.CylinderGeometry(0.04, 0.05, 3.4, 5).translate(0, 1.7, 0), '#8a6a4a', '#a07a54', M(T, 0, 0, -0.7)],
        // the fisherman: a straw hat, a shirt, a net in a heap
        [new T.CylinderGeometry(0.16, 0.2, 0.62, 6).translate(0, 0.31, 0), '#3f6aa8', '#4a7ac0', M(T, 0.1, 0.05, 1.1)],
        [new T.SphereGeometry(0.13, 6, 5), '#c99470', '#e4b48e', M(T, 0.1, 0.78, 1.1)],
        [new T.ConeGeometry(0.3, 0.14, 8), '#e8cc84', '#f4dc98', M(T, 0.1, 0.92, 1.1)],
        [new T.SphereGeometry(0.4, 6, 4).scale(1, 0.35, 1), '#6a7a5a', '#7a8c66', M(T, -0.2, 0.12, 0.2)],
      ]),
      sail: painted(kit, [[(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([0, 3.3, -0.7, 0, 0.5, -1.9, 0, 0.6, 1.4], 3)); g.setIndex([0, 1, 2, 0, 2, 1]); g.computeVertexNormals(); return g; })(), '#e8d8b8', '#f6ecd6']]),
    },
  };
}
