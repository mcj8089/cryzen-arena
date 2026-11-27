/**
 * WebAudio 管理器：加载原创 wav 音效/音乐，支持按世界坐标的声像与衰减。
 * 浏览器阻止音频时全部静默降级，不影响游戏。
 */
export class AudioManager {
  constructor(config) {
    this.cfg = config;
    this.ctx = null;
    this.gainMaster = null;
    this.gainMusic = null;
    this.gainSfx = null;
    this.gainAmbience = null;
    this.buffers = {};
    this.unlocked = false;
    this.muted = false;
    this.currentMusic = null;
    this.ambience = null;
    this.pendingMusic = null;
    this.musicName = null;
    this.stepTimer = 0;
    this.lastShotAt = -1;
    try {
      const settings = JSON.parse(localStorage.getItem(config.settingsKey) || "{}");
      this.muted = !!settings.muted;
    } catch (e) {
      /* ignore */
    }
  }

  async init(urls, onProgress) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.gainMaster = this.ctx.createGain();
      this.gainMusic = this.ctx.createGain();
      this.gainSfx = this.ctx.createGain();
      this.gainAmbience = this.ctx.createGain();
      this.gainMusic.gain.value = this.cfg.audio.musicVolume;
      this.gainSfx.gain.value = this.cfg.audio.sfxVolume;
      this.gainAmbience.gain.value = this.cfg.audio.ambientVolume;
      this.gainMaster.gain.value = this.muted ? 0 : this.cfg.audio.masterVolume;
      this.gainMusic.connect(this.gainMaster);
      this.gainSfx.connect(this.gainMaster);
      this.gainAmbience.connect(this.gainMaster);
      this.gainMaster.connect(this.ctx.destination);

      const entries = Object.entries(urls || {});
      let done = 0;
      await Promise.all(
        entries.map(async ([key, url]) => {
          try {
            const res = await fetch(url);
            const arr = await res.arrayBuffer();
            this.buffers[key] = await this.ctx.decodeAudioData(arr.slice(0));
          } catch (e) {
            console.warn("[Audio] could not load", key, e && e.message);
          }
          done += 1;
          if (onProgress) onProgress(done / entries.length);
        })
      );
    } catch (e) {
      console.warn("[Audio] unavailable:", e);
      this.ctx = null;
    }
  }

  unlock() {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    this.unlocked = true;
    if (this.pendingMusic) {
      const name = this.pendingMusic;
      this.pendingMusic = null;
      this.startMusic(name, 1.4);
    }
    this.startAmbience();
  }

  has(name) {
    return !!this.buffers[name];
  }

  play(name, opts) {
    if (!this.ctx || !this.buffers[name]) return null;
    const o = opts || {};
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[name];
      const gain = this.ctx.createGain();
      const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
      const vol = o.volume == null ? 1 : o.volume;
      gain.gain.value = vol;
      src.playbackRate.value = o.rate == null ? 1 : o.rate;
      if (o.delay) src.start(this.ctx.currentTime + o.delay);
      else src.start();
      if (pan) {
        pan.pan.value = o.pan == null ? 0 : Math.max(-1, Math.min(1, o.pan));
        src.connect(gain).connect(pan).connect(this.gainSfx);
      } else {
        src.connect(gain).connect(this.gainSfx);
      }
      return { src, gain, pan };
    } catch (e) {
      return null;
    }
  }

  /**
   * 按世界坐标播放：相对玩家的距离衰减 + 左右声像。
   * player = { x, z, yaw }；maxDist 外完全静音。
   */
  playAt(name, x, z, player, maxDist, volume) {
    if (!this.ctx || !player) return this.play(name, { volume: volume == null ? 0.8 : volume });
    const dx = x - player.x;
    const dz = z - player.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist) return null;
    const k = Math.max(0, 1 - dist / maxDist);
    const rx = Math.cos(player.yaw);
    const rz = -Math.sin(player.yaw);
    const localX = dx * rx + dz * rz;
    const pan = dist < 0.001 ? 0 : Math.max(-1, Math.min(1, (localX / dist) * 0.9));
    const base = volume == null ? 0.85 : volume;
    return this.play(name, { volume: base * k * k, pan: pan });
  }

  startMusic(name, fade) {
    if (!this.buffers[name]) return;
    if (this.musicName === name && this.currentMusic) return;
    if (!this.unlocked) {
      this.pendingMusic = name;
      return;
    }
    const f = fade == null ? 1.2 : fade;
    this._fadeOutMusic(f);
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers[name];
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.gainMusic);
      src.start();
      gain.gain.linearRampToValueAtTime(this.cfg.audio.musicVolume, this.ctx.currentTime + f);
      this.currentMusic = { src, gain };
      this.musicName = name;
    } catch (e) {
      /* ignore */
    }
  }

  stopMusic(fade) {
    this.pendingMusic = null;
    this.musicName = null;
    this._fadeOutMusic(fade == null ? 0.8 : fade);
  }

  _fadeOutMusic(f) {
    const cur = this.currentMusic;
    if (!cur) return;
    this.currentMusic = null;
    try {
      const now = this.ctx.currentTime;
      cur.gain.gain.cancelScheduledValues(now);
      cur.gain.gain.setValueAtTime(cur.gain.gain.value, now);
      cur.gain.gain.linearRampToValueAtTime(0, now + Math.max(0.05, f));
      cur.src.stop(now + Math.max(0.06, f) + 0.03);
    } catch (e) {
      /* ignore */
    }
  }

  startAmbience() {
    if (!this.ctx || !this.buffers.ambience || this.ambience) return;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.buffers.ambience;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.gainAmbience);
      src.start();
      gain.gain.linearRampToValueAtTime(this.cfg.audio.ambientVolume, this.ctx.currentTime + 2.5);
      this.ambience = { src, gain };
    } catch (e) {
      /* ignore */
    }
  }

  setAmbienceLevel(level) {
    if (!this.ambience) return;
    try {
      this.ambience.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.4);
    } catch (e) {
      /* ignore */
    }
  }

  /** 脚步节奏：按移动距离触发。 */
  footstep(distance, sprinting) {
    this.stepTimer += distance;
    const interval = sprinting ? 1.7 : 2.4;
    if (this.stepTimer >= interval) {
      this.stepTimer = 0;
      this.play("step", { volume: sprinting ? 0.5 : 0.32, rate: 0.9 + Math.random() * 0.2 });
    }
  }

  setMuted(v) {
    this.muted = !!v;
    try {
      if (this.ctx) {
        this.gainMaster.gain.setTargetAtTime(this.muted ? 0 : this.cfg.audio.masterVolume, this.ctx.currentTime, 0.08);
      }
      const settings = JSON.parse(localStorage.getItem(this.cfg.settingsKey) || "{}");
      settings.muted = this.muted;
      localStorage.setItem(this.cfg.settingsKey, JSON.stringify(settings));
    } catch (e) {
      /* ignore */
    }
  }

  toggleMuted() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  duck(on) {
    if (!this.ctx) return;
    const target = on || this.muted ? 0 : this.cfg.audio.masterVolume;
    try {
      this.gainMaster.gain.setTargetAtTime(target, this.ctx.currentTime, 0.12);
    } catch (e) {
      /* ignore */
    }
  }

  dispose() {
    this.stopMusic(0.1);
    if (this.ambience) {
      try {
        this.ambience.src.stop();
      } catch (e) {
        /* ignore */
      }
      this.ambience = null;
    }
  }
}
