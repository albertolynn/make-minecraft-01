// The live world: blocks, the four drifting isles, sunseed growth, shard pickup,
// voxel raycasting and the face list the software renderer consumes.

import { AIR, MOSS, SUNSEED, SUNWOOD, SUNLEAF, BLOCKS, isOpaque, isSolid } from './blocks.js';
import { hash3 } from './random.js';
import { generateWorld } from './worldgen.js';

const key = (x, y, z) => `${x},${y},${z}`;

const FACE_DEFS = [
  { n: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [1, 0, 0], corners: [[1, 0, 0], [1, 0, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [-1, 0, 0], corners: [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], corners: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]] },
];

function addFace(out, block, faceIndex, x, y, z, ox, oy, oz, minX, minY, minZ, maxX, maxY, maxZ, seed) {
  const def = FACE_DEFS[faceIndex];
  const jitter = 0.91 + hash3(x, y, z, seed + faceIndex * 31) * 0.17;
  const base = block.faceColors[faceIndex];
  const corners = [];
  let cx = 0;
  let cy = 0;
  let cz = 0;
  for (const corner of def.corners) {
    const px = x + (corner[0] ? maxX : minX) + ox;
    const py = y + (corner[1] ? maxY : minY) + oy;
    const pz = z + (corner[2] ? maxZ : minZ) + oz;
    corners.push(px, py, pz);
    cx += px;
    cy += py;
    cz += pz;
  }
  out.push({
    c: corners,
    cx: cx / 4,
    cy: cy / 4,
    cz: cz / 4,
    nx: def.n[0],
    ny: def.n[1],
    nz: def.n[2],
    col: [base[0] * jitter, base[1] * jitter, base[2] * jitter],
    jit: Math.min(3, Math.floor((jitter - 0.91) / 0.17 * 4)),
    blockId: block.id,
    faceIndex,
    emissive: block.emissive,
  });
}

// Build the visible faces of one grid. `lookup` answers only inside that grid, so the
// main island and each drift isle mesh independently.
export function buildFaces(cells, lookup, ox, oy, oz, seed) {
  const out = [];
  for (const [cellKey, id] of cells) {
    const block = BLOCKS[id];
    if (block === undefined || id === AIR) continue;
    const parts = cellKey.split(',');
    const x = Number(parts[0]);
    const y = Number(parts[1]);
    const z = Number(parts[2]);
    if (block.plant) {
      for (let f = 0; f < 6; f++) {
        addFace(out, block, f, x, y, z, ox, oy, oz, 0.3, 0, 0.3, 0.7, 0.72, 0.7, seed);
      }
      continue;
    }
    for (let f = 0; f < 6; f++) {
      const n = FACE_DEFS[f].n;
      if (isOpaque(lookup(x + n[0], y + n[1], z + n[2]))) continue;
      addFace(out, block, f, x, y, z, ox, oy, oz, 0, 0, 0, 1, 1, 1, seed);
    }
  }
  return out;
}

export class World {
  constructor(seed) {
    const data = generateWorld(seed);
    this.seed = seed;
    this.main = data.main;
    this.islands = data.islands;
    this.shards = data.shards;
    this.spawn = data.spawn;
    this.time = 0;
    this.events = [];
    this.growths = [];
    this.mainFaces = [];
    this.mainDirty = true;
    for (const island of this.islands) {
      island.dirty = true;
      island.faces = [];
    }
    this.drift();
  }

  getBlock(x, y, z) {
    const main = this.main.get(key(x, y, z));
    if (main !== undefined) return main;
    for (const island of this.islands) {
      const lx = x - island.ox;
      const ly = y - island.oy;
      const lz = z - island.oz;
      if (Math.abs(lx) > island.size + 1 || Math.abs(lz) > island.size + 1 || ly > 3 || ly < -7) continue;
      const id = island.cells.get(key(lx, ly, lz));
      if (id !== undefined) return id;
    }
    return AIR;
  }

