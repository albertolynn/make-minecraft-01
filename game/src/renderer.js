// A software 3D renderer on a 2D canvas. Blocks are already reduced to visible faces;
// this file projects, clips, sorts and fills them, then paints sky, shards and particles.

import { BLOCKS } from './blocks.js';
import { mulberry32 } from './random.js';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c) => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

const SKY_STOPS = [
  { at: 0.0, top: [91, 160, 214], horizon: [210, 236, 239], glow: [255, 241, 198], light: 1.0 },
  { at: 0.42, top: [77, 137, 200], horizon: [242, 226, 193], glow: [255, 222, 150], light: 0.92 }, 
  { at: 0.64, top: [104, 91, 158], horizon: [255, 164, 100], glow: [255, 176, 96], light: 0.76 },
  { at: 0.8, top: [48, 42, 90], horizon: [152, 82, 100], glow: [244, 130, 88], light: 0.56 },
  { at: 1.0, top: [6, 10, 28], horizon: [19, 29, 56], glow: [110, 120, 160], light: 0.36 },
];

function skyPalette(progress) {
  const p = clamp(progress, 0, 1);
  let a = SKY_STOPS[0];
  let b = SKY_STOPS[SKY_STOPS.length - 1];
  for (let i = 0; i < SKY_STOPS.length - 1; i++) {
    if (p >= SKY_STOPS[i].at && p <= SKY_STOPS[i + 1].at) {
      a = SKY_STOPS[i];
      b = SKY_STOPS[i + 1];
      break;
    }
  }
  const t = b.at === a.at ? 0 : (p - a.at) / (b.at - a.at);
  return {
    top: mix(a.top, b.top, t),
    horizon: mix(a.horizon, b.horizon, t),
    glow: mix(a.glow, b.glow, t),
    light: a.light + (b.light - a.light) * t,
    stars: clamp((p - 0.6) / 0.3, 0, 1),
  };
}

function basisOf(yaw, pitch) {
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const forward = { x: Math.sin(yaw) * cp, y: sp, z: -Math.cos(yaw) * cp };
  const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
  const up = {
    x: right.y * forward.z - right.z * forward.y,
    y: right.z * forward.x - right.x * forward.z,
    z: right.x * forward.y - right.y * forward.x,
  };
  return { forward, right, up };
}

