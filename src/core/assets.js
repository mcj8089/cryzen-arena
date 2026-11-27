/**
 * 资源清单 + 加载。图片走 <img>，音频走 fetch + decodeAudioData。
 * 单文件打包版中 window.__ASSETS__ 提供 data URI，url() 自动切换。
 */
export const IMAGE_LIST = {
  keyart: "assets/images/keyart.jpg",
  social: "assets/images/social-cover.jpg"
};

export const AUDIO_LIST = {
  bgmMenu: "assets/audio/bgm_menu.wav",
  bgmBattle: "assets/audio/bgm_battle.wav",
  ambience: "assets/audio/ambience.wav",
  step: "assets/audio/step.wav",
  shootPistol: "assets/audio/shoot_pistol.wav",
  shootSmg: "assets/audio/shoot_smg.wav",
  shootShotgun: "assets/audio/shoot_shotgun.wav",
  shootRifle: "assets/audio/shoot_rifle.wav",
  shootRocket: "assets/audio/shoot_rocket.wav",
  explosion: "assets/audio/explosion.wav",
  hit: "assets/audio/hit.wav",
  reload: "assets/audio/reload.wav",
  pickup: "assets/audio/pickup.wav",
  levelup: "assets/audio/levelup.wav",
  ultReady: "assets/audio/ult_ready.wav",
  ultFire: "assets/audio/ult_fire.wav",
  bossRoar: "assets/audio/boss_roar.wav",
  enemyDie: "assets/audio/enemy_die.wav",
  playerHurt: "assets/audio/player_hurt.wav",
  waveClear: "assets/audio/wave_clear.wav",
  gameover: "assets/audio/gameover.wav",
  uiClick: "assets/audio/ui_click.wav",
  uiHover: "assets/audio/ui_hover.wav"
};

export class Assets {
  constructor() {
    this.loadedImages = {};
  }

  url(rel) {
    if (typeof window !== "undefined" && window.__ASSETS__ && window.__ASSETS__[rel]) {
      return window.__ASSETS__[rel];
    }
    return rel;
  }

  loadImages(onProgress) {
    const entries = Object.entries(IMAGE_LIST);
    let done = 0;
    return Promise.all(
      entries.map(
        ([key, rel]) =>
          new Promise((resolve) => {
            const img = new Image();
            img.onload = () => {
              this.loadedImages[key] = img;
              done += 1;
              if (onProgress) onProgress(done / entries.length);
              resolve();
            };
            img.onerror = () => {
              done += 1;
              if (onProgress) onProgress(done / entries.length);
              resolve();
            };
            img.src = this.url(rel);
          })
      )
    );
  }

  audioUrls() {
    const out = {};
    for (const key in AUDIO_LIST) out[key] = this.url(AUDIO_LIST[key]);
    return out;
  }
}