  isSolid(x, y, z) {
    return isSolid(this.getBlock(x, y, z));
  }

  setBlock(x, y, z, id) {
    if (this.main.has(key(x, y, z)) || !this.insideIsland(x, y, z)) {
      if (id === AIR) this.main.delete(key(x, y, z));
      else this.main.set(key(x, y, z), id);
      this.mainDirty = true;
      return;
    }
    for (const island of this.islands) {
      const lx = x - island.ox;
      const ly = y - island.oy;
      const lz = z - island.oz;
      if (Math.abs(lx) <= island.size + 1 && Math.abs(lz) <= island.size + 1 && ly <= 3 && ly >= -7) {
        const local = key(lx, ly, lz);
        if (id === AIR) island.cells.delete(local);
        else island.cells.set(local, id);
        island.dirty = true;
        return;
      }
    }
  }

  insideIsland(x, y, z) {
    for (const island of this.islands) {
      if (Math.abs(x - island.ox) <= island.size + 1 && Math.abs(z - island.oz) <= island.size + 1 && y - island.oy <= 3 && y - island.oy >= -7) return true;
    }
    return false;
  }

  breakBlock(x, y, z) {
    const mainKey = key(x, y, z);
    const main = this.main.get(mainKey);
    if (main !== undefined && main !== AIR) {
      this.main.delete(mainKey);
      this.mainDirty = true;
      return main;
    }
    for (const island of this.islands) {
      const lx = x - island.ox;
      const ly = y - island.oy;
      const lz = z - island.oz;
      if (Math.abs(lx) > island.size + 1 || Math.abs(lz) > island.size + 1) continue;
      const local = key(lx, ly, lz);
      const id = island.cells.get(local);
      if (id !== undefined && id !== AIR) {
        island.cells.delete(local);
        island.dirty = true;
        return id;
      }
    }
    return AIR;
  }

  drift() {
    for (const island of this.islands) {
      const ox = island.baseOX + Math.round(Math.sin(this.time * 0.16 + island.phase) * 2.2);
      const oy = island.baseOY + Math.round(Math.sin(this.time * 0.21 + island.phase * 0.6));
      const oz = island.baseOZ + Math.round(Math.cos(this.time * 0.13 + island.phase * 1.7) * 2.2);
      if (ox !== island.ox || oy !== island.oy || oz !== island.oz) {
        island.ox = ox;
        island.oy = oy;
        island.oz = oz;
        island.dirty = true;
      }
    }
  }

  update(dt) {
    this.time += dt;
    this.drift();
    this.updateGrowth(dt);
  }

  plantSeed(x, y, z) {
    if (this.getBlock(x, y - 1, z) !== MOSS) return false;
    if (this.getBlock(x, y, z) !== AIR || this.insideIsland(x, y, z)) return false;
    this.setBlock(x, y, z, SUNSEED);
    const height = 6 + Math.floor(hash3(x, 0, z, this.seed ^ 0x77) * 3);
    this.growths.push({ x, y, z, height, stage: 0, timer: 0, done: false });
    return true;
  }

  updateGrowth(dt) {
    for (const growth of this.growths) {
      if (growth.done) continue;
      growth.timer += dt;
      if (growth.timer < 1) continue;
      growth.timer -= 1;
      const cellY = growth.y + growth.stage;
      if (this.getBlock(growth.x, cellY, growth.z) !== SUNSEED) {
        growth.done = true;
        continue;
      }
      growth.stage += 1;
      this.setBlock(growth.x, cellY, growth.z, SUNWOOD);
      if (growth.stage < growth.height) {
        if (this.getBlock(growth.x, cellY + 1, growth.z) === AIR) {
          this.setBlock(growth.x, cellY + 1, growth.z, SUNSEED);
        }
        this.events.push({ type: 'grow', x: growth.x, y: cellY + 1, z: growth.z });
      } else {
        this.bloom(growth, cellY);
      }
    }
  }

