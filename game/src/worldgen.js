// Seeded generation of the archipelago: one broad main island of moss, loam and slate,
// and four small drift islands that hold the six sun shards.

import { AIR, MOSS, LOAM, SLATE, SUNWOOD, SUNLEAF } from './blocks.js';
import { mulberry32, makeNoise2D, fbm2D } from './random.js';

const key = (x, y, z) => `${x},${y},${z}`;

const ISLAND_DEFS = [
  { bx: 0, by: 21, bz: -19, size: 3, phase: 0.4, tree: [-2, -2], shards: [[-1, 1], [2, 2]] },
  { bx: 19, by: 23, bz: 4, size: 3, phase: 2.1, tree: [2, 2], shards: [[-2, -2]] },
  { bx: 15, by: 20, bz: 15, size: 2, phase: 3.7, tree: null, shards: [[-1, -1], [1, 1]] },
  { bx: -18, by: 22, bz: 8, size: 3, phase: 5.2, tree: [-2, 2], shards: [[2, -2]] },
];

function putTree(cells, x, baseY, z, height, leavesId) {
  for (let i = 0; i < height; i++) cells.set(key(x, baseY + i, z), SUNWOOD);
  const top = baseY + height - 1;
  for (let dy = 0; dy <= 1; dy++) {
    const radius = dy === 0 ? 2 : 1;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (dx === 0 && dz === 0) continue;
        if (Math.abs(dx) === radius && Math.abs(dz) === radius && radius === 2) continue;
        const spot = key(x + dx, top + dy, z + dz);
        if (!cells.has(spot)) cells.set(spot, leavesId);
      }
    }
  }
  if (!cells.has(key(x, top + 2, z))) cells.set(key(x, top + 2, z), leavesId);
}

export function generateWorld(seed) {
  const rng = mulberry32(seed ^ 0x51ed270b);
  const noise = makeNoise2D(seed ^ 0x2c1b3c6d);
  const main = new Map();
  const ground = new Map();

  const insideMain = (x, z) => {
    const ax = Math.abs(x);
    const az = Math.abs(z);
    if (ax > 14 || az > 14) return false;
    const cx = Math.max(0, ax - 9.5);
    const cz = Math.max(0, az - 9.5);
    const wobble = (fbm2D(noise, x * 0.27 + 31, z * 0.27 + 13) - 0.5) * 1.8;
    return Math.hypot(cx, cz) + wobble <= 4.6;
  };

  for (let x = -14; x <= 14; x++) {
    for (let z = -14; z <= 14; z++) {
      if (!insideMain(x, z)) continue;
      const hill = fbm2D(noise, x * 0.17 + 4, z * 0.17 + 8) - 0.5;
      const top = 15 + Math.round(hill * 4.2 + (noise(x * 0.42 + 9, z * 0.42 + 2) - 0.5) * 1.2);
      const radius = Math.hypot(x, z) / 14;
      const bottom = Math.round(4 + (1 - radius) * 4.5 + (fbm2D(noise, x * 0.34 + 5, z * 0.34 + 2) - 0.4) * 3);
      for (let y = Math.min(bottom, top - 1); y <= top; y++) {
        const id = y === top ? MOSS : y > top - 3 ? LOAM : SLATE;
        main.set(key(x, y, z), id);
      }
      ground.set(`${x},${z}`, top);
    }
  }

  // Trees on the main island, kept away from the spawn clearing.
  const planted = [];
  for (let attempt = 0; attempt < 40 && planted.length < 5; attempt++) {
    const angle = rng() * Math.PI * 2;
    const radius = 5.5 + rng() * 5.5;
    const x = Math.round(Math.cos(angle) * radius);
    const z = Math.round(Math.sin(angle) * radius);
    const top = ground.get(`${x},${z}`);
    if (top === undefined) continue;
    if (planted.some((tree) => Math.hypot(tree.x - x, tree.z - z) < 4.2)) continue;
    const height = 4 + Math.floor(rng() * 3);
    putTree(main, x, top + 1, z, height, SUNLEAF);
    planted.push({ x, z, height });
  }

  const spawnTop = ground.get('0,0') ?? 15;
  const spawn = { x: 0.5, y: spawnTop + 1, z: 0.5 };

  const islands = [];
  const shards = [];

  ISLAND_DEFS.forEach((def, index) => {
    const cells = new Map();
    const size = def.size;
    for (let lx = -size; lx <= size; lx++) {
      for (let lz = -size; lz <= size; lz++) {
        if (Math.abs(lx) === size && Math.abs(lz) === size) continue;
        if (hashEdge(noise, lx, lz, index) > 0.94) continue;
        const radius = Math.max(Math.abs(lx), Math.abs(lz)) / size;
        const bottom = -2 - Math.round((fbm2D(noise, lx * 0.7 + 14 + index * 9, lz * 0.7 + 7) - 0.35) * 3 + (1 - radius) * 1.6);
        for (let y = bottom; y <= 0; y++) {
          const id = y === 0 ? MOSS : y >= -2 ? LOAM : SLATE;
          cells.set(key(lx, y, lz), id);
        }
      }
    }
    if (def.tree) {
      putTree(cells, def.tree[0], 1, def.tree[1], 3, SUNLEAF);
    }
    const island = {
      index,
      size,
      baseOX: def.bx,
      baseOY: def.by,
      baseOZ: def.bz,
      ox: def.bx,
      oy: def.by,
      oz: def.bz,
      phase: def.phase,
      cells,
      faces: [],
      dirty: true,
    };
    islands.push(island);
    for (const [x, z] of def.shards) {
      shards.push({
        island: index,
        lx: x + 0.5,
        ly: 1.35,
        lz: z + 0.5,
        phase: rng() * Math.PI * 2,
        collected: false,
      });
    }
  });

  return { main, islands, shards, spawn };
}

// A little edge erosion on the drift islands so their rims look weathered.
function hashEdge(noise, lx, lz, index) {
  return noise(lx * 0.9 + index * 4.7, lz * 0.9 + index * 2.3);
}
