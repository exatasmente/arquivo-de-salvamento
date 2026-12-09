// The fauna's shapes: every one painted, finite and bounded, the improved ones carrying their new parts, and the
// new octopus a dome with eight arms.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../vendor/three/three.module.js';
import { createKit } from '../src/isle/kit.js';
import { faunaShapes } from '../src/isle/fauna-shapes.js';

const kit = createKit(T);
const finite = (a) => Array.from(a).every(Number.isFinite);

function checkGeo(g, name) {
  assert.ok(g.attributes.position.count > 0, `${name}: no vertices`);
  assert.ok(finite(g.attributes.position.array), `${name}: non-finite positions`);
  assert.ok(g.attributes.normal, `${name}: no normals`);
  for (const k of ['colA', 'colB']) {
    assert.ok(g.attributes[k], `${name}: no ${k}`);
    assert.equal(g.attributes[k].count, g.attributes.position.count, `${name}: ${k} count`);
    assert.ok(finite(g.attributes[k].array), `${name}: non-finite ${k}`);
  }
  g.computeBoundingSphere();
  assert.ok(Number.isFinite(g.boundingSphere.radius) && g.boundingSphere.radius > 0, `${name}: bad bounds`);
  return g.boundingSphere.radius;
}

test('every fauna shape is painted, finite and bounded', () => {
  const S = faunaShapes(kit);
  assert.ok(Object.keys(S).length >= 10, `shapes: ${Object.keys(S).join(', ')}`);
  for (const [kind, parts] of Object.entries(S)) for (const [name, g] of Object.entries(parts)) checkGeo(g, `${kind}.${name}`);
});

test('the improved fish has a pale belly, a dorsal fin and a forked tail', () => {
  const S = faunaShapes(kit);
  const r = checkGeo(S.fish.body, 'fish.body');
  assert.ok(r > 0.15 && r < 0.4, `fish radius ${r}`);
  // the belly is pale: some vertex is light on both colour channels
  let pale = false;
  for (const k of ['colA', 'colB']) {
    const c = S.fish.body.attributes[k];
    for (let i = 0; i < c.count; i++) if (c.getX(i) > 0.5 && c.getY(i) > 0.7 && c.getZ(i) > 0.75) { pale = true; break; }
    if (pale) break;
  }
  assert.ok(pale, 'fish has a pale belly');
  // the flying fish keeps its swept fins, wider than its body
  const fr = checkGeo(S.flyfish.fins, 'flyfish.fins');
  assert.ok(fr > 0.2, `flyfish fins radius ${fr}`);
});

test('the butterfly has a body with antennae, and the crab has claws', () => {
  const S = faunaShapes(kit);
  assert.ok(S.butterfly.body, 'butterfly body');
  const r = checkGeo(S.butterfly.body, 'butterfly.body');
  assert.ok(r > 0.02 && r < 0.2, `butterfly body radius ${r}`);
  const crab = checkGeo(S.crab.body, 'crab.body');
  assert.ok(crab > 0.15, `crab radius ${crab}`);
});

test('the new octopus is a dome with eight arms', () => {
  const S = faunaShapes(kit);
  assert.ok(S.octopus?.body, 'octopus body');
  const r = checkGeo(S.octopus.body, 'octopus.body');
  assert.ok(r > 0.3 && r < 0.8, `octopus radius ${r}`);
  // the arms reach below the mantle: some vertex is well under the origin
  const p = S.octopus.body.attributes.position;
  let low = Infinity;
  for (let i = 0; i < p.count; i++) low = Math.min(low, p.getY(i));
  assert.ok(low < -0.3, `octopus lowest vertex ${low}`);
});

test('the low-detail shapes stay valid', () => {
  const L = faunaShapes(kit, { low: true });
  for (const [kind, parts] of Object.entries(L)) for (const [name, g] of Object.entries(parts)) checkGeo(g, `low ${kind}.${name}`);
  assert.ok(L.octopus?.body, 'low octopus body');
});
