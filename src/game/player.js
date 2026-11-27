/**
 * 玩家：第一人称控制器（移动/跳跃/重力/碰撞）+ 武器系统 + 视角模型 + 终极技能。
 * 视角模型（枪）由 Box 程序化拼装，原创造型。
 */
import * as THREE from "three";
import { WEAPONS, WEAPON_ORDER, fireInterval } from "./weapons.js";
import { moveEntity, rayHitWorld, rayHitBox } from "./world.js";

const ULT_KEYS = { "wep.smg": "smg", "wep.shotgun": "shotgun", "wep.rifle": "rifle", "wep.rocket": "rocket" };

export class Player {
  constructor(config, audio) {
    this.cfg = config.player;
    this.ultCfg = config.ultimate;
    this.audio = audio;
    this.game = null;

    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = true;

    this.hp = this.cfg.maxHp;
    this.maxHp = this.cfg.maxHp;
    this.level = 1;
    this.xp = 0;
    this.dead = false;

    this.mult = { damage: 1, fireRate: 1, speed: 1, reload: 1, mag: 1, ultGain: 1, lifesteal: 0, armor: 1 };
    this.upgradeCount = {};
    this.owned = { pistol: true, smg: false, shotgun: false, rifle: false, rocket: false };
    this.weaponUnlockLevel = {};
    this.weaponByUpgradeKey = ULT_KEYS;
    for (const k of WEAPON_ORDER) this.weaponUnlockLevel[k] = WEAPONS[k].unlockLevel;

    this.cur = "pistol";
    this.mags = {};
    for (const k of WEAPON_ORDER) this.mags[k] = WEAPONS[k].mag;
    this.reloading = 0;
    this.switching = 0;
    this.pendingSwitch = null;
    this.fireTimer = 0;
    this.triggerWasDown = false;

    this.ult = 0;
    this.ultT = 0;

    this.invuln = 0;
    this.hitInvuln = 0;
    this.sinceDamage = 99;
    this.lastHurtDir = 0;

    this.bobT = 0;
    this.recoil = 0;
    this.recoilPitch = 0;
    this.muzzleFlash = 0;
    this.stepDist = 0;
    this.viewModels = null;
    this._v3 = new THREE.Vector3();
  }

  reset(x, z, yaw) {
    this.pos.x = x;
    this.pos.z = z;
    this.pos.y = 0.01;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.yaw = yaw == null ? Math.random() * Math.PI * 2 : yaw;
    this.pitch = 0;
    this.hp = this.cfg.maxHp;
    this.level = 1;
    this.xp = 0;
    this.dead = false;
    this.mult = { damage: 1, fireRate: 1, speed: 1, reload: 1, mag: 1, ultGain: 1, lifesteal: 0, armor: 1 };
    this.upgradeCount = {};
    this.owned = { pistol: true, smg: false, shotgun: false, rifle: false, rocket: false };
    this.cur = "pistol";
    for (const k of WEAPON_ORDER) this.mags[k] = WEAPONS[k].mag;
    this.reloading = 0;
    this.switching = 0;
    this.fireTimer = 0;
    this.ult = 0;
    this.ultT = 0;
    this.invuln = this.cfg.spawnInvuln;
    this.sinceDamage = 99;
    this.recoil = 0;
    this.recoilPitch = 0;
  }

  unlockWeapon(key) {
    if (!WEAPONS[key]) return;
    this.owned[key] = true;
    this.mags[key] = WEAPONS[key].mag;
  }

  magSize(key) {
    return Math.max(1, Math.round(WEAPONS[key || this.cur].mag * this.mult.mag));
  }

  get ultActive() {
    return this.ultT > 0;
  }

  get aimZoom() {
    const w = WEAPONS[this.cur];
    return this.aiming ? w.adsZoom : 1;
  }

  /* ------------------------------------------------------------ 输入动作 */

  startReload() {
    const w = WEAPONS[this.cur];
    if (this.reloading > 0 || this.mags[this.cur] >= this.magSize()) return;
    this.reloading = w.reload / this.mult.reload;
    this.audio.play("reload", { volume: 0.7 });
  }

  switchTo(key) {
    if (!this.owned[key] || key === this.cur || this.switching > 0) return;
    this.pendingSwitch = key;
    this.switching = 0.24;
    this.reloading = 0;
  }

  cycleWeapon(dir) {
    const avail = WEAPON_ORDER.filter((k) => this.owned[k]);
    if (avail.length < 2) return;
    const i = avail.indexOf(this.cur);
    this.switchTo(avail[(i + dir + avail.length) % avail.length]);
  }

