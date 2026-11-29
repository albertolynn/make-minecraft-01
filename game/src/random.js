// Seeded randomness. The same seed always builds the same archipelago, so every run
// and every screenshot query is reproducible.

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A stable 0..1 hash of a lattice point, used for face tint and growth variety.
export function hash3(x, y, z, seed = 0) {
  let h = (seed >>> 0) ^ Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;

// Smooth value noise over an endless lattice. Two octaves make soft hills.
export function makeNoise2D(seed) {
  const value = (ix, iz) => hash3(ix, 0, iz, seed);
  return function noise(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = smooth(x - ix);
    const fz = smooth(z - iz);
    const a = lerp(value(ix, iz), value(ix + 1, iz), fx);
    const b = lerp(value(ix, iz + 1), value(ix + 1, iz + 1), fx);
    return lerp(a, b, fz);
  };
}

export function fbm2D(noise, x, z) {
  return noise(x, z) * 0.68 + noise(x * 2.03 + 17, z * 2.03 + 9) * 0.32;
}
