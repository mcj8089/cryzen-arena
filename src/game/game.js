/**
 * 游戏主控：状态机（菜单/吸引模式/战斗/暂停/升级/结算）、波次、BOSS、
 * 弹道与命中、掉落、粒子、计分、存档、埋点、广告调用、调试钩子。
 */
import * as THREE from "three";
import { GAME_CONFIG } from "../../config/game.config.js";
import { buildWorld, rayHitWorld, rayHitBox } from "./world.js";
import { WEAPONS, WEAPON_ORDER } from "./weapons.js";
import { Bot } from "./enemies.js";
import { rollUpgradeChoices, getUpgrade } from "./upgrades.js";
import { Player } from "./player.js";

const TRACER_GEO = new THREE.BoxGeometry(0.05, 0.05, 1);
const ROCKET_GEO = new THREE.SphereGeometry(0.17, 8, 6);
const DEBRIS_GEO = new THREE.BoxGeometry(0.16, 0.16, 0.16);
const PICKUP_GEO = new THREE.BoxGeometry(0.5, 0.5, 0.5);
// 钻石（可拾取资源）：八面体宝石
const DIAMOND_GEO = new THREE.OctahedronGeometry(0.36, 0);
const DIAMOND_COLORS = [0x67e8f9, 0xf472b6, 0xfbbf24];

function fmtTime(s) {
  const v = Math.max(0, Math.floor(s || 0));
  const m = Math.floor(v / 60);
  const r = v % 60;
  return m + ":" + String(r).padStart(2, "0");
}

export class Game {
  constructor(opts) {
    this.cfg = GAME_CONFIG;
    this.renderer = opts.renderer;
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.ui = opts.ui;
    this.audio = opts.audio;
    this.input = opts.input;
    this.i18n = opts.i18n;
    this.ads = opts.ads;
    this.sdk = opts.sdk;

    this.world = buildWorld(this.scene);
    this.boxes = this.world.boxes;

    this.player = new Player(GAME_CONFIG, this.audio);
    this.player.game = this;
    this.player.buildViewModels(this.camera);

    this.bots = [];
    this.projectiles = [];
    this.tracers = [];
    this.pickups = [];
    this.diamonds = [];
    this.debris = [];

    this.state = "menu";
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.gems = 0;
    this.diamondT = 0;
    this.runTime = 0;
    this.spawnQueue = 0;
    this.spawnTimer = 0;
    this.waveActive = false;
    this.breakT = 0;
    this.nextEnemyShotAt = 0;
    this.bossRef = null;
    this.reviveUsed = false;
    this.shake = 0;
    this.hudT = 0;
    this.attractAngle = 0;
    this.t = 0;
    this.best = this.loadBest();
    this._spawnAttract();
  }

  /* ------------------------------------------------------------ 存档 */

  loadBest() {
    const d = { bestScore: 0, bestWave: 0, totalKills: 0, runs: 0 };
    try {
      const raw = localStorage.getItem(this.cfg.bestKey);
      if (!raw) return d;
      const obj = JSON.parse(raw);
      if (this.sdk && this.sdk.shield && this.sdk.shield.verify) {
        const r = this.sdk.shield.verify(obj, this.cfg.bestKey);
        if (r && r.tampered) return d;
      }
      return Object.assign(d, obj);
    } catch (e) {
      return d;
    }
  }

  saveBest() {
    try {
      localStorage.setItem(this.cfg.bestKey, JSON.stringify(this.best));
      if (this.sdk && this.sdk.shield && this.sdk.shield.save) {
        this.sdk.shield.save(this.best, this.cfg.bestKey);
      }
    } catch (e) {
      /* ignore */
    }
  }

  /* ------------------------------------------------------------ 实体池 */

  _acquire(list, create) {
    for (const it of list) {
      if (!it.active) return it;
    }
    const it = create();
    list.push(it);
    return it;
  }