  tryUltimate() {
    if (this.ult < this.ultCfg.max || this.ultT > 0 || this.dead) return false;
    this.ult = 0;
    this.ultT = this.ultCfg.duration;
    this.audio.play("ultFire", { volume: 1 });
    if (this.game) this.game.onUltimateActivated();
    return true;
  }

  addUlt(v) {
    if (this.ultT > 0) return;
    const before = this.ult;
    this.ult = Math.min(this.ultCfg.max, this.ult + v * this.mult.ultGain);
    if (before < this.ultCfg.max && this.ult >= this.ultCfg.max && this.game) {
      this.game.onUltimateReady();
    }
  }

  damage(d) {
    if (this.dead || this.invuln > 0) return;
    this.hp -= d * this.mult.armor;
    this.invuln = this.cfg.hitInvuln;
    this.sinceDamage = 0;
    this.audio.play("playerHurt", { volume: 0.8, rate: 0.96 + Math.random() * 0.1 });
    if (this.game) this.game.onPlayerHurt();
    if (this.hp <= 0) {
      this.hp = 0;
      this.dead = true;
      if (this.game && this.game.onPlayerDead) this.game.onPlayerDead();
    }
  }

  heal(n) {
    this.hp = Math.min(this.maxHp, this.hp + n);
  }

  /* ------------------------------------------------------------ 主更新 */

  update(dt, input, camera, ctx) {
    const cfg = this.cfg;
    this.sinceDamage += dt;
    this.invuln = Math.max(0, this.invuln - dt);
    if (this.ultT > 0) {
      this.ultT -= dt;
      if (this.ultT <= 0 && this.game) this.game.onUltimateEnd();
    }

    // 视角
    const look = input.consumeLook();
    const sens = cfg.sensitivity * (this.aiming ? 0.55 : 1) * (input.isTouch ? 1.4 : 1);
    this.yaw -= look.x * sens;
    this.pitch -= look.y * sens;
    this.pitch = Math.max(-cfg.pitchLimit, Math.min(cfg.pitchLimit, this.pitch));
    this.recoilPitch += (0 - this.recoilPitch) * Math.min(1, dt * 6);
    this.recoil = Math.max(0, this.recoil - dt * 5);

    // 移动
    const move = input.getMove();
    const sprinting = input.isSprinting() && move.z > 0.1;
    const ultSpeed = this.ultT > 0 ? this.ultCfg.speedMult : 1;
    const speed = (sprinting ? cfg.sprintSpeed : cfg.walkSpeed) * this.mult.speed * ultSpeed;
    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);
    const wishX = move.x * cosY - move.z * sinY;
    const wishZ = -move.x * sinY - move.z * cosY;
    const accel = this.grounded ? cfg.accel : cfg.airAccel;
    const k = Math.min(1, (accel * dt) / Math.max(1, speed));
    this.vel.x += (wishX * speed - this.vel.x) * k;
    this.vel.z += (wishZ * speed - this.vel.z) * k;
    this.vel.y -= cfg.gravity * dt;
    if (input.isJumpHeld() && this.grounded) {
      this.vel.y = cfg.jumpSpeed;
      this.grounded = false;
    }

    const before = { x: this.pos.x, z: this.pos.z };
    const res = moveEntity(this.pos, { x: this.vel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt }, cfg.radius, cfg.height, ctx.boxes);
    if (res.grounded && this.vel.y < 0) this.vel.y = 0;
    if (!res.grounded && this.pos.y <= 0.001) this.grounded = false;
    else this.grounded = res.grounded;

    const distMoved = Math.hypot(this.pos.x - before.x, this.pos.z - before.z);
    this.stepDist += distMoved;
    if (this.grounded && distMoved > 0.001) {
      this.audio.footstep(this.stepDist, sprinting);
      this.stepDist = 0;
    }

    // 回血
    if (this.sinceDamage > cfg.regenDelay && this.hp < this.maxHp && !this.dead) {
      this.hp = Math.min(this.maxHp, this.hp + cfg.regenRate * dt);
    }

    // 相机
    this.bobT += dt * (this.grounded ? Math.hypot(this.vel.x, this.vel.z) * 1.6 : 0);
    const bobAmp = Math.min(1, Math.hypot(this.vel.x, this.vel.z) / cfg.walkSpeed) * (sprinting ? 1.4 : 1);
    const bobY = Math.sin(this.bobT * 2) * 0.045 * bobAmp;
    const bobX = Math.cos(this.bobT) * 0.03 * bobAmp;
    camera.position.set(this.pos.x + bobX * cosY, this.pos.y + cfg.eye + bobY, this.pos.z - bobX * sinY);
    camera.rotation.order = "YXZ";
    camera.rotation.y = this.yaw;
    camera.rotation.x = this.pitch + this.recoilPitch;
    camera.rotation.z = Math.cos(this.bobT) * 0.006 * bobAmp;

