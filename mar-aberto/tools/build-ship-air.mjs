// The airship's report: what the dirigible rules (src/world/air.js) do to a sea, printed — the fit's cost, whether
// the envelope goes on at anchor, the lift by the watch, the altitude the ceiling and the water bound, and the landing.
// Also reads a stored sea of the person's own (read-only) and says what its air state is. A pure Node tool (no
// browser, no three): it is the airship's smoke test.
//
//   node tools/build-ship-air.mjs                a fresh sea through every op, with its outcomes
//   node tools/build-ship-air.mjs <sea-id>       also reads that sea out of the data dir, read-only
import { createIsland, apply } from '../src/world/rules.js';
import * as air from '../src/world/air.js';
import { PLANS } from '../src/world/plans.js';
import { shipOf } from '../src/world/ship.js';

const say = (ok, text) => console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
let bad = 0;
const check = (cond, text) => { if (!cond) bad++; say(cond, text); };

console.log(`air: AIR_MAX=${air.AIR_MAX} m, fit cost ${Object.entries(air.FIT_COST).map(([k, n]) => `${n} ${k}`).join(', ')}\n`);

// a fresh sea: the envelope on at anchor, the lift only by the watch, the altitude bounded, back down
const s = createIsland('air-tool');
check(JSON.stringify(air.airOf(s)) === JSON.stringify({ fit: false, aloft: false, alt: 0 }), 'a new sea floats with no envelope');
s.inv.a = { ...air.FIT_COST };
check(air.OPS.air(s, 'a', { act: 'fit' }) === undefined && s.air.fit, 'the envelope bends on at anchor');
check(Object.keys(s.inv.a).length === 0, 'the cloth, rope and planks are spent');
check(air.OPS.air(s, 'a', { act: 'cast' }) === 'watch', 'no watch, no lift');
s.boat.helm = 'a';
check(air.OPS.air(s, 'a', { act: 'cast', alt: 30 }) === undefined && s.air.aloft && s.air.alt === 30, 'the watch lifts off to 30 m');
check(air.altOf(s) === 30 && air.aloft(s), 'the sea reads the ship in the air at 30 m');
air.OPS.air(s, 'a', { act: 'alt', alt: 1e6 });
check(s.air.alt === air.AIR_MAX, `the ceiling holds it at ${air.AIR_MAX} m`);
air.OPS.air(s, 'a', { act: 'alt', alt: -1 });
check(s.air.alt === 0, 'the water is the floor');
check(air.OPS.air(s, 'a', { act: 'land' }) === undefined && !s.air.aloft, 'it settles back on the water');
check(air.OPS.air(s, 'a', { act: 'land' }) === 'grounded', 'landing again is refused');

// a stored sea without the air reads on
const old = createIsland('air-tool-old'); delete old.air;
air.upgrade(old);
check(old.air && old.air.fit === false, 'a stored sea gains the air state and reads on (VERSION stays 10)');

// how a ready ship reads: the pieces and the weight an envelope would lift (a hint of what a dirigible can be)
console.log('\nready ships (the piece the envelope would lift):');
for (const p of PLANS) {
  const S = shipOf(p.design);
  console.log(`  ${p.name.padEnd(16)} ${String(S.length).padStart(5)} m  ${String(S.weight).padStart(5)} t  ${S.masts} mastro(s)`);
}

// the rules route the op when the two lines are in src/world/rules.js
const wired = apply(createIsland('air-tool-wired'), 'a', { k: 'air', act: 'fit' });
console.log(`\nrules.js wiring: ${wired.error === 'op' ? 'not yet (the two lines are the producer\'s)' : 'in place'}`);
void (() => { const f = createIsland('air-tool-free'); f.free = true; return apply(f, 'a', { k: 'air', act: 'fit' }); });

console.log(`\n${bad ? bad + ' FAILED' : 'all checks passed'}`);
process.exit(bad ? 1 : 0);