  tracer(x0, y0, z0, x1, y1, z1, color) {
    const t = this._acquire(this.tracers, () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false });
      const mesh = new THREE.Mesh(TRACER_GEO, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, mat, active: false, life: 0 };
    });
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.max(0.001, Math.hypot(dx, dy, dz));
    t.mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    t.mesh.lookAt(x1, y1, z1);
    t.mesh.scale.set(1, 1, len);
    t.mat.color.setHex(color);
    t.mat.opacity = 0.85;
    t.mesh.visible = true;
    t.active = true;
    t.life = 0.11;
  }

  spawnDebris(x, y, z, color, count, power) {
    for (let i = 0; i < count; i++) {
      const d = this._acquire(this.debris, () => {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 1 });
        const mesh = new THREE.Mesh(DEBRIS_GEO, mat);
        mesh.visible = false;
        this.scene.add(mesh);
        return { mesh, mat, active: false, vx: 0, vy: 0, vz: 0, life: 0 };
      });
      d.mesh.position.set(x, y, z);
      d.mesh.scale.setScalar(0.6 + Math.random() * 0.9);
      d.mat.color.setHex(color);
      d.mat.opacity = 1;
      d.mesh.visible = true;
      d.active = true;
      d.life = 0.7 + Math.random() * 0.5;
      d.vx = (Math.random() - 0.5) * power;
      d.vy = Math.random() * power * 0.9 + 1.5;
      d.vz = (Math.random() - 0.5) * power;
    }
  }

  spawnPickup(x, z) {
    const p = this._acquire(this.pickups, () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      const mesh = new THREE.Mesh(PICKUP_GEO, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, mat, active: false, x: 0, z: 0, t: 0 };
    });
    p.x = x;
    p.z = z;
    p.t = 0;
    p.mesh.visible = true;
    p.active = true;
  }

  /* ------------------------------------------------------------ 钻石 */

  _activeDiamonds() {
    let n = 0;
    for (const d of this.diamonds) if (d.active) n += 1;
    return n;
  }

  /** 场地内找一个没被障碍/中央高台占住的点 */
  _openPoint() {
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 7 + Math.random() * 37;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      // 中央高台 13x13
      if (Math.abs(x) < 7.6 && Math.abs(z) < 7.6) continue;
      let blocked = false;
      for (const b of this.boxes) {
        if (x > b.x0 - 0.9 && x < b.x1 + 0.9 && z > b.z0 - 0.9 && z < b.z1 + 0.9) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, z };
    }
    return null;
  }

  spawnDiamond(x, z) {
    const c = this.cfg.pickups.diamond;
    if (this._activeDiamonds() >= c.cap) return null;
    const d = this._acquire(this.diamonds, () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
      const mesh = new THREE.Mesh(DIAMOND_GEO, mat);
      const spriteMat = new THREE.SpriteMaterial({
        map: this.world.glowTexture,
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
      const glow = new THREE.Sprite(spriteMat);
      glow.scale.set(1.9, 1.9, 1.9);
      mesh.add(glow);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.3,
        side: THREE.DoubleSide,
        depthWrite: false
      });
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.6, 20), haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = -0.62;
      mesh.add(halo);
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, mat, glowMat: spriteMat, haloMat, active: false, x: 0, z: 0, t: Math.random() * 6 };
    });
    const col = DIAMOND_COLORS[Math.floor(Math.random() * DIAMOND_COLORS.length)];
    d.x = x;
    d.z = z;
    d.t = Math.random() * 6;
    d.mat.color.setHex(col);
    d.glowMat.color.setHex(col);
    d.haloMat.color.setHex(col);
    d.mesh.visible = true;
    d.active = true;
    return d;
  }

  _scatterDiamonds() {
    const c = this.cfg.pickups.diamond;
    for (let i = 0; i < c.count; i++) {
      const p = this._openPoint();
      if (p) this.spawnDiamond(p.x, p.z);
    }
  }

  _updateDiamonds(dt) {
    const p = this.player;
    const c = this.cfg.pickups.diamond;
    for (const d of this.diamonds) {
      if (!d.active) continue;
      d.t += dt;
      d.mesh.position.set(d.x, 0.9 + Math.sin(d.t * 2.6) * 0.12, d.z);
      d.mesh.rotation.y += dt * 2.2;
      d.mesh.rotation.z = Math.sin(d.t * 1.5) * 0.16;
      d.haloMat.opacity = 0.2 + 0.16 * Math.abs(Math.sin(d.t * 2.4));
      if (this.state !== "playing") continue;
      const dx = p.pos.x - d.x;
      const dz = p.pos.z - d.z;
      const dist = Math.hypot(dx, dz) || 0.0001;
      if (dist < c.magnet) {
        d.x += (dx / dist) * dt * 9;
        d.z += (dz / dist) * dt * 9;
      }
      if (dist < c.radius) {
        d.active = false;
        d.mesh.visible = false;
        this.gems += 1;
        this.score += c.value;
        p.xp += c.xp;
        if (p.addUlt) p.addUlt(c.ult);
        this.audio.play("pickup", { volume: 0.72, rate: 1.24 });
        this.ui.toast(this.i18n.t("toast.diamond", { n: c.value }), "");
        this._checkLevel();
      }
    }
    // 定时补充，保证场上有钻可捡
    if (this.state === "playing") {
      this.diamondT -= dt;
      if (this.diamondT <= 0) {
        this.diamondT = c.respawnMs / 1000;
        const pt = this._openPoint();
        if (pt) this.spawnDiamond(pt.x, pt.z);
      }
    }
  }

  spawnProjectile(o) {
    const p = this._acquire(this.projectiles, () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xff9a5c });
      const mesh = new THREE.Mesh(ROCKET_GEO, mat);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.world.glowTexture, color: 0xff9a5c, transparent: true, opacity: 0.7, depthWrite: false }));
      glow.scale.set(1.6, 1.6, 1.6);
      mesh.add(glow);
      mesh.visible = false;
      this.scene.add(mesh);
      return { mesh, mat, active: false, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, speed: 20, damage: 10, splash: 3, owner: "player", life: 4 };
    });
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.dx = o.dx;
    p.dy = o.dy;
    p.dz = o.dz;
    p.speed = o.speed || 22;
    p.damage = o.damage;
    p.splash = o.splash || 3;
    p.owner = o.owner;
    p.life = 4;
    p.mat.color.setHex(o.owner === "player" ? 0xffb46b : 0xff6b6b);
    p.mesh.visible = true;
    p.active = true;
  }

  /* ------------------------------------------------------------ 状态切换 */

  clearCombat() {
    for (const b of this.bots) b.dispose(this.world);
    this.bots.length = 0;
    for (const p of this.projectiles) p.active = false;
    for (const t of this.tracers) t.active = false;
    for (const p of this.pickups) p.active = false;
    for (const d of this.diamonds) {
      d.active = false;
      d.mesh.visible = false;
    }
    for (const d of this.debris) d.active = false;
    this.bossRef = null;
  }

  showMenu() {
    this.state = "menu";
    this.clearCombat();
    this._spawnAttract();
    this.audio.startMusic("bgmMenu");
    this.input.setPlayActive(false);
    this.ui.showMenu({
      best: this.best,
      muted: this.audio.muted
    });
    if (this.sdk && this.sdk.track) this.sdk.track("menu", { lang: this.i18n.lang });
  }

  startRun() {
    this.state = "playing";
    this.clearCombat();
    const sp = this._spawnPointFar(null);
    // 相机 yaw 约定：面向 (dx,dz) 目标 => yaw = atan2(dx, dz)；出生面向场地中心
    this.player.reset(sp.x, sp.z, Math.atan2(-sp.x, -sp.z) + Math.PI);
    this.wave = 0;
    this.score = 0;
    this.kills = 0;
    this.gems = 0;
    this.diamondT = 0;
    this.runTime = 0;
    this.spawnQueue = 0;
    this.spawnTimer = 0;
    this.waveActive = false;
    this.breakT = 1.6; // 秒（与 dt 同单位）
    this.nextEnemyShotAt = 0;
    this.reviveUsed = false;
    this.shake = 0;
    if (this.ads && this.ads.resetRun) this.ads.resetRun();
    this._scatterDiamonds(); // 开局散布钻石
    this.audio.startMusic("bgmBattle");
    this.input.setPlayActive(true);
    this.input.requestLock();
    this.ui.showHud();
    if (this.sdk && this.sdk.trackStart) this.sdk.trackStart({ lang: this.i18n.lang, best: this.best.bestScore });
  }

  endRun() {
    // playing 或 paused（暂停中受致命伤）都允许进入结算
    if (this.state !== "playing" && this.state !== "paused") return;
    this.state = "gameover";
    this.input.setPlayActive(false);
    this.input.releaseLock();
    this.audio.stopMusic(0.6);
    this.audio.play("gameover", { volume: 0.9 });
    const isBest = this.score > this.best.bestScore;
    this.best.runs += 1;
    this.best.totalKills += this.kills;
    if (isBest) this.best.bestScore = Math.floor(this.score);
    this.best.bestWave = Math.max(this.best.bestWave, this.wave);
    this.saveBest();
    this.ui.showGameOver(
      {
        score: Math.floor(this.score),
        wave: this.wave,
        kills: this.kills,
        gems: this.gems,
        time: fmtTime(this.runTime),
        isBest: isBest,
        level: this.player.level
      },
      {
        revive: !!(this.ads && this.ads.canShow && this.ads.canShow("revive")) && !this.reviveUsed,
        double: !!(this.ads && this.ads.canShow && this.ads.canShow("doubleScore"))
      }
    );
    if (this.sdk && this.sdk.trackFail) {
      this.sdk.trackFail({ wave: this.wave, score: Math.floor(this.score), kills: this.kills, level: this.player.level });
    }
    if (this.ads && this.ads.canShow && this.ads.canShow("gameOver")) {
      this.ads.showInterstitial("gameOver", { wave: this.wave });
    }
  }

  async revive() {
    if (this.state !== "gameover") return;
    const ok = await this.ads.showRewarded("revive");
    if (!ok) return;
    this.reviveUsed = true;
    this.state = "playing";
    this.player.dead = false;
    this.player.hp = this.player.maxHp;
    this.player.invuln = 3;
    this.player.pos.y = 0.01;
    // 清场：把身边的敌人推远
    for (const b of this.bots) {
      if (!b.alive) continue;
      const d = Math.hypot(b.pos.x - this.player.pos.x, b.pos.z - this.player.pos.z);
      if (d < 14) {
        const a = Math.atan2(b.pos.z - this.player.pos.z, b.pos.x - this.player.pos.x);
        b.pos.x = this.player.pos.x + Math.cos(a) * 18;
        b.pos.z = this.player.pos.z + Math.sin(a) * 18;
      }
    }
    this.ui.hideGameOver();
    this.ui.showHud();
    this.audio.startMusic("bgmBattle");
    this.input.setPlayActive(true);
    this.input.requestLock();
    if (this.sdk && this.sdk.trackRevive) this.sdk.trackRevive({ wave: this.wave, ok: true });
  }

  async doubleScore() {
    if (this.state !== "gameover") return;
    const ok = await this.ads.showRewarded("doubleScore");
    if (!ok) return;
    this.score *= 2;
    if (this.score > this.best.bestScore) {
      this.best.bestScore = Math.floor(this.score);
      this.saveBest();
    }
    this.ui.updateGameOverScore(Math.floor(this.score), Math.floor(this.score) >= this.best.bestScore);
  }

  pause() {
    if (this.state !== "playing") return;
    this.state = "paused";
    this.input.setPlayActive(false);
    this.input.releaseLock();
    this.audio.duck(true);
    this.ui.showPause({ muted: this.audio.muted });
  }

  resume() {
    if (this.state !== "paused") return;
    this.state = "playing";
    this.input.setPlayActive(true);
    this.audio.duck(false);
    this.ui.hidePause();
    this.input.requestLock();
  }

  togglePause() {
    if (this.state === "playing") this.pause();
    else if (this.state === "paused") this.resume();
  }

  /* ------------------------------------------------------------ 波次 */

  _spawnPointFar(from) {
    const pts = this.world.spawnPoints;
    let best = pts[0];
    let bd = -1;
    for (let i = 0; i < 5; i++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      const d = from ? Math.hypot(p.x - from.x, p.z - from.z) : Math.random() * 40;
      if (d > bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  /**
   * 在玩家 [minD, maxD] 距离内挑一个「看得见」的出生点。
   * 原来一律用最远出生点（最远 84m），敌人要走 20 多秒才出现，玩家会觉得没刷怪。
   */
  _spawnPointNear(from, minD, maxD) {
    const pts = this.world.spawnPoints;
    let best = pts[0];
    let bestErr = Infinity;
    const want = (minD + maxD) / 2;
    for (let i = 0; i < 14; i++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      const d = Math.hypot(p.x - from.x, p.z - from.z);
      const err = Math.abs(d - want);
      if (d >= minD && d <= maxD) {
        // 视线检查：视线被墙挡住的点作为备选
        const dx = p.x - from.x;
        const dz = p.z - from.z;
        const len = Math.hypot(dx, dz) || 1;
        const hit = rayHitWorld(from.x, (from.y || 0) + 1.55, from.z, dx / len, 0, dz / len, d - 0.6, this.boxes);
        if (hit >= d - 0.6) return p;
      }
      if (err < bestErr) {
        bestErr = err;
        best = p;
      }
    }
    return best;
  }

  /** 指定点是否被障碍 / 中央高台占住（只看水平面） */
  _blockedAt(x, z, pad) {
    const q = this.boxes; // 收集时已过滤为障碍
    if (Math.abs(x) < 7.6 + pad && Math.abs(z) < 7.6 + pad) return true; // 中央高台 13x13
    for (const b of q) {
      if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return true;
    }
    return false;
  }

  /**
   * 在玩家视线前方（±30°）生成：玩家不用回头就能看到刷怪。
   * 原实现用固定出生环（半径 42），玩家在边上时敌人可能全在背后。
   */
  _spawnPointFront(from, minD, maxD) {
    const yaw = this.player.yaw;
    const fx = -Math.sin(yaw); // 相机前向
    const fz = -Math.cos(yaw);
    const sx = -fz; // 右手方向
    const sz = fx;
    for (let i = 0; i < 20; i++) {
      const dist = minD + Math.random() * (maxD - minD);
      const lat = (Math.random() * 2 - 1) * dist * 0.5; // 左右 ±30° 内散布
      const x = from.x + fx * dist + sx * lat;
      const z = from.z + fz * dist + sz * lat;
      if (Math.abs(x) > 46 || Math.abs(z) > 46) continue;
      if (this._blockedAt(x, z, 1.3)) continue;
      return { x, z };
    }
    return this._spawnPointNear(from, minD, maxD);
  }

  /** 当前波次的难度爬坡系数（超出数组长度取最后一项） */
  _ramp() {
    const r = this.cfg.waves.ramp;
    const i = Math.max(0, Math.min(r.dmg.length - 1, this.wave - 1));
    return { dmg: r.dmg[i], acc: r.acc[i], volleyMs: r.volleyMs[i] };
  }

  /** 全局开火闸门：限制全场敌人单位时间内的总射击次数（新手期 DPS 不爆炸） */
  tryEnemyShot() {
    if (this.t < this.nextEnemyShotAt) return false;
    this.nextEnemyShotAt = this.t + this._ramp().volleyMs / 1000;
    return true;
  }

  spawnEnemy(kind, x, z) {
    if (this.bots.length > 18) return null;
    const w = this.cfg.waves;
    const wave = Math.max(1, this.wave);
    const ramp = this._ramp();
    const bot = new Bot(kind, x, z, this.world, {
      hpScale: Math.pow(w.hpScale, wave - 1),
      dmgScale: Math.pow(w.dmgScale, wave - 1) * ramp.dmg,
      accScale: ramp.acc,
      speedScale: Math.min(1.6, Math.pow(w.speedScale, wave - 1))
    });
    this.bots.push(bot);
    return bot;
  }

  nextWave() {
    this.wave += 1;
    const w = this.cfg.waves;
    if (this.wave % w.bossEvery === 0) {
      // BOSS 波（远一点但仍在视野内）
      const sp = this._spawnPointFront(this.player.pos, 22, 34);
      const boss = this.spawnEnemy("boss", sp.x, sp.z);
      this.bossRef = boss;
      this.spawnQueue = 0;
      this.waveActive = true;
      this.ui.toast(this.i18n.t("wave.boss"), this.i18n.t("wave.start", { n: this.wave }));
      this.audio.play("bossRoar", { volume: 1 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        this.spawnEnemy("grunt", sp.x + Math.cos(a) * 6, sp.z + Math.sin(a) * 6);
      }
    } else {
      this.spawnQueue = Math.min(16, Math.round(w.baseCount + (this.wave - 1) * w.countPerWave));
      this.spawnTimer = 0.3;
      this.waveActive = true;
      this.ui.toast(this.i18n.t("wave.start", { n: this.wave }), this.i18n.t("wave.incoming"));
    }
    this.ui.setBossHp(null);
  }

  onWaveCleared() {
    this.waveActive = false;
    const w = this.cfg.waves;
    this.score += w.scoreWave;
    this.audio.play("waveClear", { volume: 0.9 });
    this.ui.toast(this.i18n.t("wave.cleared", { n: this.wave }), "");
    if (this.ads && this.ads.canShow && this.ads.canShow("waveClear") && this.wave % 3 === 0) {
      this.ads.showInterstitial("waveClear", { wave: this.wave });
    }
    // breakT 统一用「秒」：配置里是毫秒，这里换算，否则波次间隔会变成 56 分钟
    this.breakT = w.breakMs / 1000;
  }

  _aliveCount() {
    let n = 0;
    for (const b of this.bots) if (b.alive) n += 1;
    return n;
  }

  /* ------------------------------------------------------------ 战斗回调 */

  onBulletHit(bot, killed, head, point) {
    this.audio.play("hit", { volume: 0.5, rate: 1.1 + Math.random() * 0.2 });
    if (!killed) {
      this.spawnDebris(point.x, point.y, point.z, 0xffd98a, 2, 2.4);
      this.ui.hitMark(head);
      return;
    }
    this._handleKill(bot);
  }

  _handleKill(bot) {
    this.kills += 1;
    this.score += bot.def.score;
    this.player.xp += bot.def.xp;
    this.player.addUlt(this.cfg.ultimate.gainPerKill);
    this.audio.playAt("enemyDie", bot.pos.x, bot.pos.z, this.player, 55, 0.8);
    this.spawnDebris(bot.pos.x, bot.pos.y + 1.1 * bot.scale, bot.pos.z, bot.def.color, bot.isBoss ? 22 : 8, bot.isBoss ? 9 : 5);
    if (bot.isBoss) {
      this.bossRef = null;
      this.ui.toast(this.i18n.t("feed.boss"), "");
      this.ui.setBossHp(null);
      this.shake = Math.max(this.shake, 0.5);
    } else {
      this.ui.pushFeed(this.i18n.t("feed.kill", { enemy: this.i18n.t("enemy." + bot.kind) }));
      if (Math.random() < this.cfg.pickups.dropChance) {
        this.spawnPickup(bot.pos.x, bot.pos.z);
      }
    }
    this._checkLevel();
  }

  _checkLevel() {
    const p = this.player;
    let need = Math.round(this.cfg.level.xpBase * Math.pow(this.cfg.level.xpGrowth, p.level - 1));
    while (p.xp >= need) {
      p.xp -= need;
      p.level += 1;
      need = Math.round(this.cfg.level.xpBase * Math.pow(this.cfg.level.xpGrowth, p.level - 1));
      this._openUpgrade();
    }
  }

  _openUpgrade() {
    this.state = "upgrade";
    this.input.setPlayActive(false);
    this.input.releaseLock();
    this.audio.play("levelup", { volume: 1 });
    const choices = rollUpgradeChoices(this.player, this.cfg.level.cards);
    this.ui.showUpgrade(choices, (key) => {
      const u = getUpgrade(key);
      if (u) {
        u.apply(this.player);
        this.player.upgradeCount[key] = (this.player.upgradeCount[key] || 0) + 1;
        if (key.indexOf("wep.") === 0) {
          const wpn = this.player.weaponByUpgradeKey[key];
          if (wpn) {
            this.player.switchTo(wpn);
            this.ui.toast(this.i18n.t("weapon.unlocked", { name: this.i18n.t("weapon." + wpn) }), "");
          }
        }
      }
      if (this.sdk && this.sdk.trackCustom) this.sdk.trackCustom("upgrade", { key: key, level: this.player.level });
      this.state = "playing";
      this.input.setPlayActive(true);
      this.input.requestLock();
      this.ui.hideUpgrade();
    });
    this.ui.toast(this.i18n.t("toast.levelup", { n: this.player.level }), "");
  }

  onUltimateReady() {
    this.ui.toast(this.i18n.t("toast.ultReady"), "");
    this.audio.play("ultReady", { volume: 0.8 });
  }

  onUltimateActivated() {
    this.ui.toast(this.i18n.t("toast.ultActive"), "");
    this.shake = Math.max(this.shake, 0.45);
    const p = this.player;
    const u = this.cfg.ultimate;
    for (const b of this.bots) {
      if (!b.alive || b.dying > 0) continue;
      const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
      if (d < u.shockRadius) {
        const falloff = 1 - d / u.shockRadius;
        const killed = b.takeDamage(u.shockDamage * (0.45 + 0.55 * falloff));
        this.spawnDebris(b.pos.x, b.pos.y + 1, b.pos.z, 0x67e8f9, 4, 4);
        if (killed) this._handleKill(b);
      }
    }
    this.spawnDebris(p.pos.x, p.pos.y + 0.4, p.pos.z, 0x67e8f9, 14, 7);
  }

  onUltimateEnd() {
    /* HUD 自动反映 */
  }

  onPlayerHurt() {
    this.ui.hitFlash();
    if (this.player.hp > 0 && this.player.hp < this.player.maxHp * 0.3) {
      this.ui.setLowHp(true);
    }
  }

  // 玩家死亡：立即进入结算（暂停中受到致命伤也要能结算）
  onPlayerDead() {
    if (this.player.dead) this.endRun();
  }

  onBossSummon(boss) {
    this.ui.toast(this.i18n.t("enemy.grunt") + " ×2", "");
  }

  onBossStomp(boss) {
    this.shake = Math.max(this.shake, 0.3);
    this.spawnDebris(boss.pos.x, boss.pos.y + 0.3, boss.pos.z, 0xf06595, 8, 5);
  }

  /* ------------------------------------------------------------ 视线 */

  hasLOS(x0, y0, z0, x1, y1, z1) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.001) return true;
    const d = rayHitWorld(x0, y0, z0, dx / len, dy / len, dz / len, len, this.boxes);
    return d >= len - 0.01;
  }

  damagePlayer(dmg, fromX, fromZ, bot) {
    if (this.state !== "playing") return;
    const hpBefore = this.player.hp;
    this.player.damage(dmg);
    // 受击方向提示：被背后的敌人打中时也能知道该往哪转身
    if (this.player.hp < hpBefore && typeof fromX === "number" && typeof fromZ === "number" && this.ui.showDamageFrom) {
      const p = this.player;
      const dx = fromX - p.pos.x;
      const dz = fromZ - p.pos.z;
      const yaw = p.yaw;
      const fx = -Math.sin(yaw); // 相机前向
      const fz = -Math.cos(yaw);
      const rx = Math.cos(yaw); // 右手方向
      const rz = -Math.sin(yaw);
      const rel = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      this.ui.showDamageFrom(rel);
    }
    if (this.player.dead) this.endRun();
  }

  /* ------------------------------------------------------------ 吸引模式 */

  _spawnAttract() {
    const kinds = ["grunt", "runner", "gunner", "grunt", "gunner", "runner", "grunt"];
    for (const k of kinds) {
      const a = Math.random() * Math.PI * 2;
      const r = 12 + Math.random() * 22;
      this.spawnEnemy(k, Math.cos(a) * r, Math.sin(a) * r);
    }
  }

  _updateAttract(dt) {
    const r = this.cfg.render;
    this.attractAngle += r.attractSpeed * dt;
    const x = Math.cos(this.attractAngle) * r.attractRadius;
    const z = Math.sin(this.attractAngle) * r.attractRadius;
    this.camera.position.set(x, r.attractHeight, z);
    this.camera.lookAt(0, 2.2, 0);
    this._updateBots(dt, true);
  }

  /* ------------------------------------------------------------ 主循环 */

  update(dt) {
    this.t += dt;
    this.world.update(dt, this.t);

    if (this.state === "menu") {
      this._updateAttract(dt);
    } else if (this.state === "playing") {
      this._updatePlaying(dt);
    }

    // 弹道/粒子在任何可见状态下都衰减
    this._updateProjectiles(dt);
    this._updateTracers(dt);
    this._updateDebris(dt);
    this._updatePickups(dt);
    this._updateDiamonds(dt);
  }

  _updatePlaying(dt) {
    const cfg = this.cfg;
    const p = this.player;

    this.runTime += dt;
    this.score += cfg.waves.scoreSurvivePerSec * dt;

    p.update(dt, this.input, this.camera, { boxes: this.boxes, bots: this.bots, game: this });

    // 屏幕震动
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 1.6);
      const s = this.shake * 0.12;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }

    if (p.dead) {
      this.endRun();
      return;
    }

    this._updateBots(dt, false);

    // 敌人清理
    for (let i = this.bots.length - 1; i >= 0; i--) {
      const b = this.bots[i];
      if (!b.alive && b.dying <= 0) {
        b.dispose(this.world);
        this.bots.splice(i, 1);
      }
    }

    // 波次逻辑
    if (this.waveActive) {
      // 先补完待生成队列，再判断是否清场：
      // 否则 nextWave() 刚置 waveActive=true、场上还没敌人时，
      // 下一帧就会被判定「本波已清空」，敌人永远刷不出来（波次还会自己狂涨）。
      if (this.spawnQueue > 0) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0 && this._aliveCount() < cfg.waves.maxAlive) {
          this.spawnTimer = 0.5;
          this.spawnQueue -= 1;
          const sp = this._spawnPointFront(p.pos, 16, 30);
          const kinds = this.wave >= 3 ? ["grunt", "runner", "gunner"] : this.wave >= 2 ? ["grunt", "runner"] : ["grunt"];
          this.spawnEnemy(kinds[Math.floor(Math.random() * kinds.length)], sp.x, sp.z);
        }
      } else if (this._aliveCount() === 0) {
        this.onWaveCleared();
      }
    } else {
      this.breakT -= dt;
      this.ui.setNextWave(Math.ceil(this.breakT));
      if (this.breakT <= 0) this.nextWave();
    }

    // HUD 节流刷新
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.ui.updateHud({
        hp: Math.ceil(p.hp),
        maxHp: Math.round(p.maxHp),
        ammo: p.mags[p.cur],
        magSize: p.magSize(),
        weaponKey: p.cur,
        reloadPct: p.reloading > 0 ? 1 - p.reloading / (this._reloadTotal() || 1) : 0,
        wave: this.wave,
        rivals: this._aliveCount() + this.spawnQueue,
        gems: this.gems,
        score: Math.floor(this.score),
        kills: this.kills,
        level: p.level,
        xpPct: p.xp / Math.round(cfg.level.xpBase * Math.pow(cfg.level.xpGrowth, p.level - 1)),
        ultPct: p.ult / cfg.ultimate.max,
        ultActive: p.ultActive,
        invuln: p.invuln > 0
      });
    }
    if (this.bossRef && this.bossRef.alive) {
      this.ui.setBossHp(Math.max(0, this.bossRef.hp / this.bossRef.maxHp));
    } else if (this.bossRef && !this.bossRef.alive) {
      this.ui.setBossHp(null);
    }
  }

  _reloadTotal() {
    return WEAPONS[this.player.cur].reload / this.player.mult.reload;
  }

  _updateBots(dt, attract) {
    const ctx = {
      player: this.player.pos,
      playerY: this.player.pos.y,
      boxes: this.boxes,
      gravity: this.cfg.player.gravity,
      attract: attract,
      bots: this.bots,
      audio: this.audio,
      audioPlayer: attract
        ? { x: this.camera.position.x, z: this.camera.position.z, yaw: Math.PI / 2 - this.attractAngle }
        : this.player,
      hasLOS: (a, b, c, d, e, f) => this.hasLOS(a, b, c, d, e, f),
      tracer: (x0, y0, z0, x1, y1, z1, col) => this.tracer(x0, y0, z0, x1, y1, z1, col),
      damagePlayer: (d, x, z, bot) => this.damagePlayer(d, x, z, bot),
      spawnEnemy: (kind, x, z) => this.spawnEnemy(kind, x, z),
      tryEnemyShot: () => this.tryEnemyShot(),
      onBossSummon: (b) => this.onBossSummon(b),
      onBossStomp: (b) => this.onBossStomp(b)
    };
    for (const b of this.bots) b.update(dt, ctx);
  }

  _updateProjectiles(dt) {
    const p = this.player;
    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      pr.life -= dt;
      const step = pr.speed * dt;
      const nx = pr.x + pr.dx * step;
      const ny = pr.y + pr.dy * step;
      const nz = pr.z + pr.dz * step;
      let hit = false;
      // 世界
      const dw = rayHitWorld(pr.x, pr.y, pr.z, pr.dx, pr.dy, pr.dz, step, this.boxes);
      if (dw <= step) hit = true;
      // 地面
      if (ny <= 0.12) hit = true;
      // 实体
      if (!hit && pr.owner === "player") {
        for (const b of this.bots) {
          if (!b.alive || b.dying > 0 || b.spawnT > 0) continue;
          const cy = b.pos.y + b.height * 0.5;
          const d = rayHitBox(pr.x, pr.y, pr.z, pr.dx, pr.dy, pr.dz, b.pos.x, cy, b.pos.z, b.radius + 0.15, b.height * 0.5, b.radius + 0.15, step);
          if (d <= step) {
            hit = true;
            break;
          }
        }
      } else if (!hit && pr.owner === "enemy") {
        const dx = p.pos.x - pr.x;
        const dz = p.pos.z - pr.z;
        if (dx * pr.dx + dz * pr.dz > 0) {
          const dist = Math.abs(dx * pr.dz - dz * pr.dx) / Math.max(0.001, Math.hypot(pr.dx, pr.dz));
          const along = Math.hypot(pr.dx * step, pr.dz * step);
          if (dist < 0.7 && along > 0.001) hit = true;
        }
      }
      pr.x = nx;
      pr.y = ny;
      pr.z = nz;
      pr.mesh.position.set(pr.x, pr.y, pr.z);
      if (hit || pr.life <= 0) {
        pr.active = false;
        pr.mesh.visible = false;
        this._explode(pr.x, pr.y, pr.z, pr.damage, pr.splash, pr.owner);
      }
    }
  }

  _explode(x, y, z, damage, splash, owner) {
    this.audio.playAt("explosion", x, z, this.player, 70, 1);
    this.spawnDebris(x, y, z, 0xff8c42, 9, 6);
    const pd = Math.hypot(this.player.pos.x - x, this.player.pos.z - z);
    if (pd < 14) this.shake = Math.max(this.shake, (1 - pd / 14) * 0.5);
    if (owner === "player") {
      for (const b of this.bots) {
        if (!b.alive || b.dying > 0) continue;
        const d = Math.hypot(b.pos.x - x, b.pos.z - z, (b.pos.y + 1) - y);
        if (d < splash) {
          const falloff = 1 - d / splash;
          const killed = b.takeDamage(damage * (0.4 + 0.6 * falloff));
          if (killed) this._handleKill(b);
        }
      }
    } else if (this.state === "playing") {
      const d = Math.hypot(this.player.pos.x - x, this.player.pos.z - z);
      if (d < splash) {
        const falloff = 1 - d / splash;
        this.player.damage(damage * (0.4 + 0.6 * falloff));
        if (this.player.dead) this.endRun();
      }
    }
  }

  _updateTracers(dt) {
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.life -= dt;
      t.mat.opacity = Math.max(0, t.life / 0.11) * 0.95;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
      }
    }
  }

  _updateDebris(dt) {
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life -= dt;
      d.vy -= 18 * dt;
      d.mesh.position.x += d.vx * dt;
      d.mesh.position.y += d.vy * dt;
      d.mesh.position.z += d.vz * dt;
      if (d.mesh.position.y < 0.08) {
        d.mesh.position.y = 0.08;
        d.vy = Math.abs(d.vy) * 0.35;
        d.vx *= 0.6;
        d.vz *= 0.6;
      }
      d.mesh.rotation.x += dt * 6;
      d.mesh.rotation.y += dt * 4;
      const k = Math.max(0, d.life / 0.9);
      d.mat.opacity = k;
      d.mesh.scale.setScalar(Math.max(0.05, k));
      if (d.life <= 0) {
        d.active = false;
        d.mesh.visible = false;
      }
    }
  }

  _updatePickups(dt) {
    const p = this.player;
    for (const pk of this.pickups) {
      if (!pk.active) continue;
      pk.t += dt;
      pk.mesh.position.set(pk.x, 0.7 + Math.sin(pk.t * 3) * 0.15, pk.z);
      pk.mesh.rotation.y += dt * 2.4;
      const dx = p.pos.x - pk.x;
      const dz = p.pos.z - pk.z;
      const d = Math.hypot(dx, dz);
      if (this.state === "playing" && d < this.cfg.pickups.magnet) {
        pk.x += (dx / d) * dt * 6;
        pk.z += (dz / d) * dt * 6;
      }
      if (this.state === "playing" && d < 1.3) {
        pk.active = false;
        pk.mesh.visible = false;
        const heal = this.cfg.pickups.heal;
        const before = p.hp;
        p.heal(heal);
        this.audio.play("pickup", { volume: 0.9 });
        this.ui.toast(this.i18n.t("toast.heal", { n: Math.round(p.hp - before) }), "");
      }
    }
  }

  /* ------------------------------------------------------------ 调试 / 分享 */

  forceBoss() {
    if (this.state !== "playing") return;
    this.spawnQueue = 0;
    for (const b of this.bots) {
      if (!b.alive) continue;
      b.alive = false;
      b.dying = 0.01;
    }
    const sp = this._spawnPointFront(this.player.pos, 22, 34);
    const boss = this.spawnEnemy("boss", sp.x, sp.z);
    this.bossRef = boss;
    this.waveActive = true;
    // HUD 波次号同步为 BOSS 波（调试/截图用）
    this.wave = Math.max(this.wave, this.cfg.waves.bossEvery || 5);
    this.ui.setNextWave(0); // 隐藏波间倒计时
    this.ui.toast(this.i18n.t("wave.boss"), this.i18n.t("wave.start", { n: this.wave }));
    this.audio.play("bossRoar", { volume: 1 });
    this.ui.setBossHp(1);
  }

  sharePayload(name) {
    const nm = (name || "").trim() || this.i18n.t("share.namePlaceholder");
    const url = this.cfg.share.url || (typeof location !== "undefined" ? location.href : "");
    const text = this.i18n.t("share.text", {
      name: nm,
      score: Math.floor(this.score),
      wave: this.wave,
      kills: this.kills
    });
    return { url: url, text: text };
  }

  installDebug() {
    const self = this;
    window.__CRYZEN__ = {
      game: this,
      get state() {
        return self.state;
      },
      start: () => this.startRun(),
      menu: () => this.showMenu(),
      boss: () => this.forceBoss(),
      ult: () => {
        this.player.ult = this.cfg.ultimate.max;
      },
      level: () => this._openUpgrade(),
      killAll: () => {
        for (const b of this.bots) {
          if (b.alive) {
            b.takeDamage(99999);
            this._handleKill(b);
          }
        }
      },
      wave: () => this.wave,
      score: () => Math.floor(this.score),
      gems: () => this.gems,
      diamonds: () => this._activeDiamonds()
    };
  }
}