    // 视角模型
    this._updateViewModel(dt, input, camera);

    // 装弹 / 切换
    if (this.switching > 0) {
      this.switching -= dt;
      if (this.switching <= 0 && this.pendingSwitch) {
        this.cur = this.pendingSwitch;
        this.pendingSwitch = null;
        this.fireTimer = 0.12;
        if (this.viewModels) this._showViewModel(this.cur);
      }
    }
    if (this.reloading > 0) {
      this.reloading -= dt;
      if (this.reloading <= 0) {
        this.reloading = 0;
        this.mags[this.cur] = this.magSize();
      }
    }

    // 开火
    if (this.dead) return;
    this.fireTimer -= dt;
    const w = WEAPONS[this.cur];
    const wantFire = input.fireDown;
    const edge = !w.auto && !this.triggerWasDown;
    this.triggerWasDown = wantFire;
    if (wantFire && (w.auto || edge) && this.fireTimer <= 0 && this.switching <= 0) {
      if (this.reloading > 0) {
        /* 装弹中不可射击 */
      } else if (this.mags[this.cur] <= 0) {
        this.startReload();
      } else {
        this._fire(w, camera, ctx);
      }
    }
  }

  get aiming() {
    return this._aiming || false;
  }

  /* ------------------------------------------------------------ 开火 */

  _fire(w, camera, ctx) {
    const ult = this.ultT > 0;
    if (!ult) this.mags[this.cur] -= 1;
    const rateMult = this.mult.fireRate * (ult ? this.ultCfg.fireRateMult : 1);
    this.fireTimer = fireInterval(w, rateMult);
    this.recoil = Math.min(1.4, this.recoil + w.kick * 0.5);
    this.recoilPitch += w.kick * 0.0018 * (this.aiming ? 0.6 : 1);
    this.muzzleFlash = 0.045;
    this.audio.play(w.sfx, { volume: 0.9, rate: 0.94 + Math.random() * 0.12 });

    const forward = this._v3.set(0, 0, 0);
    camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();
    const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const muzzle = camera.position.clone().addScaledVector(forward, 0.65).addScaledVector(right, 0.2).addScaledVector(up, -0.15);
    const dmgMult = this.mult.damage * (ult ? this.ultCfg.damageMult : 1);
    const spread = w.spread * (this.aiming ? 0.45 : 1) * (this.grounded ? 1 : 1.6);

    if (w.projectile) {
      const dir = forward.clone().addScaledVector(right, (Math.random() - 0.5) * spread * 2).addScaledVector(up, (Math.random() - 0.5) * spread * 2).normalize();
      ctx.game.spawnProjectile({
        owner: "player",
        x: muzzle.x,
        y: muzzle.y,
        z: muzzle.z,
        dx: dir.x,
        dy: dir.y,
        dz: dir.z,
        speed: 26,
        damage: w.damage * dmgMult,
        splash: w.splash
      });
      return;
    }

    for (let p = 0; p < w.pellets; p++) {
      const dir = forward
        .clone()
        .addScaledVector(right, (Math.random() - 0.5) * spread * 2)
        .addScaledVector(up, (Math.random() - 0.5) * spread * 2)
        .normalize();
      const dWorld = rayHitWorld(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, w.range, ctx.boxes);
      let bestDist = dWorld;
      let bestBot = null;
      let bestY = 0;
      for (const b of ctx.bots) {
        if (!b.alive || b.dying > 0 || b.spawnT > 0) continue;
        const cy = b.pos.y + b.height * 0.5;
        const d = rayHitBox(muzzle.x, muzzle.y, muzzle.z, dir.x, dir.y, dir.z, b.pos.x, cy, b.pos.z, b.radius, b.height * 0.5, b.radius, bestDist);
        if (d < bestDist) {
          bestDist = d;
          bestBot = b;
          bestY = muzzle.y + dir.y * d;
        }
      }
      const end = muzzle.clone().addScaledVector(dir, bestDist);
      ctx.game.tracer(muzzle.x, muzzle.y, muzzle.z, end.x, end.y, end.z, w.tracer);
      if (bestBot) {
        const head = bestY > bestBot.pos.y + bestBot.height * 0.78;
        const dmg = w.damage * dmgMult * (head ? 1.6 : 1);
        const killed = bestBot.takeDamage(dmg);
        if (this.mult.lifesteal > 0) this.heal(dmg * this.mult.lifesteal);
        this.addUlt(dmg * this.game.cfg.ultimate.gainPerDamage);
        ctx.game.onBulletHit(bestBot, killed, head, end);
      }
    }
  }

  /* ------------------------------------------------------------ 视角模型 */

  buildViewModels(parent) {
    this.viewModels = {};
    const mk = (parts, accent) => {
      const g = new THREE.Group();
      const dark = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, roughness: 0.55, metalness: 0.6 });
      const mid = new THREE.MeshStandardMaterial({ color: 0x49536b, roughness: 0.5, metalness: 0.55 });
      for (const p of parts) {
        const m = new THREE.Mesh(new THREE.BoxGeometry(p[0], p[1], p[2]), p[4] === 1 ? accent : p[4] === 2 ? mid : dark);
        m.position.set(p[3][0], p[3][1], p[3][2]);
        g.add(m);
      }
      return g;
    };
    const accent = new THREE.MeshStandardMaterial({ color: 0x67e8f9, emissive: 0x22d3ee, emissiveIntensity: 0.7, roughness: 0.4 });

    // 手枪
    this.viewModels.pistol = mk(
      [
        [0.09, 0.13, 0.3, [0, 0, 0], 2],
        [0.07, 0.16, 0.09, [0, -0.13, 0.08], 2],
        [0.03, 0.03, 0.1, [0, 0.02, -0.18], 1]
      ],
      accent
    );
    // 冲锋枪
    this.viewModels.smg = mk(
      [
        [0.1, 0.14, 0.52, [0, 0, -0.08], 2],
        [0.06, 0.2, 0.08, [0, -0.16, 0.02], 2],
        [0.05, 0.05, 0.22, [0, 0.01, -0.4], 2],
        [0.07, 0.09, 0.16, [0, -0.02, 0.2], 2],
        [0.02, 0.04, 0.06, [0, 0.09, -0.28], 1]
      ],
      accent
    );
    // 霰弹枪
    this.viewModels.shotgun = mk(
      [
        [0.13, 0.15, 0.62, [0, 0, -0.12], 2],
        [0.1, 0.1, 0.5, [0, -0.09, -0.14], 2],
        [0.07, 0.18, 0.1, [0, -0.16, 0.1], 2],
        [0.04, 0.04, 0.08, [0, 0.06, -0.44], 1]
      ],
      accent
    );
    // 狙击枪
    this.viewModels.rifle = mk(
      [
        [0.1, 0.13, 0.78, [0, 0, -0.2], 2],
        [0.05, 0.05, 0.5, [0, 0.02, -0.62], 2],
        [0.06, 0.2, 0.09, [0, -0.17, 0.06], 2],
        [0.04, 0.06, 0.2, [0, 0.12, -0.16], 2],
        [0.03, 0.03, 0.05, [0, 0.12, -0.26], 1]
      ],
      accent
    );
    // 火箭筒
    this.viewModels.rocket = mk(
      [
        [0.16, 0.16, 0.7, [0, 0, -0.14], 2],
        [0.13, 0.13, 0.1, [0, 0, 0.24], 2],
        [0.06, 0.16, 0.09, [0, -0.14, 0.12], 2],
        [0.02, 0.05, 0.14, [0.1, 0.1, -0.1], 1]
      ],
      accent
    );

    this.muzzleFlashMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.22),
      new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false })
    );
    for (const k in this.viewModels) {
      const vm = this.viewModels[k];
      vm.visible = false;
      vm.renderOrder = 10;
      parent.add(vm);
    }
    this._showViewModel(this.cur);
  }

  _showViewModel(key) {
    if (!this.viewModels) return;
    for (const k in this.viewModels) this.viewModels[k].visible = k === key;
  }

  _updateViewModel(dt, input, camera) {
    if (!this.viewModels) return;
    const vm = this.viewModels[this.cur];
    if (!vm) return;
    this._aiming = !!input.aimDown && this.switching <= 0 && !this.dead;
    const bob = Math.sin(this.bobT * 2) * 0.012;
    const sway = Math.sin(this.bobT) * 0.008;
    const lower = this.switching > 0 ? 0.5 : 0;
    const aimX = this.aiming ? 0 : 0.26;
    const aimY = this.aiming ? -0.18 : -0.24;
    vm.position.set(aimX + sway, aimY + bob - lower, -0.5 + (this.aiming ? 0.06 : 0));
    vm.rotation.set(this.recoil * 0.12, this.aiming ? 0 : -0.06 + sway * 2, 0);
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt);
    // 枪口火光挂在当前视图模型下
    if (!vm.parent) return;
    if (this.muzzleFlash > 0 && !this.muzzleFlashMesh.parent) {
      vm.add(this.muzzleFlashMesh);
      this.muzzleFlashMesh.position.set(0, 0.02, -0.72);
      this.muzzleFlashMesh.material.opacity = 0.9;
    } else if (this.muzzleFlash <= 0 && this.muzzleFlashMesh.parent) {
      vm.remove(this.muzzleFlashMesh);
    }
  }
}