// Sutherland-Hodgman against the near plane, on flat [x,y,z,...] view coordinates.
function clipNear(points, near) {
  const out = [];
  const count = points.length / 3;
  for (let i = 0; i < count; i++) {
    const ax = points[i * 3];
    const ay = points[i * 3 + 1];
    const az = points[i * 3 + 2];
    const j = (i + 1) % count;
    const bx = points[j * 3];
    const by = points[j * 3 + 1];
    const bz = points[j * 3 + 2];
    const aIn = az >= near;
    const bIn = bz >= near;
    if (aIn) out.push(ax, ay, az);
    if (aIn !== bIn) {
      const t = (near - az) / (bz - az);
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t, near);
    }
  }
  return out;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.width = 960;
    this.height = 540;
    this.colors = [];
    this.colorEpoch = -1;
    this.stars = [];
    const rng = mulberry32(0x5eed);
    for (let i = 0; i < 170; i++) {
      const a = rng() * Math.PI * 2;
      const y = 0.05 + rng() * 0.92;
      const r = Math.sqrt(1 - y * y);
      this.stars.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r, size: 0.6 + rng() * 1.5, phase: rng() * 6.28 });
    }
    this.resize();
  }

  resize() {
    const w = Math.max(480, window.innerWidth);
    const h = Math.max(270, window.innerHeight);
    const scale = Math.min(1, 1280 / w);
    this.width = Math.round(w * scale);
    this.height = Math.round(h * scale);
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.focal = this.height / 2 / Math.tan(1.28 / 2);
  }

  colorOf(face, fogBucket, lightBucket, horizon, epoch) {
    if (epoch !== this.colorEpoch) {
      this.colorEpoch = epoch;
      this.colors = new Array(8 * 6 * 4 * 8 * 16);
    }
    const paletteIndex = face.blockId * 6 + face.faceIndex;
    const index = ((paletteIndex * 4 + face.jit) * 8 + fogBucket) * 16 + lightBucket;
    const cached = this.colors[index];
    if (cached !== undefined) return cached;
    const base = BLOCKS[face.blockId].faceColors[face.faceIndex];
    const jitter = 0.93 + face.jit * 0.035;
    const light = face.emissive ? 1.05 : lightBucket / 15;
    const fog = (fogBucket / 7) * 0.8;
    const col =
      'rgb(' +
      Math.round(base[0] * jitter * light * (1 - fog) + horizon[0] * fog) +
      ',' +
      Math.round(base[1] * jitter * light * (1 - fog) + horizon[1] * fog) +
      ',' +
      Math.round(base[2] * jitter * light * (1 - fog) + horizon[2] * fog) +
      ')';
    this.colors[index] = col;
    return col;
  }

  drawSky(palette, basis, camera, time) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const gradient = ctx.createLinearGradient(0, 0, 0, h);
    gradient.addColorStop(0, css(palette.top));
    gradient.addColorStop(0.58, css(palette.horizon));
    gradient.addColorStop(1, css(mix(palette.horizon, [24, 34, 38], 0.22)));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, w, h);

    if (palette.stars > 0.01) {
      ctx.fillStyle = '#fff8dc';
      for (const star of this.stars) {
        const vz = star.x * basis.forward.x + star.y * basis.forward.y + star.z * basis.forward.z;
        if (vz <= 0.1) continue;
        const vx = star.x * basis.right.x + star.y * basis.right.y + star.z * basis.right.z;
        const vy = star.x * basis.up.x + star.y * basis.up.y + star.z * basis.up.z;
        const sx = w / 2 + (vx / vz) * this.focal;
        const sy = h / 2 - (vy / vz) * this.focal;
        if (sx < 0 || sx > w || sy < 0 || sy > h) continue;
        ctx.globalAlpha = palette.stars * (0.55 + 0.45 * Math.sin(time * 1.7 + star.phase));
        ctx.fillRect(sx, sy, star.size, star.size);
      }
      ctx.globalAlpha = 1;
    }

    const progress = clamp((1.0 - palette.light) / 0.64, 0, 1);
    const azimuth = -1.15 + progress * 2.15;
    const elevation = 1.02 - progress * 1.42;
    const sun = {
      x: Math.sin(azimuth) * Math.cos(elevation),
      y: Math.sin(elevation),
      z: -Math.cos(azimuth) * Math.cos(elevation),
    };
    const sz = sun.x * basis.forward.x + sun.y * basis.forward.y + sun.z * basis.forward.z;
    if (sz > 0.05) {
      const sx = w / 2 + ((sun.x * basis.right.x + sun.y * basis.right.y + sun.z * basis.right.z) / sz) * this.focal;
      const sy = h / 2 - ((sun.x * basis.up.x + sun.y * basis.up.y + sun.z * basis.up.z) / sz) * this.focal;
      const radius = Math.max(26, this.focal * 0.055);
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius * 5.2);
      glow.addColorStop(0, `rgba(255,248,214,${0.55 * (1 - progress * 0.4)})`);
      glow.addColorStop(0.22, `rgba(255,224,150,${0.28 * (1 - progress * 0.5)})`);
      glow.addColorStop(1, 'rgba(255,210,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - radius * 5.2, sy - radius * 5.2, radius * 10.4, radius * 10.4);
      const disc = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
      disc.addColorStop(0, '#fffdf1');
      disc.addColorStop(0.7, css(palette.glow));
      disc.addColorStop(1, 'rgba(255,210,120,0)');
      ctx.fillStyle = disc;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // A soft band of distant haze just above the visual horizon.
    const haze = ctx.createLinearGradient(0, h * 0.3, 0, h * 0.66);
    haze.addColorStop(0, 'rgba(255,255,255,0)');
    haze.addColorStop(1, `rgba(255,255,255,${0.06 + palette.light * 0.05})`);
    ctx.fillStyle = haze;
    ctx.fillRect(0, h * 0.3, w, h * 0.36);
  }

  render(scene) {
    const { camera, time, dayProgress } = scene;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const focal = this.focal;
    const cx = w / 2;
    const cy = h / 2;
    const basis = basisOf(camera.yaw, camera.pitch);
    const palette = skyPalette(dayProgress);
    this.drawSky(palette, basis, camera, time);

    const epoch = Math.floor(dayProgress * 300);
    const lightBucket = palette.light >= 0.995 ? 15 : clamp(Math.round(palette.light * 15), 0, 15);
    const list = [];
    const near = 0.08;
    const view = (px, py, pz, out, at) => {
      const dx = px - camera.x;
      const dy = py - camera.y;
      const dz = pz - camera.z;
      out[at] = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
      out[at + 1] = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
      out[at + 2] = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
    };

    const vx = new Float64Array(4);
    const vy = new Float64Array(4);
    const vz = new Float64Array(4);
    const holder = new Float64Array(12);
    const transformed = new Float64Array(12);

    const addFace = (face) => {
      const mx = face.cx - camera.x;
      const my = face.cy - camera.y;
      const mz = face.cz - camera.z;
      if (face.nx * mx + face.ny * my + face.nz * mz <= 0) return;
      let behind = 0;
      for (let i = 0; i < 4; i++) {
        const px = face.c[i * 3];
        const py = face.c[i * 3 + 1];
        const pz = face.c[i * 3 + 2];
        const dx = px - camera.x;
        const dy = py - camera.y;
        const dz = pz - camera.z;
        vx[i] = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
        vy[i] = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
        vz[i] = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
        if (vz[i] < near) behind += 1;
        holder[i * 3] = vx[i];
        holder[i * 3 + 1] = vy[i];
        holder[i * 3 + 2] = vz[i];
      }
      if (behind === 4) return;
      let flat = holder;
      let pointCount = 4;
      if (behind > 0) {
        const clipped = clipNear(holder, near);
        if (clipped.length < 9) return;
        for (let i = 0; i < clipped.length; i++) transformed[i] = clipped[i];
        flat = transformed;
        pointCount = clipped.length / 3;
      }
      const screen = [];
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < pointCount; i++) {
        const z = flat[i * 3 + 2];
        if (z < near) continue;
        const sx = cx + (flat[i * 3] / z) * focal;
        const sy = cy - (flat[i * 3 + 1] / z) * focal;
        screen.push(sx, sy);
        if (sx < minX) minX = sx;
        if (sx > maxX) maxX = sx;
        if (sy < minY) minY = sy;
        if (sy > maxY) maxY = sy;
      }
      if (screen.length < 6) return;
      if (maxX < -8 || minX > w + 8 || maxY < -8 || minY > h + 8) return;
      const distance = Math.hypot(face.cx - camera.x, face.cy - camera.y, face.cz - camera.z);
      const fog = clamp((distance - 15) / 55, 0, 0.85);
      const fogBucket = Math.round((fog / 0.85) * 7);
      const fill = this.colorOf(face, fogBucket, lightBucket, palette.horizon, epoch);
      let depth = 0;
      for (let i = 0; i < pointCount; i++) depth += flat[i * 3 + 2];
      depth /= pointCount;
      list.push({ p: screen, d: depth, f: fill });
    };

    for (const face of scene.faces.main) addFace(face);
    for (const group of scene.faces.islands) {
      for (const face of group) addFace(face);
    }

    list.sort((a, b) => b.d - a.d);
    for (const item of list) {
      ctx.fillStyle = item.f;
      ctx.beginPath();
      ctx.moveTo(item.p[0], item.p[1]);
      for (let i = 2; i < item.p.length; i += 2) ctx.lineTo(item.p[i], item.p[i + 1]);
      ctx.closePath();
      ctx.fill();
    }

    this.drawShards(scene.shards, camera, basis, focal, cx, cy, time);
    this.drawParticles(scene.particles, camera, basis, focal, cx, cy);
    if (scene.target) this.drawTarget(scene.target, camera, basis, focal, cx, cy);
  }

  drawShards(shards, camera, basis, focal, cx, cy, time) {
    const ctx = this.ctx;
    for (const shard of shards) {
      if (!shard.visible) continue;
      const dx = shard.x - camera.x;
      const dy = shard.y - camera.y;
      const dz = shard.z - camera.z;
      const z = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
      if (z < 0.4) continue;
      const sx = cx + ((dx * basis.right.x + dy * basis.right.y + dz * basis.right.z) / z) * focal;
      const sy = cy - ((dx * basis.up.x + dy * basis.up.y + dz * basis.up.z) / z) * focal;
      const pulse = 0.9 + Math.sin(time * 3.1 + shard.phase) * 0.12;
      const scale = clamp(focal * 0.5 / z, 5, 90) * pulse;
      const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, scale * 2.6);
      glow.addColorStop(0, 'rgba(255,244,190,0.85)');
      glow.addColorStop(0.28, 'rgba(255,204,92,0.42)');
      glow.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(sx - scale * 2.6, sy - scale * 2.6, scale * 5.2, scale * 5.2);
      ctx.fillStyle = '#ffe9a3';
      ctx.beginPath();
      ctx.moveTo(sx, sy - scale);
      ctx.lineTo(sx + scale * 0.62, sy);
      ctx.lineTo(sx, sy + scale);
      ctx.lineTo(sx - scale * 0.62, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#fffbe8';
      ctx.beginPath();
      ctx.moveTo(sx, sy - scale * 0.45);
      ctx.lineTo(sx + scale * 0.2, sy);
      ctx.lineTo(sx, sy + scale * 0.45);
      ctx.lineTo(sx - scale * 0.2, sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawParticles(particles, camera, basis, focal, cx, cy) {
    const ctx = this.ctx;
    for (const particle of particles) {
      const dx = particle.x - camera.x;
      const dy = particle.y - camera.y;
      const dz = particle.z - camera.z;
      const z = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
      if (z < 0.2) continue;
      const sx = cx + ((dx * basis.right.x + dy * basis.right.y + dz * basis.right.z) / z) * focal;
      const sy = cy - ((dx * basis.up.x + dy * basis.up.y + dz * basis.up.z) / z) * focal;
      const size = clamp((focal * particle.size) / z, 1, 14);
      ctx.globalAlpha = clamp(particle.life / particle.maxLife, 0, 1) * 0.9;
      ctx.fillStyle = particle.color;
      ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
    }
    ctx.globalAlpha = 1;
  }

  drawTarget(target, camera, basis, focal, cx, cy) {
    const ctx = this.ctx;
    const corners = [];
    for (let i = 0; i < 8; i++) {
      const px = target.x + (i & 1 ? 1 : 0);
      const py = target.y + (i & 2 ? 1 : 0);
      const pz = target.z + (i & 4 ? 1 : 0);
      const dx = px - camera.x;
      const dy = py - camera.y;
      const dz = pz - camera.z;
      const vx = dx * basis.right.x + dy * basis.right.y + dz * basis.right.z;
      const vy = dx * basis.up.x + dy * basis.up.y + dz * basis.up.z;
      const vz = dx * basis.forward.x + dy * basis.forward.y + dz * basis.forward.z;
      if (vz < 0.05) {
        corners.push(null);
        continue;
      }
      corners.push([cx + (vx / vz) * focal, cy - (vy / vz) * focal]);
    }
    const edges = [
      [0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3],
      [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7],
    ];
    ctx.strokeStyle = 'rgba(255,248,210,0.9)';
    ctx.lineWidth = Math.max(1, this.height / 500);
    ctx.beginPath();
    for (const [a, b] of edges) {
      if (corners[a] === null || corners[b] === null) continue;
      ctx.moveTo(corners[a][0], corners[a][1]);
      ctx.lineTo(corners[b][0], corners[b][1]);
    }
    ctx.stroke();
  }
}