  bloom(growth, topY) {
    this.setBlock(growth.x, topY, growth.z, SUNWOOD);
    for (let dy = 0; dy <= 1; dy++) {
      const radius = dy === 0 ? 2 : 1;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (dx === 0 && dz === 0 && dy === 0) continue;
          if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
          const x = growth.x + dx;
          const y = topY + dy;
          const z = growth.z + dz;
          const current = this.getBlock(x, y, z);
          if (current === AIR || current === SUNSEED) this.setBlock(x, y, z, SUNLEAF);
        }
      }
    }
    if (this.getBlock(growth.x, topY + 2, growth.z) === AIR) this.setBlock(growth.x, topY + 2, growth.z, SUNLEAF);
    growth.done = true;
    this.events.push({ type: 'bloom', x: growth.x, y: topY, z: growth.z });
  }

  shardPositions() {
    return this.shards.map((shard) => {
      const island = this.islands[shard.island];
      return {
        shard,
        x: island.ox + shard.lx,
        y: island.oy + shard.ly + Math.sin(this.time * 2.1 + shard.phase) * 0.16,
        z: island.oz + shard.lz,
      };
    });
  }

  collectShards(x, y, z) {
    let taken = 0;
    for (const shard of this.shards) {
      if (shard.collected) continue;
      const island = this.islands[shard.island];
      const sx = island.ox + shard.lx;
      const sy = island.oy + shard.ly;
      const sz = island.oz + shard.lz;
      if (Math.hypot(sx - x, sy - y, sz - z) < 1.55) {
        shard.collected = true;
        taken += 1;
        this.events.push({ type: 'shard', x: sx, y: sy, z: sz });
      }
    }
    return taken;
  }

  touchingClimbable(box) {
    const x0 = Math.floor(box.minX);
    const x1 = Math.floor(box.maxX);
    const y0 = Math.floor(box.minY);
    const y1 = Math.floor(box.maxY);
    const z0 = Math.floor(box.minZ);
    const z1 = Math.floor(box.maxZ);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          const block = BLOCKS[this.getBlock(x, y, z)];
          if (block !== undefined && block.climbable) return true;
        }
      }
    }
    return false;
  }

  raycast(origin, direction, maxDistance = 6.2) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = direction.x >= 0 ? 1 : -1;
    const stepY = direction.y >= 0 ? 1 : -1;
    const stepZ = direction.z >= 0 ? 1 : -1;
    const deltaX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);
    let maxX = direction.x === 0 ? Infinity : (stepX > 0 ? x + 1 - origin.x : origin.x - x) * deltaX;
    let maxY = direction.y === 0 ? Infinity : (stepY > 0 ? y + 1 - origin.y : origin.y - y) * deltaY;
    let maxZ = direction.z === 0 ? Infinity : (stepZ > 0 ? z + 1 - origin.z : origin.z - z) * deltaZ;
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let distance = 0;
    for (let guard = 0; guard < 200; guard++) {
      const id = this.getBlock(x, y, z);
      if (id !== AIR) return { x, y, z, id, nx, ny, nz, distance };
      if (maxX < maxY && maxX < maxZ) {
        x += stepX;
        distance = maxX;
        maxX += deltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (maxY < maxZ) {
        y += stepY;
        distance = maxY;
        maxY += deltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        distance = maxZ;
        maxZ += deltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (distance > maxDistance) break;
    }
    return null;
  }

  faces() {
    if (this.mainDirty) {
      this.mainFaces = buildFaces(this.main, (x, y, z) => this.main.get(key(x, y, z)) ?? AIR, 0, 0, 0, this.seed);
      this.mainDirty = false;
    }
    for (const island of this.islands) {
      if (!island.dirty) continue;
      island.faces = buildFaces(
        island.cells,
        (x, y, z) => island.cells.get(key(x, y, z)) ?? AIR,
        island.ox,
        island.oy,
        island.oz,
        this.seed + island.index * 97,
      );
      island.dirty = false;
    }
    return { main: this.mainFaces, islands: this.islands.map((island) => island.faces) };
  }
}
