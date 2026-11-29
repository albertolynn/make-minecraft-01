// First-person movement and collision. The player is an axis-aligned box; each axis is
// moved and resolved separately so walking, jumping and climbing stay predictable.

export const PLAYER = {
  width: 0.6,
  height: 1.78,
  eye: 1.64,
  reach: 6.2,
  walk: 4.5,
  sprint: 7.0,
  gravity: 28,
  jump: 8.4,
  climb: 3.1,
};

const HALF = PLAYER.width / 2;
const EPS = 1e-4;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class Player {
  constructor(spawn) {
    this.spawn = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.pos = { x: spawn.x, y: spawn.y, z: spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = -0.04;
    this.onGround = false;
    this.climbing = false;
    this.walkTime = 0;
    this.falling = false;
  }

  eye() {
    return { x: this.pos.x, y: this.pos.y + PLAYER.eye, z: this.pos.z };
  }

  direction() {
    const cp = Math.cos(this.pitch);
    return {
      x: Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  box() {
    return {
      minX: this.pos.x - HALF,
      maxX: this.pos.x + HALF,
      minY: this.pos.y,
      maxY: this.pos.y + PLAYER.height,
      minZ: this.pos.z - HALF,
      maxZ: this.pos.z + HALF,
    };
  }

  expandedBox(pad) {
    const box = this.box();
    return { minX: box.minX - pad, maxX: box.maxX + pad, minY: box.minY - pad, maxY: box.maxY + pad, minZ: box.minZ - pad, maxZ: box.maxZ + pad };
  }

  collides(world) {
    const box = this.box();
    const x0 = Math.floor(box.minX + EPS);
    const x1 = Math.floor(box.maxX - EPS);
    const y0 = Math.floor(box.minY + EPS);
    const y1 = Math.floor(box.maxY - EPS);
    const z0 = Math.floor(box.minZ + EPS);
    const z1 = Math.floor(box.maxZ - EPS);
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  resolveX(world, delta) {
    if (!this.collides(world)) return;
    const box = this.box();
    const x0 = Math.floor(box.minX + EPS);
    const x1 = Math.floor(box.maxX - EPS);
    const y0 = Math.floor(box.minY + EPS);
    const y1 = Math.floor(box.maxY - EPS);
    const z0 = Math.floor(box.minZ + EPS);
    const z1 = Math.floor(box.maxZ - EPS);
    let limit = this.pos.x;
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (!world.isSolid(x, y, z)) continue;
          if (delta > 0) limit = Math.min(limit, x - HALF - EPS);
          else if (delta < 0) limit = Math.max(limit, x + 1 + HALF + EPS);
        }
      }
    }
    this.pos.x = limit;
    this.vel.x = 0;
  }

  resolveZ(world, delta) {
    if (!this.collides(world)) return;
    const box = this.box();
    const x0 = Math.floor(box.minX + EPS);
    const x1 = Math.floor(box.maxX - EPS);
    const y0 = Math.floor(box.minY + EPS);
    const y1 = Math.floor(box.maxY - EPS);
    const z0 = Math.floor(box.minZ + EPS);
    const z1 = Math.floor(box.maxZ - EPS);
    let limit = this.pos.z;
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (!world.isSolid(x, y, z)) continue;
          if (delta > 0) limit = Math.min(limit, z - HALF - EPS);
          else if (delta < 0) limit = Math.max(limit, z + 1 + HALF + EPS);
        }
      }
    }
    this.pos.z = limit;
    this.vel.z = 0;
  }

  resolveY(world, delta) {
    if (!this.collides(world)) return;
    const box = this.box();
    const x0 = Math.floor(box.minX + EPS);
    const x1 = Math.floor(box.maxX - EPS);
    const y0 = Math.floor(box.minY + EPS);
    const y1 = Math.floor(box.maxY - EPS);
    const z0 = Math.floor(box.minZ + EPS);
    const z1 = Math.floor(box.maxZ - EPS);
    let limit = this.pos.y;
    for (let x = x0; x <= x1; x++) {
      for (let y = y0; y <= y1; y++) {
        for (let z = z0; z <= z1; z++) {
          if (!world.isSolid(x, y, z)) continue;
          if (delta <= 0) limit = Math.max(limit, y + 1);
          else limit = Math.min(limit, y - PLAYER.height);
        }
      }
    }
    this.pos.y = limit;
    if (delta <= 0) {
      this.onGround = true;
      this.vel.y = 0;
    } else {
      this.vel.y = Math.min(0, this.vel.y);
    }
  }

  unstuck(world) {
    for (let i = 0; i < 40 && this.collides(world); i++) this.pos.y += 0.1;
  }

  update(dt, input, world) {
    dt = Math.min(dt, 0.05);
    this.yaw += input.mouseDX * 0.00235;
    this.pitch = clamp(this.pitch - input.mouseDY * 0.00235, -1.45, 1.45);

    const forward = (input.forward ? 1 : 0) - (input.back ? 1 : 0);
    const strafe = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const moving = forward !== 0 || strafe !== 0;
    const length = moving ? Math.hypot(forward, strafe) : 1;
    const speed = input.sprint ? PLAYER.sprint : PLAYER.walk;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const targetX = ((forward * sin + strafe * cos) / length) * speed;
    const targetZ = ((-forward * cos + strafe * sin) / length) * speed;
    const blend = 1 - Math.exp(-(this.onGround ? 16 : 6.5) * dt);
    this.vel.x += (targetX - this.vel.x) * blend;
    this.vel.z += (targetZ - this.vel.z) * blend;

    const touching = world.touchingClimbable(this.expandedBox(0.14));
    this.climbing = touching && forward > 0;

    if (input.jumpPressed) {
      if (this.onGround) this.vel.y = PLAYER.jump;
      else if (touching) this.vel.y = PLAYER.climb + 1.2;
    }
    if (this.climbing) {
      this.vel.y = Math.min(PLAYER.climb, this.vel.y + 24 * dt);
    } else {
      this.vel.y -= PLAYER.gravity * dt;
      if (this.vel.y < -34) this.vel.y = -34;
    }

    const dx = this.vel.x * dt;
    const dz = this.vel.z * dt;
    const dy = this.vel.y * dt;

    this.pos.x += dx;
    this.resolveX(world, dx);
    this.pos.z += dz;
    this.resolveZ(world, dz);
    this.onGround = false;
    this.pos.y += dy;
    this.resolveY(world, dy);

    if (moving && this.onGround) this.walkTime += dt * (input.sprint ? 11 : 8);
    else this.walkTime += dt * 2;
    this.falling = this.vel.y < -8 && !this.onGround;
    if (this.collides(world)) this.unstuck(world);
  }

  respawn(spawn = this.spawn) {
    this.pos.x = spawn.x;
    this.pos.y = spawn.y;
    this.pos.z = spawn.z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.onGround = false;
    this.climbing = false;
  }
}
