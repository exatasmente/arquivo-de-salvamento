// Whole-number hashing: the only source of chance in the buildings. Math.imul and shifts give the same 32 bits in
// every JavaScript engine, so the same cells and seed dress the same way on a phone, a computer and the server.

/** FNV-1a of a string: 32 bits. */
export function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Mixes 32-bit words into one (a murmur3 finaliser after each). */
export function mix(...words) {
  let h = 0x9e3779b9;
  for (const w of words) {
    h ^= w >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

/** The seed as 32 bits: a number as it is, a word by FNV-1a. */
export const seedOf = (seed) => (typeof seed === 'number' ? seed >>> 0 : fnv(String(seed ?? '')));

/** A hash of a key under a seed (and an optional salt). */
export const hashKey = (key, seed, salt = 0) => mix(fnv(key), seed, salt);

/** A float in [0, 1) from a key, for drawing only (never for a decision the rules keep). */
export const unit = (key, seed, salt = 0) => hashKey(key, seed, salt) / 4294967296;
