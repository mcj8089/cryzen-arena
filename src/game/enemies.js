/**
 * 敌方机器人（步兵 / 游骑 / 炮手）与 BOSS「泰坦」。
 * 模型全部由 Box/Cylinder 程序化拼装（原创方块人风格），带走路摆动动画。
 * AI：追击 + 环绕走位 + 视线检测 + 点射；BOSS 具备火箭齐射、召唤小怪、踩地冲击。
 */
import * as THREE from "three";
import { moveEntity, rayHitWorld, makeBlobShadow } from "./world.js";

export const ENEMY_KINDS = {
  grunt: {
    hp: 42,
    speed: 3.5,
    dmg: 9,
    range: 30,
    fireMs: 1150,
    burst: 2,
    acc: 0.62,
    color: 0xe8590c,
    accent: 0xffd43b,
    scale: 1,
    xp: 22,
    score: 50
  },
  runner: {
    hp: 26,
    speed: 5.4,
    dmg: 11,
    range: 13,
    fireMs: 720,
    burst: 1,
    acc: 0.58,
    melee: 2.1,
    color: 0xc92a2a,
    accent: 0xff8787,
    scale: 0.92,
    xp: 22,
    score: 60
  },
  gunner: {
    hp: 64,
    speed: 2.9,
    dmg: 12,
    range: 40,
    fireMs: 1500,
    burst: 3,
    acc: 0.68,
    color: 0x1864ab,
    accent: 0x74c0fc,
    scale: 1.06,
    xp: 30,
    score: 80
  },
  boss: {
    hp: 950,
    speed: 2.4,
    dmg: 16,
    range: 46,
    fireMs: 2200,
    burst: 3,
    acc: 0.78,
    color: 0x495057,
    accent: 0xf06595,
    scale: 2.5,
    xp: 260,
    score: 1200
  }
};

let BOT_ID = 1;

