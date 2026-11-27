/**
 * Local ad fallback used when window.GameSDK is missing.
 * Same public surface as SDK.ads: canShow / showRewarded / showInterstitial.
 */
export class Ads {
  constructor(config, i18n) {
    this.cfg = config;
    this.i18n = i18n;
    this.provider = null;
    this.ready = false;
    this.overlay = null;
    this.onAdStart = null;
    this.onAdEnd = null;
    this.usage = {};
    this.lastShown = {};
    this.playCount = 0;
    this.levelCount = 0;
  }

  bindOverlay(overlay) {
    this.overlay = overlay;
  }

  get enabled() {
    return !!this.cfg.enabled && this.cfg.provider !== "none";
  }

  async init() {
    if (!this.enabled) {
      this.ready = false;
      return;
    }
    try {
      this.provider = await this._createProvider(this.cfg.provider);
      this.ready = !!this.provider;
    } catch (e) {
      console.warn("[Ads] provider unavailable:", e);
      this.ready = false;
    }
  }

  resetRun() {
    this.usage = {};
    this.playCount += 1;
    this.levelCount = 0;
  }

  onLevelCleared() {
    this.levelCount += 1;
  }

  canShow(name) {
    if (!this.enabled || !this.ready) return false;
    const p = this.cfg.placements[name];
    if (!p || p.enabled === false) return false;
    const used = this.usage[name] || 0;
    if (p.maxPerRun != null && used >= p.maxPerRun) return false;
    const last = this.lastShown[name] || 0;
    if (p.cooldownMs && Date.now() - last < p.cooldownMs) return false;
    if (p.format === "interstitial" && p.everyNLevels) {
      if (this.levelCount === 0 || this.levelCount % p.everyNLevels !== 0) return false;
    }
    return true;
  }

  async showRewarded(name) {
    if (!this.canShow(name)) return false;
    this.usage[name] = (this.usage[name] || 0) + 1;
    this.lastShown[name] = Date.now();
    this._fireStart();
    let granted = false;
    try {
      const res = await this._withTimeout(this.provider.rewarded(name), this.cfg.global.fillTimeoutMs);
      granted = res === true || res === "granted";
    } catch (e) {
      console.warn("[Ads] rewarded failed:", e);
    }
    this._fireEnd();
    return granted;
  }

  async showInterstitial(name, ctx) {
    if (!this.canShow(name)) return false;
    this.usage[name] = (this.usage[name] || 0) + 1;
    this.lastShown[name] = Date.now();
    this._fireStart();
    try {
      await this._withTimeout(this.provider.interstitial(name, ctx || {}), this.cfg.global.fillTimeoutMs);
    } catch (e) {
      console.warn("[Ads] interstitial failed:", e);
    }
    this._fireEnd();
    return true;
  }

  _fireStart() {
    if (this.cfg.global.muteAudioDuringAd && this.onAdStart) this.onAdStart();
  }

  _fireEnd() {
    if (this.cfg.global.muteAudioDuringAd && this.onAdEnd) this.onAdEnd();
  }

  _withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      let done = false;
      const t = setTimeout(() => {
        if (!done) {
          done = true;
          reject(new Error("ad-timeout"));
        }
      }, ms);
      Promise.resolve(promise).then(
        (v) => {
          if (!done) {
            done = true;
            clearTimeout(t);
            resolve(v);
          }
        },
        (e) => {
          if (!done) {
            done = true;
            clearTimeout(t);
            reject(e);
          }
        }
      );
    });
  }

  async _createProvider(kind) {
    if (kind === "mock") return this._mockProvider();
    if (kind === "poki") {
      await this._loadScript(this.cfg.providerConfig.poki.sdkUrl);
      if (!window.PokiSDK) throw new Error("PokiSDK missing");
      if (window.PokiSDK.init) await window.PokiSDK.init();
      return {
        rewarded: async () => (await window.PokiSDK.rewardedBreak()) !== false,
        interstitial: async () => {
          if (window.PokiSDK.commercialBreak) await window.PokiSDK.commercialBreak();
        }
      };
    }
    if (kind === "crazygames") {
      await this._loadScript(this.cfg.providerConfig.crazygames.sdkUrl);
      const sdk = window.CrazyGames && window.CrazyGames.SDK;
      if (!sdk) throw new Error("CrazyGames SDK missing");
      return {
        rewarded: async () => {
          await sdk.ad.requestAd("rewarded");
          return true;
        },
        interstitial: async () => {
          await sdk.ad.requestAd("midgame");
        }
      };
    }
    if (kind === "custom") {
      const c = this.cfg.providerConfig.custom;
      if (c.scriptUrl) await this._loadScript(c.scriptUrl);
      const adapter = window[c.adapterGlobal];
      if (!adapter) throw new Error("custom ad adapter missing: " + c.adapterGlobal);
      return {
        rewarded: async (name) => adapter.showRewarded(this.cfg.placements[name] && this.cfg.placements[name].id),
        interstitial: async (name) =>
          adapter.showInterstitial(this.cfg.placements[name] && this.cfg.placements[name].id)
      };
    }
    throw new Error("unknown ad provider: " + kind);
  }

  _mockProvider() {
    const self = this;
    const run = (text) =>
      new Promise((resolve) => {
        if (self.overlay) self.overlay.show(text || self.i18n.t("ads.playing"));
        setTimeout(() => {
          if (self.overlay) self.overlay.hide();
          resolve(true);
        }, self.cfg.global.simulateMs);
      });
    return {
      rewarded: () => run(self.i18n.t("ads.playing")),
      interstitial: () => run(self.i18n.t("ads.playing")).then(() => true)
    };
  }

  _loadScript(url) {
    return new Promise((resolve, reject) => {
      if (!url) return resolve();
      const s = document.createElement("script");
      s.src = url;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error("script failed: " + url));
      document.head.appendChild(s);
    });
  }
}
