// The game controller: input, HUD, the 300 second daylight loop, mining and placing,
// shard pickup, win/lose screens, and the deterministic screenshot scenes.

import { AIR, BLOCKS, HOTBAR, MOSS, SUNSEED, SUNLEAF, START_INVENTORY } from './blocks.js';
import { Renderer } from './renderer.js';
import { Player, PLAYER } from './player.js';
import { World } from './world.js';
import { Audio } from './audio.js';

export const DAYLIGHT_SECONDS = 300;
export const SHARD_TOTAL = 6;

const formatTime = (seconds) => {
  const whole = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const colorOf = (rgb) => `rgb(${Math.round(rgb[0])},${Math.round(rgb[1])},${Math.round(rgb[2])})`;

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new Renderer(canvas);
    this.audio = new Audio();
    this.state = 'title';
    this.seed = 12;
    this.shot = null;
    this.shotFrames = 0;
    this.clock = 0;
    this.elapsed = 0;
    this.timeLeft = DAYLIGHT_SECONDS;
    this.shards = 0;
    this.inventory = { ...START_INVENTORY };
    this.hotbarIndex = 0;
    this.particles = [];
    this.target = null;
    this.toastTimer = 0;
    this.locked = false;
    this.keys = Object.create(null);
    this.input = { forward: false, back: false, left: false, right: false, sprint: false, jumpPressed: false, mouseDX: 0, mouseDY: 0 };
    this.world = new World(this.seed);
    this.player = new Player(this.world.spawn);
    this.skyProgress = 0.12;

    this.el = {
      hud: document.getElementById('hud'),
      shardCount: document.getElementById('shard-count'),
      shardGoal: document.getElementById('shard-goal'),
      timeLeft: document.getElementById('time-left'),
      dayBar: document.getElementById('day-bar'),
      hotbar: document.getElementById('hotbar'),
      toast: document.getElementById('toast'),
      crosshair: document.getElementById('crosshair'),
      title: document.getElementById('title-screen'),
      titlePlay: document.getElementById('title-play'),
      end: document.getElementById('end-screen'),
      endTitle: document.getElementById('end-title'),
      endCopy: document.getElementById('end-copy'),
      endScore: document.getElementById('end-score'),
      endRestart: document.getElementById('end-restart'),
    };

    this.buildHotbar();
    this.bindEvents();
    window.addEventListener('resize', () => this.renderer.resize());
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    this.slots = HOTBAR.map((id, index) => {
      const block = BLOCKS[id];
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = `${block.name} (${index + 1})`;
      slot.innerHTML =
        `<span class="key">${index + 1}</span>` +
        `<span class="chip" style="background:${block.swatch}"></span>` +
        `<span class="label">${block.short}</span>` +
        `<span class="count">0</span>`;
      slot.addEventListener('mousedown', (event) => {
        event.stopPropagation();
        this.setHotbar(index);
      });
      this.el.hotbar.appendChild(slot);
      return slot;
    });
    this.refreshHotbar();
  }

  refreshHotbar() {
    HOTBAR.forEach((id, index) => {
      const slot = this.slots[index];
      slot.querySelector('.count').textContent = this.inventory[id] ?? 0;
      slot.classList.toggle('selected', index === this.hotbarIndex);
      slot.classList.toggle('empty', (this.inventory[id] ?? 0) <= 0);
    });
  }

  setHotbar(index) {
    this.hotbarIndex = (index + HOTBAR.length) % HOTBAR.length;
    this.refreshHotbar();
  }

  bindEvents() {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Space' || event.code.startsWith('Arrow')) event.preventDefault();
      if (event.code === 'KeyR' && !event.repeat) {
        if (this.state !== 'title' && !this.shot) this.startRun();
        return;
      }
      if (event.repeat) return;
      if (event.code === 'Space') this.input.jumpPressed = true;
      if (event.code.startsWith('Digit')) {
        const digit = Number(event.code.slice(5));
        if (digit >= 1 && digit <= HOTBAR.length) this.setHotbar(digit - 1);
      }
      this.keys[event.code] = true;
    });
    window.addEventListener('keyup', (event) => {
      this.keys[event.code] = false;
    });
    window.addEventListener('blur', () => {
      this.keys = Object.create(null);
    });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) this.keys = Object.create(null);
    });

    this.canvas.addEventListener('mousemove', (event) => {
      if (!this.locked || this.state !== 'playing') return;
      this.input.mouseDX += event.movementX;
      this.input.mouseDY += event.movementY;
    });

    this.canvas.addEventListener('mousedown', (event) => {
      this.audio.ensure();
      if (this.state !== 'playing') return;
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock?.();
        return;
      }
      if (event.button === 0) this.breakAtTarget();
      else if (event.button === 2) this.placeAtTarget();
    });
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener('wheel', (event) => {
      if (this.state !== 'playing') return;
      event.preventDefault();
      this.setHotbar(this.hotbarIndex + (event.deltaY > 0 ? 1 : -1));
    }, { passive: false });

    this.el.titlePlay.addEventListener('click', () => this.startRun());
    this.el.endRestart.addEventListener('click', () => this.startRun());
  }

  boot(seed, shot) {
    this.seed = Number.isFinite(seed) ? seed : 12;
    this.resetWorld();
    if (shot) {
      this.shot = shot;
      this.stageShot(shot);
      this.el.hud.hidden = this.state !== 'playing';
      this.el.title.hidden = this.state !== 'title';
      this.el.end.hidden = this.state !== 'won' && this.state !== 'lost';
      this.updateHud();
      const frames = () => {
        this.renderer.render(this.scene());
        this.shotFrames += 1;
        if (this.shotFrames >= 4) {
          window.__shotReady = true;
          return;
        }
        requestAnimationFrame(frames);
      };
      requestAnimationFrame(frames);
      return;
    }
    this.state = 'title';
    this.showTitle(true);
    this.last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.tick(dt);
      this.renderer.render(this.scene());
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  resetWorld() {
    this.world = new World(this.seed);
    this.player = new Player(this.world.spawn);
    this.player.yaw = 0;
    this.player.pitch = -0.02;
    this.inventory = { ...START_INVENTORY };
    this.hotbarIndex = 0;
    this.shards = 0;
    this.timeLeft = DAYLIGHT_SECONDS;
    this.elapsed = 0;
    this.particles = [];
    this.target = null;
    this.toastTimer = 0;
    this.skyProgress = 0.12;
    this.clock = 0;
    this.keys = Object.create(null);
    this.input.jumpPressed = false;
    this.input.mouseDX = 0;
    this.input.mouseDY = 0;
    this.refreshHotbar();
  }

  startRun() {
    this.audio.ensure();
    this.resetWorld();
    this.state = 'playing';
    this.showTitle(false);
    this.el.showEnd(false);
    this.el.hud.hidden = false;
    this.el.toast.classList.remove('show');
    this.skyProgress = null;
    this.canvas.requestPointerLock?.();
    this.last = performance.now();
    this.updateHud();
  }

  showTitle(shown) {
    this.el.title.hidden = !shown;
    this.el.hud.hidden = shown;
    this.el.end.hidden = true;
  }

  showEnd(shown) {
    this.el.end.hidden = !shown;
  }

  stageShot(kind) {
    this.shot = kind;
    if (kind === 'title') {
      this.state = 'title';
      this.showTitle(true);
      this.skyProgress = 0.12;
      return;
    }
    this.state = 'playing';
    this.showTitle(false);
    this.el.end.hidden = true;
    this.el.hud.hidden = false;
    if (kind === 'play') {
      this.timeLeft = 262;
      this.player.yaw = 0.05;
      this.player.pitch = 0.05;
      this.skyProgress = null;
      return;
    }
    if (kind === 'grow') {
      this.timeLeft = 188;
      this.inventory[SUNSEED] = 1;
      const spot = this.findSeedSpot(3, -4);
      if (spot) {
        this.world.plantSeed(spot.x, spot.y, spot.z);
        for (let i = 0; i < 9; i++) this.world.updateGrowth(1.02);
        this.world.events.length = 0;
      }
      let top = this.world.spawn.y - 1;
      for (let y = 30; y > 0; y--) {
        if (this.world.getBlock(0, y, 6) === MOSS || this.world.getBlock(0, y, 6) === 2) {
          top = y;
          break;
        }
      }
      this.player.pos.x = 0.5;
      this.player.pos.y = top + 1;
      this.player.pos.z = 6.8;
      this.player.yaw = Math.atan2(3 - 0.5, -(-4 - 6.8));
      this.player.pitch = 0.15;
      this.shards = 2;
      this.world.shards.slice(0, 2).forEach((shard) => { shard.collected = true; });
      this.skyProgress = null;
      this.refreshHotbar();
      return;
    }
    if (kind === 'end') {
      this.state = 'won';
      this.shards = SHARD_TOTAL;
      this.timeLeft = 96;
      this.world.shards.forEach((shard) => { shard.collected = true; });
      this.el.hud.hidden = true;
      this.showEnd(true);
      this.el.endTitle.textContent = 'Sunrise secured';
      this.el.endCopy.textContent = 'All six shards are yours, and the isles hold their light.';
      this.el.endScore.textContent = '6 / 6 shards · 1:36 left';
      this.skyProgress = 0.76;
    }
  }

  findSeedSpot(x, z) {
    for (let y = 34; y > 0; y--) {
      if (this.world.getBlock(x, y - 1, z) !== MOSS) continue;
      let clear = true;
      for (let i = 0; i < 10; i++) {
        if (this.world.getBlock(x, y + i, z) !== AIR) {
          clear = false;
          break;
        }
      }
      if (clear) return { x, y, z };
    }
    return null;
  }

  tick(dt) {
    this.clock += dt;
    if (this.state === 'playing') {
      this.elapsed += dt;
      this.timeLeft -= dt;
      this.skyProgress = null;
      const keys = this.keys;
      this.input.forward = Boolean(keys.KeyW || keys.ArrowUp);
      this.input.back = Boolean(keys.KeyS || keys.ArrowDown);
      this.input.left = Boolean(keys.KeyA || keys.ArrowLeft);
      this.input.right = Boolean(keys.KeyD || keys.ArrowRight);
      this.input.sprint = Boolean(keys.ShiftLeft || keys.ShiftRight);
      this.player.update(dt, this.input, this.world);
      this.input.jumpPressed = false;
      this.input.mouseDX = 0;
      this.input.mouseDY = 0;

      this.world.update(dt);
      for (const event of this.world.events) this.handleWorldEvent(event);
      this.world.events.length = 0;

      const taken = this.world.collectShards(this.player.pos.x, this.player.pos.y + 0.9, this.player.pos.z);
      if (taken > 0) this.collect(taken);

      if (this.player.pos.y < -18) {
        this.player.respawn();
        this.showToast('The sky caught you and set you back on the isle.');
      }

      const eye = this.player.eye();
      this.target = this.world.raycast(eye, this.player.direction(), PLAYER.reach);
      this.el.crosshair.classList.toggle('aiming', Boolean(this.target));

      if (this.timeLeft <= 0) this.lose();
    } else {
      this.target = null;
      if (this.state === 'title' || this.state === 'won' || this.state === 'lost') {
        this.world.time += dt * 0.35;
        this.world.drift();
      }
    }
    this.updateParticles(dt);
    this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.toastTimer === 0) this.el.toast.classList.remove('show');
    if (this.state === 'playing') this.updateHud();
  }

  cameraFor() {
    if (this.state === 'title' || this.state === 'won' || this.state === 'lost') {
      const angle = 0.78 + Math.sin(this.clock * 0.07) * 0.22;
      const radius = this.state === 'won' || this.state === 'lost' ? 46 : 39;
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      return {
        x,
        y: this.state === 'won' || this.state === 'lost' ? 31 : 27,
        z,
        yaw: Math.atan2(-x, z),
        pitch: -0.24,
        fov: 1.28,
      };
    }
    const eye = this.player.eye();
    const bob = this.player.onGround ? Math.sin(this.player.walkTime) * 0.028 : 0;
    return { x: eye.x, y: eye.y + bob, z: eye.z, yaw: this.player.yaw, pitch: this.player.pitch, fov: 1.28 };
  }

  dayProgress() {
    if (this.skyProgress !== null && this.skyProgress !== undefined) return this.skyProgress;
    return 1 - Math.max(0, this.timeLeft) / DAYLIGHT_SECONDS;
  }

  scene() {
    const camera = this.cameraFor();
    const shards = this.world.shardPositions()
      .filter((entry) => !entry.shard.collected)
      .map((entry) => {
        const dx = entry.x - camera.x;
        const dy = entry.y - camera.y;
        const dz = entry.z - camera.z;
        const distance = Math.hypot(dx, dy, dz);
        const dir = { x: dx / distance, y: dy / distance, z: dz / distance };
        const blocked = this.world.raycast({ x: camera.x, y: camera.y, z: camera.z }, dir, Math.max(0.1, distance - 0.35));
        return { x: entry.x, y: entry.y, z: entry.z, phase: entry.shard.phase, visible: !blocked };
      });
    return {
      camera,
      time: this.world.time,
      dayProgress: this.dayProgress(),
      faces: this.world.faces(),
      shards,
      particles: this.particles,
      target: this.state === 'playing' ? this.target : null,
    };
  }

  updateHud() {
    this.el.shardCount.textContent = String(this.shards);
    this.el.shardGoal.textContent = String(SHARD_TOTAL);
    this.el.timeLeft.textContent = formatTime(this.timeLeft);
    const ratio = Math.max(0, this.timeLeft) / DAYLIGHT_SECONDS;
    this.el.dayBar.style.width = `${(ratio * 100).toFixed(1)}%`;
    this.el.timeLeft.classList.toggle('low', this.timeLeft < 60);
    this.refreshHotbar();
  }

  collect(taken) {
    this.shards = Math.min(SHARD_TOTAL, this.shards + taken);
    const positions = this.world.shards.filter((shard) => shard.collected);
    const latest = positions[positions.length - 1];
    if (latest) {
      const island = this.world.islands[latest.island];
      this.spawnBurst(island.ox + latest.lx, island.oy + latest.ly, island.oz + latest.lz, [255, 220, 120], 18);
    }
    this.audio.pickup(this.shards);
    this.showToast(this.shards >= SHARD_TOTAL ? 'The sixth shard blazes in your hand!' : `Sun shard ${this.shards} / ${SHARD_TOTAL}`);
    this.updateHud();
    if (this.shards >= SHARD_TOTAL) this.win();
  }

  handleWorldEvent(event) {
    if (event.type === 'grow') {
      this.audio.grow();
      this.spawnBurst(event.x + 0.5, event.y + 0.5, event.z + 0.5, [120, 210, 120], 4);
    } else if (event.type === 'bloom') {
      this.audio.bloom();
      this.spawnBurst(event.x + 0.5, event.y + 1, event.z + 0.5, [150, 230, 150], 12);
      this.showToast('The sunseed has grown into a climbable tree.');
    }
  }

  breakAtTarget() {
    if (!this.target) return;
    const { x, y, z } = this.target;
    const id = this.world.breakBlock(x, y, z);
    if (id === AIR) return;
    this.addItem(id, 1);
    this.spawnBurst(x + 0.5, y + 0.5, z + 0.5, BLOCKS[id].faceColors[0], 11);
    this.audio.dig();
    if (id === SUNLEAF && Math.random() < 0.35) {
      this.addItem(SUNSEED, 1);
      this.audio.seed();
      this.showToast('A sunseed dropped from the leaves.');
    }
    this.target = null;
  }

  placeAtTarget() {
    if (!this.target) return;
    const id = HOTBAR[this.hotbarIndex];
    if ((this.inventory[id] ?? 0) <= 0) {
      this.showToast(`No ${BLOCKS[id].short.toLowerCase()} left in your pack.`);
      return;
    }
    const x = this.target.x + this.target.nx;
    const y = this.target.y + this.target.ny;
    const z = this.target.z + this.target.nz;
    if (this.world.getBlock(x, y, z) !== AIR) return;
    const box = this.player.box();
    const overlaps =
      x + 1 > box.minX && x < box.maxX &&
      y + 1 > box.minY && y < box.maxY &&
      z + 1 > box.minZ && z < box.maxZ;
    if (id === SUNSEED) {
      if (overlaps) return;
      if (!this.world.plantSeed(x, y, z)) {
        this.showToast('Sunseeds only root in moss on the main isle.');
        return;
      }
      this.addItem(SUNSEED, -1);
      this.audio.seed();
      this.spawnBurst(x + 0.5, y + 0.2, z + 0.5, [150, 230, 150], 6);
      this.showToast('Planted. Give it a few seconds, then climb.');
      return;
    }
    if (BLOCKS[id].solid && overlaps) return;
    this.world.setBlock(x, y, z, id);
    this.addItem(id, -1);
    this.audio.place();
    this.spawnBurst(x + 0.5, y + 0.4, z + 0.5, BLOCKS[id].faceColors[0], 5);
    this.target = null;
  }

  addItem(id, count) {
    this.inventory[id] = Math.max(0, (this.inventory[id] ?? 0) + count);
    this.refreshHotbar();
  }

  spawnBurst(x, y, z, rgb, count) {
    const color = colorOf(rgb);
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 2.2;
      this.particles.push({
        x: x + (Math.random() - 0.5) * 0.7,
        y: y + (Math.random() - 0.5) * 0.6,
        z: z + (Math.random() - 0.5) * 0.7,
        vx: Math.cos(angle) * speed,
        vy: 1.2 + Math.random() * 2.6,
        vz: Math.sin(angle) * speed,
        life: 0.55 + Math.random() * 0.5,
        maxLife: 1.05,
        size: 0.05 + Math.random() * 0.08,
        color,
      });
    }
  }

  updateParticles(dt) {
    for (const particle of this.particles) {
      particle.life -= dt;
      particle.vy -= 15 * dt;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.z += particle.vz * dt;
    }
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  showToast(message) {
    this.el.toast.textContent = message;
    this.el.toast.classList.add('show');
    this.toastTimer = 2.4;
  }

  win() {
    if (this.state !== 'playing') return;
    this.state = 'won';
    this.target = null;
    this.audio.win();
    document.exitPointerLock?.();
    this.el.hud.hidden = true;
    this.el.endTitle.textContent = 'Sunrise secured';
    this.el.endCopy.textContent = 'All six shards are yours, and the isles hold their light.';
    this.el.endScore.textContent = `6 / 6 shards · ${formatTime(this.timeLeft)} left`;
    this.showEnd(true);
  }

  lose() {
    if (this.state !== 'playing') return;
    this.state = 'lost';
    this.target = null;
    this.timeLeft = 0;
    this.updateHud();
    this.audio.lose();
    document.exitPointerLock?.();
    this.el.hud.hidden = true;
    this.el.endTitle.textContent = 'Nightfall';
    this.el.endCopy.textContent = 'The last light slipped away. The isles will drift until tomorrow.';
    this.el.endScore.textContent = `${this.shards} / ${SHARD_TOTAL} shards gathered`;
    this.showEnd(true);
  }
}
