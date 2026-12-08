// A probe of the sea's events without a browser: for a seed, it lists the slots around the sea's clock now, and for
// each event its place, when it lives, what it offers and what resolving it would spend or grant.
//
//   node tools/world-events.mjs [seed] [--n <slots>]
import { useSea } from '../src/world/island.js';
import * as events from '../src/world/events.js';
import { createIsland } from '../src/world/rules.js';

const args = process.argv.slice(2);
const seedStr = args.find((a) => !a.startsWith('--')) ?? 'abcdefgh';
const N = args.includes('--n') ? Number(args[args.indexOf('--n') + 1]) || 14 : 14;

const sea = createIsland(seedStr);
useSea(sea.seed);
events.upgrade(sea);
const t = Math.floor(Date.now() / 1000);
const now = events.slotN(t);

console.log(`seed ${seedStr} (${sea.seed}), sea clock now ${t} (slot e${now})`);
for (let n = now - 2; n <= now + N; n++) {
  const sl = events.slotOf(sea.seed, n);
  if (!sl) continue;
  const t0 = n * events.EVENT_EVERY, t1 = t0 + events.EVENT_LIFE;
  const ev = events.eventById(sea, events.slotId(n), Math.max(t, t0 + 10));
  const k = events.EVENT_KINDS[sl.kind];
  const win = t >= t0 && t < t1 ? `LIVE NOW (+${Math.round((t1 - t) / 60)}m left)` : t < t0 ? `in ${Math.round((t0 - t) / 60)}m` : 'passed';
  console.log(`  e${n}  ${sl.kind.padEnd(8)} at (${String(sl.x).padStart(6)}, ${String(sl.z).padStart(6)})  ${win}`);
  console.log(`        "${k.name}", reach ${k.reach} m, act ${k.act}, coins ${k.coins.join('..')}${k.cost ? `, cost ${JSON.stringify(k.cost)}` : ''}${k.items ? `, items ${JSON.stringify(k.items)}` : ''}`);
}
console.log(`(one event every ${events.EVENT_EVERY}s, life ${events.EVENT_LIFE}s; EVENT_MEET ${events.EVENT_MEET}m, sight ${events.EVENT_SIGHT}m)`);
