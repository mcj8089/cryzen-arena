/**
 * 引导入口：渲染器 / 场景 / 相机 / 输入 / 音频 / 资源加载 / SDK 接线 /
 * 域名授权 / 主循环 / 自适应分辨率。
 */
import * as THREE from "three";
import { GAME_CONFIG } from "../config/game.config.js";
import { DOMAIN_CONFIG } from "../config/domains.config.js";
import { ADS_CONFIG } from "../config/ads.config.js";
import { i18n } from "./core/i18n.js";
import { Input } from "./core/input.js";
import { AudioManager } from "./core/audio.js";
import { Assets } from "./core/assets.js";
import { Ads } from "./core/ads.js";
import { DomainLock } from "./core/domain-lock.js";
import { UI } from "./ui/ui.js";
import { Game } from "./game/game.js";
import { WEAPON_ORDER } from "./game/weapons.js";

const bootError = (err) => {
  console.error("[Cryzen Arena] boot failed:", err);
  const ui = window.__CRYZEN_UI__;
  if (ui) ui.setBootError(i18n.t("loading.error"));
};

const supportsWebGL = () => {
  try {
    const canvas = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch (e) {
    return false;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function boot() {
  const canvas = document.getElementById("game-canvas");
  const uiRoot = document.getElementById("ui-root");
  if (!canvas || !uiRoot) throw new Error("missing #game-canvas / #ui-root");
  if (!supportsWebGL()) throw new Error("WebGL is not available");

  const audio = new AudioManager(GAME_CONFIG);
  const ui = new UI(uiRoot);
  window.__CRYZEN_UI__ = ui;
  ui.setMuted(audio.muted);
  ui.setProgress(0.02);

  const finePointer = window.matchMedia ? window.matchMedia("(pointer: fine)").matches : true;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    stencil: false
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;

  const maxRatio = Math.min(window.devicePixelRatio || 1, GAME_CONFIG.render.maxPixelRatio);
  const minRatio = Math.min(GAME_CONFIG.render.minPixelRatio, maxRatio);
  let pixelRatio = maxRatio;
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    GAME_CONFIG.render.fov,
    window.innerWidth / Math.max(1, window.innerHeight),
    0.08,
    GAME_CONFIG.render.far
  );
  scene.add(camera);

  const input = new Input(canvas);
  const assets = new Assets();
  let game = null;

  // ---------------------------------------------------------------- SDK
  const sdk = window.GameSDK && typeof window.GameSDK.init === "function" ? window.GameSDK : null;
  if (sdk) {
    try {
      sdk.init();
      if (sdk.config && sdk.config.ads) sdk.config.ads.mockText = i18n.t("ads.playing");
      if (sdk.ads && sdk.ads.bindOverlay) {
        sdk.ads.bindOverlay({
          show: (text) => ui.showAd(text || i18n.t("ads.playing")),
          hide: () => ui.hideAd()
        });
      }
      if (sdk.ads) {
        sdk.ads.onAdStart = () => {
          audio.duck(true);
          if (game) game.pause();
        };
        sdk.ads.onAdEnd = () => {
          audio.duck(false);
          if (game && game.state === "paused") game.resume();
        };
      }
      if (sdk.protect && sdk.protect.onPauseRequest) {
        sdk.protect.onPauseRequest(() => game && game.pause());
      }
    } catch (e) {
      console.warn("[Cryzen Arena] SDK init failed:", e);
    }
  }

  const ads = sdk && sdk.ads ? sdk.ads : new Ads(ADS_CONFIG, i18n);
  if (ads !== (sdk && sdk.ads)) {
    ads.bindOverlay({
      show: (text) => ui.showAd(text || i18n.t("ads.playing")),
      hide: () => ui.hideAd()
    });
    ads.onAdStart = () => audio.duck(true);
    ads.onAdEnd = () => audio.duck(false);
    ads.init();
  }

  // ---------------------------------------------------------------- 加载
  const imageJob = assets.loadImages((p) => ui.setProgress(0.02 + p * 0.38));
  const audioJob = audio
    .init(assets.audioUrls(), (p) => ui.setProgress(0.4 + p * 0.52))
    .catch((e) => console.warn("[Cryzen Arena] audio unavailable:", e));
  await Promise.all([imageJob, audioJob]);
  ui.setProgress(0.97);

  // ---------------------------------------------------------------- 游戏
  game = new Game({
    renderer,
    scene,
    camera,
    assets,
    audio,
    input,
    ui,
    i18n,
    ads,
    sdk,
    config: GAME_CONFIG
  });

  // UI 回调
  ui.setCallbacks({
    onUiClick: (act, share) => {
      if (act === "start" || act === "retry" || act === "restart") {
        ui.hideShare();
        game.startRun();
      } else if (act === "mute") {
        audio.toggleMuted();
        ui.setMuted(audio.muted);
      } else if (act === "howto") {
        ui.showHowto();
      } else if (act === "share" || act === "shareResult") {
        ui.showShare(game.sharePayload(""));
      } else if (act === "closeShare") {
        ui.hideShare();
      } else if (act === "closeHowto") {
        ui.hideHowto();
      } else if (act === "resume") {
        game.resume();
      } else if (act === "quit") {
        game.showMenu();
      } else if (act === "revive") {
        game.revive();
      } else if (act === "double") {
        game.doubleScore();
      } else if (act === "domainGo") {
        location.replace(DOMAIN_CONFIG.redirectUrl);
      } else if (share) {
        ui.doShare(share, ui.sharePayload());
      }
    },
    onHover: () => audio.play("uiHover", { volume: 0.35 }),
    buildSharePayload: (name) => game.sharePayload(name),
    menuArtUrl: () => assets.url("assets/images/keyart.jpg")
  });

  // 输入动作
  const player = () => game.player;
  let lastLockHint = 0;
  input.bindActions({
    reload: () => player() && player().startReload(),
    ultimate: () => player() && player().tryUltimate(),
    switchWeapon: (i) => {
      const key = WEAPON_ORDER[i];
      if (key) player() && player().switchTo(key);
    },
    cycleWeapon: (dir) => player() && player().cycleWeapon(dir),
    pause: () => game.togglePause(),
    // 指针锁定被拒（iframe / 权限）：提示「移动鼠标即可转视角」（8 秒节流）
    lockFail: () => {
      const now = performance.now();
      if (now - lastLockHint < 8000) return;
      lastLockHint = now;
      if (game.state === "playing") ui.toast(i18n.t("hud.lookHint"), "");
    }
  });

  // 触屏控件
  input.bindJoystick(document.getElementById("joy-base"), document.getElementById("joy-knob"));
  input.bindTouchButton(document.getElementById("tbtn-fire"), { hold: "fireDown" });
  input.bindTouchButton(document.getElementById("tbtn-jump"), { hold: "_touchJump" });
  input.bindTouchButton(document.getElementById("tbtn-ult"), { onPress: () => player() && player().tryUltimate() });
  input.bindTouchButton(document.getElementById("tbtn-reload"), { onPress: () => player() && player().startReload() });
  input.bindTouchButton(document.getElementById("tbtn-sprint"), { hold: "sprintTouch" });

  game.installDebug();
  window.__CRYZEN_GAME__ = game;
  window.__CRYZEN_AUDIO__ = audio;

  // ---------------------------------------------------------------- 尺寸 / 主循环
  const resize = () => {
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  };
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", () => setTimeout(resize, 220));

  let last = performance.now();
  let perfTime = 0;
  let perfFrames = 0;
  const baseFov = GAME_CONFIG.render.fov;
  renderer.setAnimationLoop((now) => {
    const raw = Math.max(0, (now - last) / 1000);
    last = now;
    const dt = Math.min(raw, 0.05);
    game.update(dt);
    // 瞄准变焦
    const zoom = game.player.aimZoom || 1;
    const wantFov = baseFov / zoom;
    if (Math.abs(camera.fov - wantFov) > 0.05) {
      camera.fov += (wantFov - camera.fov) * Math.min(1, dt * 12);
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);

    perfTime += raw;
    perfFrames += 1;
    if (perfTime >= 2.2) {
      const fps = perfFrames / perfTime;
      const target = GAME_CONFIG.render.adaptiveFps;
      if (fps < target && pixelRatio > minRatio) {
        pixelRatio = Math.max(minRatio, pixelRatio - 0.15);
        resize();
      } else if (fps > 58 && pixelRatio < maxRatio) {
        pixelRatio = Math.min(maxRatio, pixelRatio + 0.1);
        resize();
      }
      perfTime = 0;
      perfFrames = 0;
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      game.pause();
      if (audio.ctx && audio.ctx.state === "running") audio.ctx.suspend().catch(() => {});
    } else if (audio.ctx && audio.unlocked && audio.ctx.state === "suspended") {
      audio.ctx.resume().catch(() => {});
    }
  });

  // 音频需要用户手势解锁
  let gestureSeen = false;
  const unlock = () => {
    gestureSeen = true;
    audio.unlock();
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);

  // ---------------------------------------------------------------- 收尾
  ui.setProgress(1);
  ui.bootReady();
  game.showMenu();

  let locked = false;
  const domainHooks = {
    onLock: (delay) => {
      ui.showDomain(delay);
      if (sdk) sdk.track("domain-blocked", { host: location.hostname });
    },
    onTick: (ms) => ui.updateDomain(ms)
  };
  try {
    if (sdk && sdk.protect && sdk.protect.guardDomain) {
      locked = sdk.protect.guardDomain(domainHooks);
    } else {
      const guard = new DomainLock(DOMAIN_CONFIG);
      locked = guard.enforce(domainHooks);
    }
  } catch (e) {
    console.warn("[Cryzen Arena] domain guard failed:", e);
  }

  await sleep(locked ? 90 : 420);
  ui.hideBoot();
  if (gestureSeen) audio.unlock();

  if (sdk && sdk.trackLoad) {
    sdk.trackLoad({ lang: i18n.lang, locked: locked });
  }
}

boot().catch(bootError);
