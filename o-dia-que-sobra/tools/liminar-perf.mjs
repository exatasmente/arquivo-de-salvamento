// Placeholder of the liminal expansion's check "perf": the part that builds it writes the real one (the design lists what it must prove).
import { standalone, isMain } from './liminar-lib.mjs';
export async function run() { console.log('skip  [perf] not built yet'); return []; }
if (isMain(import.meta.url)) await standalone(run);
