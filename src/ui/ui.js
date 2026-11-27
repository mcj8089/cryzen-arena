/**
 * 界面层：启动页 / 菜单 / HUD / 升级卡 / 暂停 / 结算 / 分享 / 玩法说明 /
 * 域名锁定遮罩 / 广告遮罩 / 触屏控件。文案全部走 i18n，无硬编码语言。
 */
import { i18n } from "../core/i18n.js";

const fmtTime = (seconds) => {
  const s = Math.max(0, Math.floor(seconds || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ":" + String(r).padStart(2, "0");
};

export class UI {
  constructor(root) {
    this.root = root || document.getElementById("ui-root");
    this.i18n = i18n;
    this.cb = {};
    this.toasts = [];
    this.feed = [];
    this.lowHp = false;
    this.muted = false;
    this.bossHp = null;
    this._build();
    this._bind();
    this.i18n.applyToDom(this.root);
  }

  t(key, vars) {
    return this.i18n.t(key, vars);
  }

  setCallbacks(cb) {
    this.cb = cb || {};
  }

  /* ================================================================ 构建 */

  _build() {
    this.root.innerHTML = `
      <div id="boot-screen" class="screen boot-screen">
        <div class="boot-grid"></div>
        <div class="boot-inner">
          <div class="boot-brand">CRYZEN<span>ARENA</span></div>
          <div class="boot-title" data-i18n="loading.title"></div>
          <div class="boot-track"><div class="boot-fill" id="boot-fill"></div></div>
          <div class="boot-meta"><span id="boot-pct">00</span><span data-i18n="loading.hint"></span></div>
        </div>
      </div>

      <div id="menu-screen" class="screen menu-screen hidden">
        <div class="menu-art" id="menu-art"></div>
        <div class="menu-veil"></div>
        <header class="menu-head">
          <div class="menu-brand">CRYZEN<span>ARENA</span></div>
          <div class="menu-head-actions">
            <button class="icon-btn" data-act="mute" type="button" data-i18n-aria="menu.sound">
              <span class="icon-slot" id="sound-icon"></span><span class="icon-label" id="sound-state"></span>
            </button>
          </div>
        </header>
        <div class="menu-body">
          <h1 class="menu-title">CRYZEN<span>ARENA</span></h1>
          <p class="menu-tagline" data-i18n="brand.tagline"></p>
          <p class="menu-story" data-i18n="brand.sub"></p>
          <div class="menu-cta">
            <button class="btn btn-primary" data-act="start" type="button">
              <span class="btn-corner">01</span>
              <span class="btn-label" data-i18n="menu.new"></span>
              <span class="btn-arrow">&#9654;</span>
            </button>
          </div>
          <div class="menu-links">
            <button class="link-btn" data-act="howto" type="button"><span>+</span><span data-i18n="menu.howto"></span></button>
            <button class="link-btn" data-act="share" type="button"><span>+</span><span data-i18n="menu.share"></span></button>
          </div>
          <div class="menu-best">
            <div class="best-head" data-i18n="menu.best"></div>
            <div class="best-row">
              <div class="best-cell"><b id="best-score">0</b><span data-i18n="menu.bestScore"></span></div>
              <div class="best-cell"><b id="best-wave">0</b><span data-i18n="menu.bestWave"></span></div>
              <div class="best-cell"><b id="best-kills">0</b><span data-i18n="menu.totalKills"></span></div>
              <div class="best-cell"><b id="best-runs">0</b><span data-i18n="menu.runs"></span></div>
            </div>
          </div>
        </div>
        <footer class="menu-foot"><span data-i18n="menu.foot"></span></footer>
      </div>

      <div id="hud" class="hud hidden">
        <div class="crosshair" id="crosshair"><span></span><span></span><span></span><span></span></div>
        <div class="hitmarker" id="hitmarker"></div>
        <div class="dmg-vignette" id="dmg-vignette"></div>
        <div class="dmg-arrow" id="dmg-arrow"></div>

        <div class="hud-topleft">
          <div class="hud-wave"><span class="k" data-i18n="hud.wave"></span><b id="hud-wave">1</b></div>
          <div class="hud-rivals"><span class="k" data-i18n="hud.rivals"></span><b id="hud-rivals">0</b></div>
        </div>

        <div class="hud-topright">
          <div class="hud-score"><span class="k" data-i18n="hud.score"></span><b id="hud-score">0</b></div>
          <div class="hud-kills"><span class="k" data-i18n="hud.kills"></span><b id="hud-kills">0</b></div>
          <div class="hud-gems"><span class="k" data-i18n="hud.gems"></span><b id="hud-gems">0</b></div>
        </div>

        <div class="boss-bar hidden" id="boss-bar">
          <span class="boss-name" data-i18n="hud.bossHp"></span>
          <div class="boss-track"><div class="boss-fill" id="boss-fill"></div></div>
        </div>

        <div class="wave-count hidden" id="wave-count"></div>
        <div class="toast-wrap" id="toast-wrap"></div>
        <div class="feed-wrap" id="feed-wrap"></div>

        <div class="hud-bottomleft">
          <div class="hp-row">
            <span class="hp-icon">&#10010;</span>
            <div class="hp-track"><div class="hp-fill" id="hp-fill"></div></div>
            <b class="hp-num" id="hp-num">100</b>
          </div>
          <div class="xp-row">
            <span class="lv-badge"><span data-i18n="hud.level"></span>&nbsp;<b id="hud-level">1</b></span>
            <div class="xp-track"><div class="xp-fill" id="xp-fill"></div></div>
          </div>
        </div>

        <div class="hud-bottomright">
          <div class="ammo-line">
            <b id="ammo-cur">12</b><span class="ammo-sep">/</span><span id="ammo-max">12</span>
          </div>
          <div class="weapon-name" id="weapon-name"></div>
          <div class="reload-hint hidden" id="reload-hint" data-i18n="hud.reloadHint"></div>
          <div class="reload-bar hidden" id="reload-bar"><div class="reload-fill" id="reload-fill"></div></div>
        </div>

        <div class="hud-ult">
          <div class="ult-ring" id="ult-ring">
            <svg viewBox="0 0 44 44"><circle class="ult-bg" cx="22" cy="22" r="19"></circle><circle class="ult-fg" id="ult-arc" cx="22" cy="22" r="19"></circle></svg>
            <span class="ult-key">Q</span>
          </div>
          <span class="ult-label" id="ult-label"></span>
        </div>

        <div class="touch-ui hidden" id="touch-ui">
          <div class="joy-zone" id="joy-base"><div class="joy-knob" id="joy-knob"></div></div>
          <div class="touch-right">
            <button class="tbtn tbtn-fire" id="tbtn-fire" type="button" data-i18n="hud.touchFire"></button>
            <button class="tbtn tbtn-jump" id="tbtn-jump" type="button" data-i18n="hud.touchJump"></button>
            <button class="tbtn tbtn-ult" id="tbtn-ult" type="button" data-i18n="hud.touchUlt"></button>
            <button class="tbtn tbtn-reload" id="tbtn-reload" type="button" data-i18n="hud.touchReload"></button>
            <button class="tbtn tbtn-sprint" id="tbtn-sprint" type="button" data-i18n="hud.touchSprint"></button>
          </div>
        </div>
      </div>

      <div id="upgrade-screen" class="screen modal-screen hidden">
        <div class="upgrade-box">
          <div class="upgrade-title" data-i18n="upgrade.title"></div>
          <div class="upgrade-sub" data-i18n="upgrade.pick"></div>
          <div class="upgrade-cards" id="upgrade-cards"></div>
        </div>
      </div>

      <div id="pause-screen" class="screen modal-screen hidden">
        <div class="pause-box">
          <h2 data-i18n="pause.title"></h2>
          <button class="btn btn-primary" data-act="resume" type="button"><span class="btn-label" data-i18n="pause.resume"></span></button>
          <button class="btn" data-act="restart" type="button"><span class="btn-label" data-i18n="pause.restart"></span></button>
          <button class="btn" data-act="quit" type="button"><span class="btn-label" data-i18n="pause.quit"></span></button>
          <button class="link-btn quiet" data-act="mute" type="button"><span id="pause-sound-state"></span><span data-i18n="pause.sound"></span></button>
        </div>
      </div>

      <div id="gameover-screen" class="screen modal-screen hidden">
        <div class="gameover-box">
          <h2 data-i18n="gameover.title"></h2>
          <div class="new-best hidden" id="new-best" data-i18n="gameover.newBest"></div>
          <div class="stat-grid">
            <div class="stat-cell"><b id="go-score">0</b><span data-i18n="gameover.score"></span></div>
            <div class="stat-cell"><b id="go-wave">0</b><span data-i18n="gameover.wave"></span></div>
            <div class="stat-cell"><b id="go-kills">0</b><span data-i18n="gameover.kills"></span></div>
            <div class="stat-cell"><b id="go-gems">0</b><span data-i18n="gameover.gems"></span></div>
            <div class="stat-cell"><b id="go-time">0:00</b><span data-i18n="gameover.time"></span></div>
          </div>
          <div class="gameover-actions">
            <button class="btn btn-ad hidden" id="btn-revive" data-act="revive" type="button"><span class="btn-label" data-i18n="gameover.revive"></span></button>
            <button class="btn btn-ad hidden" id="btn-double" data-act="double" type="button"><span class="btn-label" data-i18n="gameover.double"></span></button>
            <button class="btn btn-primary" data-act="retry" type="button"><span class="btn-label" data-i18n="gameover.retry"></span></button>
            <button class="btn" data-act="shareResult" type="button"><span class="btn-label" data-i18n="gameover.share"></span></button>
            <button class="btn btn-quiet" data-act="quit" type="button"><span class="btn-label" data-i18n="gameover.menu"></span></button>
          </div>
          <p class="ads-off-note hidden" id="ads-off-note" data-i18n="gameover.adsOff"></p>
        </div>
      </div>

      <div id="share-modal" class="screen modal-screen hidden">
        <div class="share-box">
          <h2 data-i18n="share.title"></h2>
          <label class="share-name-label" data-i18n="share.name"></label>
          <input class="share-name" id="share-name" type="text" maxlength="18" data-i18n-placeholder="share.namePlaceholder">
          <div class="share-text" id="share-text"></div>
          <div class="share-grid">
            <button class="share-btn sx" data-share="x" type="button"><b>&#120143;</b><span data-i18n="share.x"></span></button>
            <button class="share-btn sf" data-share="facebook" type="button"><b>f</b><span data-i18n="share.facebook"></span></button>
            <button class="share-btn sr" data-share="reddit" type="button"><b>r</b><span data-i18n="share.reddit"></span></button>
            <button class="share-btn sw" data-share="whatsapp" type="button"><b>w</b><span data-i18n="share.whatsapp"></span></button>
            <button class="share-btn st" data-share="telegram" type="button"><b>t</b><span data-i18n="share.telegram"></span></button>
            <button class="share-btn sc" data-share="copy" type="button"><b>&#128279;</b><span data-i18n="share.copy"></span></button>
          </div>
          <button class="link-btn quiet" data-act="closeShare" type="button"><span>&times;</span><span data-i18n="share.close"></span></button>
        </div>
      </div>

      <div id="howto-modal" class="screen modal-screen hidden">
        <div class="howto-box">
          <h2 data-i18n="howto.title"></h2>
          <ul class="howto-keys">
            <li data-i18n="howto.move"></li>
            <li data-i18n="howto.look"></li>
            <li data-i18n="howto.fire"></li>
            <li data-i18n="howto.aim"></li>
            <li data-i18n="howto.jump"></li>
            <li data-i18n="howto.sprint"></li>
            <li data-i18n="howto.reload"></li>
            <li data-i18n="howto.switch"></li>
            <li data-i18n="howto.ult"></li>
            <li data-i18n="howto.pause"></li>
          </ul>
          <ul class="howto-loop">
            <li data-i18n="howto.loop1"></li>
            <li data-i18n="howto.loop2"></li>
            <li data-i18n="howto.loop3"></li>
          </ul>
          <p class="howto-touch" data-i18n="howto.touch"></p>
          <button class="btn btn-primary" data-act="closeHowto" type="button"><span class="btn-label" data-i18n="howto.close"></span></button>
        </div>
      </div>

      <div id="domain-screen" class="screen domain-screen hidden">
        <div class="domain-box">
          <div class="domain-warn">&#9888;</div>
          <h2 data-i18n="domain.title"></h2>
          <p id="domain-body"></p>
          <button class="btn btn-primary" data-act="domainGo" type="button"><span class="btn-label" data-i18n="domain.now"></span></button>
        </div>
      </div>

      <div id="ad-overlay" class="ad-overlay hidden">
        <div class="ad-box">
          <div class="ad-tag" data-i18n="ads.placeholder"></div>
          <div class="ad-text" id="ad-text"></div>
        </div>
      </div>
    `;

    this.el = (id) => this.root.querySelector("#" + id);
    this.bootFill = this.el("boot-fill");
    this.bootPct = this.el("boot-pct");
  }

  /* ================================================================ 事件 */

  _bind() {
    this.root.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-act],[data-share]");
      if (!btn) return;
      const act = btn.getAttribute("data-act");
      const share = btn.getAttribute("data-share");
      if (this.cb.onUiClick) this.cb.onUiClick(act, share, btn);
    });
    this.root.addEventListener("pointerover", (e) => {
      if (e.target.closest(".btn,.link-btn,.share-btn,.icon-btn")) this._hoverSfx();
    });
    this._hoverSfxT = 0;
  }

  _hoverSfx() {
    const now = performance.now();
    if (now - this._hoverSfxT < 90) return;
    this._hoverSfxT = now;
    if (this.cb.onHover) this.cb.onHover();
  }

  /* ================================================================ 启动 */

  setProgress(p) {
    if (this.bootFill) this.bootFill.style.transform = "scaleX(" + Math.max(0, Math.min(1, p)) + ")";
    if (this.bootPct) this.bootPct.textContent = String(Math.round(p * 100)).padStart(2, "0");
  }

  bootReady() {
    const boot = this.el("boot-screen");
    if (boot) boot.classList.add("boot-done");
  }

  hideBoot() {
    const boot = this.el("boot-screen");
    if (boot) boot.classList.add("hidden");
  }

  setBootError(msg) {
    const t = this.root.querySelector(".boot-title");
    if (t) t.textContent = msg || this.t("loading.error");
  }

  /* ================================================================ 菜单 */

  showMenu(data) {
    this._hideAll();
    this.el("menu-screen").classList.remove("hidden");
    this.el("hud").classList.add("hidden");
    const art = this.el("menu-art");
    if (art && this.cb.menuArtUrl) art.style.backgroundImage = "url(" + this.cb.menuArtUrl() + ")";
    const best = (data && data.best) || { bestScore: 0, bestWave: 0, totalKills: 0, runs: 0 };
    this.el("best-score").textContent = best.bestScore || 0;
    this.el("best-wave").textContent = best.bestWave || 0;
    this.el("best-kills").textContent = best.totalKills || 0;
    this.el("best-runs").textContent = best.runs || 0;
    this.setMuted(data ? data.muted : this.muted);
  }

  setMuted(muted) {
    this.muted = !!muted;
    const state = this.el("sound-state");
    const icon = this.el("sound-icon");
    const pstate = this.el("pause-sound-state");
    const label = this.muted ? this.t("menu.off") : this.t("menu.on");
    if (state) state.textContent = label;
    if (pstate) pstate.textContent = label;
    const glyph = this.muted ? "&#128263;" : "&#128266;";
    if (icon) icon.innerHTML = glyph;
    if (pstate) pstate.textContent = label;
  }

  /* ================================================================ HUD */

  showHud() {
    this._hideAll();
    this.el("hud").classList.remove("hidden");
    this.el("touch-ui").classList.toggle("hidden", !this._isTouch);
  }

  get _isTouch() {
    return ("ontouchstart" in window) || (navigator.maxTouchPoints || 0) > 0;
  }

  updateHud(d) {
    const set = (id, v) => {
      const e = this.el(id);
      if (e && e.textContent !== String(v)) e.textContent = v;
    };
    set("hud-wave", d.wave);
    set("hud-rivals", d.rivals);
    set("hud-score", d.score);
    set("hud-kills", d.kills);
    set("hud-gems", d.gems == null ? 0 : d.gems);
    set("hud-level", d.level);
    set("ammo-cur", d.ammo);
    set("ammo-max", d.magSize);
    set("hp-num", d.hp);
    const hpPct = Math.max(0, Math.min(1, d.hp / d.maxHp));
    const hpFill = this.el("hp-fill");
    if (hpFill) {
      hpFill.style.width = hpPct * 100 + "%";
      hpFill.classList.toggle("low", hpPct < 0.3);
    }
    const xpFill = this.el("xp-fill");
    if (xpFill) xpFill.style.width = Math.max(0, Math.min(1, d.xpPct)) * 100 + "%";
    const wn = this.el("weapon-name");
    if (wn) {
      const label = this.t("weapon." + d.weaponKey);
      if (wn.textContent !== label) wn.textContent = label;
    }
    // 装弹
    const reloadBar = this.el("reload-bar");
    const reloadHint = this.el("reload-hint");
    if (d.reloadPct > 0) {
      reloadBar.classList.remove("hidden");
      reloadHint.classList.add("hidden");
      this.el("reload-fill").style.width = Math.round(d.reloadPct * 100) + "%";
    } else {
      reloadBar.classList.add("hidden");
      reloadHint.classList.toggle("hidden", !(d.ammo === 0));
    }
    // 终极技能
    const arc = this.el("ult-arc");
    const label = this.el("ult-label");
    const ring = this.el("ult-ring");
    if (arc) {
      const C = 2 * Math.PI * 19;
      arc.style.strokeDasharray = C;
      arc.style.strokeDashoffset = C * (1 - Math.max(0, Math.min(1, d.ultPct)));
    }
    if (label) label.textContent = d.ultActive ? this.t("hud.ultActive") : d.ultPct >= 1 ? this.t("hud.ultReady") : "";
    if (ring) ring.classList.toggle("ready", d.ultPct >= 1 || d.ultActive);
  }

  setBossHp(pct) {
    const bar = this.el("boss-bar");
    if (!bar) return;
    if (pct == null) {
      bar.classList.add("hidden");
      this.bossHp = null;
      return;
    }
    bar.classList.remove("hidden");
    this.bossHp = pct;
    this.el("boss-fill").style.width = Math.max(0, Math.min(1, pct)) * 100 + "%";
  }

  setNextWave(sec) {
    const w = this.el("wave-count");
    if (!w) return;
    if (sec <= 0) {
      w.classList.add("hidden");
      return;
    }
    w.classList.remove("hidden");
    w.innerHTML = "<b>" + sec + "</b><span>" + this.t("wave.next", { s: sec }) + "</span>";
  }

  pushFeed(text) {
    const wrap = this.el("feed-wrap");
    if (!wrap) return;
    const item = document.createElement("div");
    item.className = "feed-item";
    item.textContent = text;
    wrap.appendChild(item);
    while (wrap.children.length > 5) wrap.removeChild(wrap.firstChild);
    setTimeout(() => {
      item.classList.add("fade");
      setTimeout(() => item.remove(), 600);
    }, 2600);
  }

  toast(title, sub) {
    const wrap = this.el("toast-wrap");
    if (!wrap) return;
    const item = document.createElement("div");
    item.className = "toast";
    item.innerHTML = "<b>" + title + "</b>" + (sub ? "<span>" + sub + "</span>" : "");
    wrap.appendChild(item);
    while (wrap.children.length > 3) wrap.removeChild(wrap.firstChild);
    setTimeout(() => {
      item.classList.add("fade");
      setTimeout(() => item.remove(), 700);
    }, 1500);
  }

  hitMark(head) {
    const m = this.el("hitmarker");
    if (!m) return;
    m.classList.remove("show", "crit");
    void m.offsetWidth;
    m.classList.add("show");
    if (head) m.classList.add("crit");
    setTimeout(() => m.classList.remove("show", "crit"), 220);
  }

  hitFlash() {
    const v = this.el("dmg-vignette");
    if (!v) return;
    v.classList.remove("flash");
    void v.offsetWidth;
    v.classList.add("flash");
    setTimeout(() => v.classList.remove("flash"), 400);
  }

  /** 受击方向指示：rad 为相对准星的角度（0=正前，顺时针为正） */
  showDamageFrom(rad) {
    const el = this.el("dmg-arrow");
    if (!el) return;
    el.style.transform = "rotate(" + ((rad * 180) / Math.PI).toFixed(1) + "deg)";
    el.classList.remove("show");
    void el.offsetWidth;
    el.classList.add("show");
  }

  setLowHp(on) {
    if (this.lowHp === on) return;
    this.lowHp = on;
    const hud = this.el("hud");
    if (hud) hud.classList.toggle("low-hp", on);
    if (on) this.toast(this.t("toast.lowHp"), "");
  }

  /* ================================================================ 升级 */

  showUpgrade(choices, onPick) {
    this.el("upgrade-screen").classList.remove("hidden");
    const wrap = this.el("upgrade-cards");
    wrap.innerHTML = "";
    for (const c of choices) {
      const card = document.createElement("button");
      card.className = "up-card";
      card.type = "button";
      card.innerHTML =
        '<span class="up-name">' + this.t(c.nameKey) + '</span><span class="up-desc">' + this.t(c.descKey) + "</span>";
      card.addEventListener("click", () => onPick(c.key));
      wrap.appendChild(card);
    }
  }

  hideUpgrade() {
    this.el("upgrade-screen").classList.add("hidden");
  }

  /* ================================================================ 暂停 */

  showPause(data) {
    this.el("pause-screen").classList.remove("hidden");
    this.setMuted(data ? data.muted : this.muted);
  }

  hidePause() {
    this.el("pause-screen").classList.add("hidden");
  }

  /* ================================================================ 结算 */

  showGameOver(stats, opts) {
    this._hideAll();
    const s = this.el("gameover-screen");
    s.classList.remove("hidden");
    this.el("go-score").textContent = stats.score;
    this.el("go-wave").textContent = stats.wave;
    this.el("go-kills").textContent = stats.kills;
    this.el("go-gems").textContent = stats.gems || 0;
    this.el("go-time").textContent = stats.time;
    this.el("new-best").classList.toggle("hidden", !stats.isBest);
    const revive = this.el("btn-revive");
    const dbl = this.el("btn-double");
    revive.classList.toggle("hidden", !(opts && opts.revive));
    dbl.classList.toggle("hidden", !(opts && opts.double));
    this.el("ads-off-note").classList.toggle("hidden", !!(opts && (opts.revive || opts.double)));
  }

  updateGameOverScore(score, isBest) {
    this.el("go-score").textContent = score;
    this.el("new-best").classList.toggle("hidden", !isBest);
  }

  hideGameOver() {
    this.el("gameover-screen").classList.add("hidden");
  }

  /* ================================================================ 分享 */

  showShare(payload) {
    this.el("share-modal").classList.remove("hidden");
    this.el("share-text").textContent = payload.text + " " + payload.url;
    const input = this.el("share-name");
    input.value = "";
    setTimeout(() => input.focus(), 60);
  }

  hideShare() {
    this.el("share-modal").classList.add("hidden");
  }

  sharePayload() {
    const name = this.el("share-name").value;
    return this.cb.buildSharePayload ? this.cb.buildSharePayload(name) : null;
  }

  doShare(kind, payload) {
    if (!payload) return;
    const u = encodeURIComponent(payload.url);
    const t = encodeURIComponent(payload.text);
    const links = {
      x: "https://twitter.com/intent/tweet?text=" + t + "&url=" + u,
      facebook: "https://www.facebook.com/sharer/sharer.php?u=" + u + "&quote=" + t,
      reddit: "https://www.reddit.com/submit?url=" + u + "&title=" + t,
      whatsapp: "https://api.whatsapp.com/send?text=" + t + "%20" + u,
      telegram: "https://t.me/share/url?url=" + u + "&text=" + t
    };
    if (kind === "copy") {
      const full = payload.text + " " + payload.url;
      const done = () => this.toast(this.t("share.copied"), "");
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(full).then(done, () => this._copyFallback(full, done));
      } else {
        this._copyFallback(full, done);
      }
      return;
    }
    const url = links[kind];
    if (!url) return;
    const w = window.open(url, "_blank", "noopener,noreferrer,width=640,height=560");
    if (!w) this.toast(this.t("share.fail"), "");
  }

  _copyFallback(text, done) {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
      done();
    } catch (e) {
      this.toast(this.t("share.fail"), "");
    }
  }

  /* ================================================================ 玩法说明 */

  showHowto() {
    this.el("howto-modal").classList.remove("hidden");
  }

  hideHowto() {
    this.el("howto-modal").classList.add("hidden");
  }

  /* ================================================================ 域名 / 广告 */

  showDomain(delay) {
    this.el("domain-screen").classList.remove("hidden");
    this._domainDelay = delay;
    this.updateDomain(delay);
  }

  updateDomain(msLeft) {
    const body = this.el("domain-body");
    if (body) body.textContent = this.t("domain.body", { s: Math.ceil(msLeft / 1000) });
  }

  hideDomain() {
    this.el("domain-screen").classList.add("hidden");
  }

  showAd(text) {
    this.el("ad-overlay").classList.remove("hidden");
    this.el("ad-text").textContent = text || this.t("ads.playing");
  }

  hideAd() {
    this.el("ad-overlay").classList.add("hidden");
  }

  /* ================================================================ 工具 */

  _hideAll() {
    const ids = ["menu-screen", "upgrade-screen", "pause-screen", "gameover-screen", "share-modal", "howto-modal", "hud"];
    for (const id of ids) {
      const e = this.el(id);
      if (e) e.classList.add("hidden");
    }
  }
}
