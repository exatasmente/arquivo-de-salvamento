// The headless Chrome that the games' tests and tools launch, in one place:
//
//   - on the machine's GPU when it has one: drawing WebGL on the CPU (SwiftShader) is many times slower and
//     takes the whole CPU, so a few tests at once starve each other until their pages time out;
//   - in a queue shared by every test and tool on the machine: at most BROWSER_SLOTS browsers are open at a
//     time, and the next one waits for a slot instead of piling on.
//
//   import { launch } from '../../tools/browser.mjs';
//   const browser = await launch(chromium, { args: ['--mute-audio'] });   // the same options as chromium.launch
//   await browser.close();                                                // frees the slot
//
// The options pass through to chromium.launch, except the GL flags (--use-gl, --use-angle,
// --enable-unsafe-swiftshader, --ignore-gpu-blocklist, --enable-gpu), which this file sets.
//
// Environment:
//   CHROME          the executable (default /usr/bin/google-chrome)
//   BROWSER_GL      gpu | cpu (default: gpu when the machine has a render node, /dev/dri/renderD128)
//   BROWSER_SLOTS   how many browsers at once on the machine (default 2; 0 turns the queue off)
//   BROWSER_WAIT    seconds to wait for a slot before going anyway, with a warning (default 1800)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const GL_FLAG = /^--(use-gl|use-angle|enable-unsafe-swiftshader|ignore-gpu-blocklist|enable-gpu)(=|$)/;
const GPU = ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--enable-gpu'];
const CPU = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const DIR = path.join(os.tmpdir(), 'browser-test-slots');

/** gpu or cpu, from BROWSER_GL or from whether the machine has a render node. */
export function glMode() {
  const want = process.env.BROWSER_GL;
  if (want === 'gpu' || want === 'cpu') return want;
  try { fs.accessSync('/dev/dri/renderD128', fs.constants.R_OK | fs.constants.W_OK); return 'gpu'; } catch { return 'cpu'; }
}

/** The GL flags of a mode. */
export const glArgs = (mode = glMode()) => (mode === 'gpu' ? GPU : CPU);

const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

/** Takes one of the machine's slots (a file holding this process's id); a slot whose process is gone is taken over. */
async function takeSlot() {
  const slots = Number(process.env.BROWSER_SLOTS ?? 2);
  if (!(slots > 0)) return () => {};
  fs.mkdirSync(DIR, { recursive: true });
  const until = Date.now() + Number(process.env.BROWSER_WAIT ?? 1800) * 1000;
  let said = false;
  for (;;) {
    for (let i = 0; i < slots; i++) {
      const file = path.join(DIR, `slot-${i}`);
      try {
        fs.writeFileSync(file, String(process.pid), { flag: 'wx' });
        let freed = false;
        const free = () => { if (freed) return; freed = true; try { if (fs.readFileSync(file, 'utf8') === String(process.pid)) fs.unlinkSync(file); } catch {} };
        process.once('exit', free);
        return free;
      } catch (e) {
        if (e.code !== 'EEXIST') throw e;
        const pid = Number(fs.readFileSync(file, 'utf8').trim());
        if (!pid || !alive(pid)) { try { fs.unlinkSync(file); } catch {} i--; }
      }
    }
    if (Date.now() > until) { console.warn('browser.mjs: no free slot after BROWSER_WAIT; going anyway'); return () => {}; }
    if (!said) { said = true; console.log(`browser.mjs: waiting for a browser slot (${slots} in use on this machine)`); }
    await new Promise((r) => setTimeout(r, 500));
  }
}

/** chromium.launch on the GPU (or the CPU) and in the machine's queue; closing the browser frees its slot. */
export async function launch(chromium, options = {}) {
  const free = await takeSlot();
  try {
    const args = [...(options.args ?? []).filter((a) => !GL_FLAG.test(a)), ...glArgs()];
    const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, ...options, args });
    const close = browser.close.bind(browser);
    browser.close = async (...a) => { try { return await close(...a); } finally { free(); } };
    browser.on('disconnected', free);
    return browser;
  } catch (err) {
    free();
    throw err;
  }
}
