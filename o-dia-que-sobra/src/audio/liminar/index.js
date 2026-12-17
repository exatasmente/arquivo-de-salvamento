// The liminal expansion's sounds, merged: one import in ../index.js. Each file is owned by one part (substituto, promotores, voz, posto, corredor).
import * as SUB from './liminar-substituto.js';
import * as PRO from './liminar-promotores.js';
import * as VOZ from './liminar-voz.js';
import * as POS from './liminar-posto.js';
import * as COR from './liminar-corredor.js';
const mods = [['SUBSTITUTO', SUB], ['PROMOTORES', PRO], ['VOZ', VOZ], ['POSTO', POS], ['CORREDOR', COR]];
const pick = (suffix) => Object.assign({}, ...mods.map(([k, m]) => m[`${k}_${suffix}`] || {}));
export const LIMINAR_ONESHOTS = pick('ONESHOTS');
export const LIMINAR_LOOPS = pick('LOOPS');
export const LIMINAR_TRIM = pick('TRIM');
export const LIMINAR_WET = pick('WET');
export const LIMINAR_NAMES = [...Object.keys(LIMINAR_ONESHOTS), ...Object.keys(LIMINAR_LOOPS)];
