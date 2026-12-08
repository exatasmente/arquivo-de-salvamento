// The dungeons, measured: lists every dungeon a sea rolls (kind → flavor, how many rooms, how far it reaches, its area
// and its piece budget), so the islands' budget can be checked without opening the game. The drawings themselves need a
// canvas (the places' glows and torches), so the full geometry is judged in the browser, not here. Run from the game
// folder:
//   node tools/world-sites-dungeon.mjs [--sea <seed>] [--kind cave|ruin|wreck|mine]
import { useSea, islands } from '../src/world/island.js';
import { sitesOf } from '../src/world/explore.js';
import { dungeonOf } from '../src/isle/sites-dungeon.js';

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const seed = arg('--sea') ?? 'abcdefgh';
const kind = arg('--kind');

useSea(seed);
const list = islands().flatMap((i) => sitesOf(i.id)).map((s) => ({ s, d: dungeonOf(s) })).filter((x) => x.d).sort((a, b) => a.s.id.localeCompare(b.s.id));
const want = kind ? list.filter((x) => x.s.kind === kind) : list;

console.log(`sea ${seed}: ${list.length} dungeons (${islands().length} lands)`);
for (const { s, d } of want) {
  const rooms = d.rooms.map((r, i) => (i === 0 ? 'depth' : r.kind)).join(' → ');
  console.log(`  ${s.id}  ${s.kind.padEnd(7)} ${d.flavor.padEnd(7)} r ${String(s.r).padStart(2)} tier ${s.tier}  n ${d.n}  D ${d.D}  rooms [${rooms}]  area ${d.area} m²  pieces ~${d.pieces}  clearR ~${Math.min(44, d.entrance.z + 2)}  ${s.name}`);
}