export class Bot {
  constructor(kind, x, z, world, opts) {
    this.id = BOT_ID++;
    this.kind = kind;
    this.def = ENEMY_KINDS[kind];
    this.isBoss = kind === "boss";
    this.pos = { x, y: 0, z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.random() * Math.PI * 2;
    this.hp = this.def.hp * (opts && opts.hpScale ? opts.hpScale : 1);
    this.maxHp = this.hp;
    this.dmgScale = opts && opts.dmgScale ? opts.dmgScale : 1;
    // 命中率倍率（难度爬坡用；第 1 波只有一半命中）
    this.accScale = opts && opts.accScale ? opts.accScale : 1;
    this.speedScale = opts && opts.speedScale ? opts.speedScale : 1;
    this.grounded = false;
    this.fireTimer = 0.8 + Math.random() * 0.7;
    this.burstLeft = 0;
    this.burstTimer = 0;
    this.strafeSign = Math.random() > 0.5 ? 1 : -1;
    this.strafeTimer = 1 + Math.random() * 1.5;
    this.stuckT = 0;
    this.lastX = x;
    this.lastZ = z;
    this.meleeCd = 0;
    this.summonT = 5;
    this.spawnT = this.isBoss ? 1.1 : 0.55;
    this.flash = 0;
    this.dying = 0;
    this.alive = true;
    this.walkPhase = Math.random() * 10;
    this.waypoint = null;
    this.fakeFireT = 1 + Math.random() * 2;
    this.scale = this.def.scale;
    this.height = 2.15 * this.scale;
    this.radius = 0.5 * this.scale;

    this._build(world);
  }

  _build(world) {
    const g = new THREE.Group();
    const s = this.scale;
    const bodyMat = new THREE.MeshStandardMaterial({ color: this.def.color, roughness: 0.62, metalness: 0.32 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x22262e, roughness: 0.7, metalness: 0.4 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: this.def.accent,
      emissive: this.def.accent,
      emissiveIntensity: 0.9,
      roughness: 0.4
    });

    // 腿（髋部枢轴）
    this.legL = new THREE.Group();
    this.legR = new THREE.Group();
    const legGeo = new THREE.BoxGeometry(0.26 * s, 0.82 * s, 0.3 * s);
    const legL = new THREE.Mesh(legGeo, darkMat);
    legL.position.y = -0.41 * s;
    const legR = new THREE.Mesh(legGeo, darkMat);
    legR.position.y = -0.41 * s;
    this.legL.add(legL);
    this.legR.add(legR);
    this.legL.position.set(-0.22 * s, 0.82 * s, 0);
    this.legR.position.set(0.22 * s, 0.82 * s, 0);
    g.add(this.legL, this.legR);

    // 躯干
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.95 * s, 0.92 * s, 0.56 * s), bodyMat);
    torso.position.y = 1.28 * s;
    g.add(torso);
    // 胸甲
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.7 * s, 0.4 * s, 0.1 * s), accentMat);
    chest.position.set(0, 1.36 * s, 0.31 * s);
    g.add(chest);

    // 头 + 目镜
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.52 * s, 0.5 * s, 0.52 * s), bodyMat);
    head.position.y = 1.95 * s;
    g.add(head);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.44 * s, 0.12 * s, 0.06 * s), accentMat);
    visor.position.set(0, 1.98 * s, 0.28 * s);
    g.add(visor);

    // 手臂 + 枪
    this.armR = new THREE.Group();
    const armGeo = new THREE.BoxGeometry(0.2 * s, 0.66 * s, 0.22 * s);
    const arm = new THREE.Mesh(armGeo, darkMat);
    arm.position.y = -0.33 * s;
    this.armR.add(arm);
    this.armR.position.set(0.52 * s, 1.62 * s, 0);
    this.armR.rotation.x = -0.9;
    g.add(this.armR);
    const armL = new THREE.Mesh(armGeo, darkMat);
    armL.position.set(-0.56 * s, 1.3 * s, 0.16 * s);
    g.add(armL);

    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.92 * s, 0.16 * s, 0.18 * s), darkMat);
    gun.position.set(0.34 * s, 1.24 * s, 0.5 * s);
    g.add(gun);
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0.82 * s, 1.24 * s, 0.5 * s);
    g.add(this.muzzle);
    // 枪口闪光（开火时短暂显示，让玩家看清子弹从哪来）
    this.muzzleFlashMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b0,
      transparent: true,
      opacity: 0.95,
      depthWrite: false
    });
    this.muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.26 * s, 0), this.muzzleFlashMat);
    this.muzzleFlash.visible = false;
    this.muzzle.add(this.muzzleFlash);
    this.muzzleT = 0;

    if (this.isBoss) {
      // 泰坦：肩炮 + 能量核心 + 天线
      const cannonGeo = new THREE.CylinderGeometry(0.17 * s, 0.22 * s, 1.1 * s, 8);
      cannonGeo.rotateX(Math.PI / 2);
      const cannonMat = new THREE.MeshStandardMaterial({ color: 0x343a40, roughness: 0.4, metalness: 0.75 });
      for (const sx of [-1, 1]) {
        const cannon = new THREE.Mesh(cannonGeo, cannonMat);
        cannon.position.set(sx * 0.62 * s, 1.66 * s, 0.5 * s);
        g.add(cannon);
      }
      const coreGeo = new THREE.IcosahedronGeometry(0.34 * s, 0);
      const coreMat = new THREE.MeshBasicMaterial({ color: 0xf06595, wireframe: true });
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.position.set(0, 1.3 * s, 0.34 * s);
      g.add(core);
      this.core = core;
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.03 * s, 0.8 * s, 5), darkMat);
      antenna.position.set(0, 2.4 * s, 0);
      g.add(antenna);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.09 * s, 6, 5), new THREE.MeshBasicMaterial({ color: 0xff4d4d }));
      tip.position.set(0, 2.82 * s, 0);
      g.add(tip);
      this.tip = tip;
    }

    const shadow = makeBlobShadow(world.shadowTexture, 1.5 * s);
    g.add(shadow);

    g.position.set(this.pos.x, this.pos.y, this.pos.z);
    g.scale.y = 0.01; // 出生时从地面升起
    world.group.add(g);
    this.model = g;
  }

  get eyeY() {
    return this.pos.y + 1.9 * this.scale;
  }

  get muzzleY() {
    return this.pos.y + 1.24 * this.scale;
  }

  update(dt, ctx) {
    if (this.dying > 0) {
      this.dying -= dt;
      this.muzzleFlash.visible = false;
      const k = Math.max(0, this.dying / 0.8);
      this.model.rotation.x = (1 - k) * (Math.PI / 2) * 0.9;
      this.model.position.y = this.pos.y - (1 - k) * 0.6;
      return;
    }
    if (this.spawnT > 0) {
      this.spawnT -= dt;
      const k = 1 - Math.max(0, this.spawnT) / (this.isBoss ? 1.1 : 0.55);
      this.model.scale.y = 0.01 + 0.99 * Math.min(1, k * 1.4);
      return;
    }

    this.flash = Math.max(0, this.flash - dt * 5);
    if (this.muzzleT > 0) {
      this.muzzleT -= dt;
      if (this.muzzleT <= 0) this.muzzleFlash.visible = false;
    }
    const target = ctx.attract ? this._attractTarget(ctx) : { x: ctx.player.x, y: ctx.player.y, z: ctx.player.z };
    const dx = target.x - this.pos.x;
    const dz = target.z - this.pos.z;
    const dist = Math.hypot(dx, dz);

    // 朝向
    const wantYaw = Math.atan2(dx, dz);
    let dy = wantYaw - this.yaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.yaw += dy * Math.min(1, dt * 7);

    // 移动决策
    let mx = 0;
    let mz = 0;
    const speed = this.def.speed * this.speedScale;
    if (ctx.attract) {
      if (!this.waypoint || Math.hypot(this.waypoint.x - this.pos.x, this.waypoint.z - this.pos.z) < 2.5) {
        const a = Math.random() * Math.PI * 2;
        const r = 10 + Math.random() * 30;
        this.waypoint = { x: Math.cos(a) * r, z: Math.sin(a) * r };
      }
      const wx = this.waypoint.x - this.pos.x;
      const wz = this.waypoint.z - this.pos.z;
      const wl = Math.hypot(wx, wz) || 1;
      mx = (wx / wl) * speed * 0.6;
      mz = (wz / wl) * speed * 0.6;
    } else if (this.isBoss) {
      const want = this.def.range * 0.55;
      const rad = (dist - want) * 0.12;
      const nx = dx / (dist || 1);
      const nz = dz / (dist || 1);
      mx = (nx * rad - nz * this.strafeSign * 0.55) * speed;
      mz = (nz * rad + nx * this.strafeSign * 0.55) * speed;
      this.strafeTimer -= dt;
      if (this.strafeTimer <= 0) {
        this.strafeTimer = 2.2 + Math.random() * 2;
        this.strafeSign *= -1;
      }
    } else {
      const nx = dx / (dist || 1);
      const nz = dz / (dist || 1);
      if (dist > this.def.range * 0.8) {
        mx = nx * speed;
        mz = nz * speed;
      } else if (dist < this.def.range * 0.35 && this.def.melee) {
        mx = -nx * speed * 0.5;
        mz = -nz * speed * 0.5;
      } else {
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) {
          this.strafeTimer = 1.1 + Math.random() * 1.6;
          this.strafeSign = Math.random() > 0.5 ? 1 : -1;
        }
        mx = -nz * this.strafeSign * speed * 0.72;
        mz = nx * this.strafeSign * speed * 0.72;
      }
    }

    // 卡死检测：位移过小则横向绕行
    const moved = Math.hypot(this.pos.x - this.lastX, this.pos.z - this.lastZ);
    this.lastX = this.pos.x;
    this.lastZ = this.pos.z;
    if (moved < speed * dt * 0.25 && (mx || mz)) {
      this.stuckT += dt;
      if (this.stuckT > 0.45) {
        this.stuckT = 0;
        const side = Math.random() > 0.5 ? 1 : -1;
        const nx = dx / (dist || 1);
        const nz = dz / (dist || 1);
        mx = -nz * side * speed;
        mz = nx * side * speed;
      }
    } else {
      this.stuckT = Math.max(0, this.stuckT - dt);
    }

    // 物理
    this.vel.y -= ctx.gravity * dt;
    moveEntity(this.pos, { x: mx * dt, y: this.vel.y * dt, z: mz * dt }, this.radius, this.height, ctx.boxes);
    if (this.pos.y <= 0) this.vel.y = 0;

    // 动画
    const moving = Math.hypot(mx, mz) > 0.4;
    this.walkPhase += dt * (moving ? speed * 1.9 : 2);
    const swing = moving ? Math.sin(this.walkPhase) * 0.65 : 0;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.model.position.set(this.pos.x, this.pos.y, this.pos.z);
    this.model.rotation.y = this.yaw;
    if (this.core) this.core.rotation.y += dt * 2.2;
    if (this.tip) this.tip.visible = Math.sin(performance.now() * 0.006) > -0.3;

    // 战斗
    if (ctx.attract) {
      this.fakeFireT -= dt;
      if (this.fakeFireT <= 0 && dist < 30) {
        this.fakeFireT = 1.2 + Math.random() * 2.4;
        const los = ctx.hasLOS(this.pos.x, this.eyeY, this.pos.z, target.x, target.y + 1.4, target.z);
        if (los) {
          ctx.tracer(this.pos.x, this.muzzleY, this.pos.z, target.x, target.y + 1.2, target.z, 0xffd43b);
          ctx.audio.playAt("shootSmg", this.pos.x, this.pos.z, ctx.audioPlayer, 42, 0.28);
        }
      }
      return;
    }

    const los = ctx.hasLOS(this.pos.x, this.eyeY, this.pos.z, ctx.player.x, ctx.player.y + 1.5, ctx.player.z);

    // 近战（游骑）
    if (this.def.melee && dist < this.def.melee) {
      this.meleeCd -= dt;
      if (this.meleeCd <= 0) {
        this.meleeCd = 0.85;
        ctx.damagePlayer(this.def.dmg * this.dmgScale, this.pos.x, this.pos.z, this);
      }
    }

    // 点射
    this.fireTimer -= dt;
    if (this.burstLeft > 0) {
      this.burstTimer -= dt;
      if (this.burstTimer <= 0) {
        this.burstTimer = 0.14;
        this.burstLeft -= 1;
        this._shoot(ctx, los, dist);
      }
    } else if (this.fireTimer <= 0 && los && dist < this.def.range) {
      this.fireTimer = this.def.fireMs / 1000 * (0.85 + Math.random() * 0.3);
      this.burstLeft = this.def.burst;
      this.burstTimer = 0;
    }

    // BOSS 技能
    if (this.isBoss) {
      this.summonT -= dt;
      if (this.summonT <= 0) {
        this.summonT = 7.5;
        for (let i = 0; i < 2; i++) {
          const a = this.yaw + Math.PI + (i - 0.5) * 0.8;
          ctx.spawnEnemy("grunt", this.pos.x + Math.cos(a) * 4.5, this.pos.z + Math.sin(a) * 4.5);
        }
        ctx.onBossSummon(this);
      }
      if (dist < 5.2) {
        this.meleeCd -= dt;
        if (this.meleeCd <= 0) {
          this.meleeCd = 2.6;
          ctx.damagePlayer(22 * this.dmgScale, this.pos.x, this.pos.z, this);
          ctx.onBossStomp(this);
        }
      }
    }
  }

  _attractTarget(ctx) {
    // 吸引模式下找最近的其它机器人对练
    let best = null;
    let bd = 1e9;
    for (const b of ctx.bots) {
      if (b === this || !b.alive || b.dying > 0) continue;
      const d = Math.hypot(b.pos.x - this.pos.x, b.pos.z - this.pos.z);
      if (d < bd) {
        bd = d;
        best = b;
      }
    }
    if (best) return { x: best.pos.x, y: best.pos.y, z: best.pos.z };
    if (!this.waypoint) {
      const a = Math.random() * Math.PI * 2;
      this.waypoint = { x: Math.cos(a) * 20, z: Math.sin(a) * 20 };
    }
    return { x: this.waypoint.x, y: 0, z: this.waypoint.z };
  }

  _shoot(ctx, los, dist) {
    if (!los || dist > this.def.range) return;
    // 全局射速闸门：早期波次限制全场总开火频率（BOSS 不受限，保证压迫感）
    if (!this.isBoss && ctx.tryEnemyShot && !ctx.tryEnemyShot()) return;
    const acc = this.def.acc * this.accScale * (1 - 0.45 * (dist / this.def.range));
    const hit = Math.random() < acc;
    // 曳光从枪口发出（原来从身体中心发出，看不出射击点）
    const s = this.scale;
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    const ox = 0.82 * s;
    const oz = 0.5 * s;
    const sx = this.pos.x + ox * cos + oz * sin;
    const sy = this.pos.y + 1.24 * s;
    const sz = this.pos.z - ox * sin + oz * cos;
    // 枪口闪光
    this.muzzleT = 0.08;
    this.muzzleFlash.visible = true;
    this.muzzleFlash.scale.setScalar(0.85 + Math.random() * 0.5);
    this.muzzleFlash.rotation.z = Math.random() * Math.PI;
    const ex = ctx.player.x + (Math.random() - 0.5) * (hit ? 0.6 : 3.2);
    const ey = ctx.player.y + 1.3 + (Math.random() - 0.5) * (hit ? 0.5 : 2.4);
    const ez = ctx.player.z + (Math.random() - 0.5) * (hit ? 0.6 : 3.2);
    ctx.tracer(sx, sy, sz, ex, ey, ez, 0xffb4a0);
    ctx.audio.playAt(this.isBoss ? "shootShotgun" : "shootSmg", sx, sz, ctx.audioPlayer, 50, 0.5);
    if (hit) ctx.damagePlayer(this.def.dmg * this.dmgScale, sx, sz, this);
  }

  takeDamage(d) {
    if (!this.alive || this.dying > 0 || this.spawnT > 0) return false;
    this.hp -= d;
    this.flash = 1;
    if (this.hp <= 0) {
      this.alive = false;
      this.dying = 0.8;
      return true;
    }
    return false;
  }

  dispose(world) {
    world.group.remove(this.model);
    this.model.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
  }
}
