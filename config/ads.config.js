/**
 * 广告位配置 —— 已预先接好，当前关闭（尚未申请广告账号）。
 *
 * 后续上线广告只需：
 *   1. enabled 改 true
 *   2. provider 选 "poki" | "crazygames" | "mock" | "custom"
 *   3. 填入下面各广告位的 id
 *   4. 保持 src/sdk/sdk.config.js 与本文件同步（SDK 读的是 window.SDK_CONFIG）
 *
 * 广告位说明：
 *   revive      激励视频 —— 阵亡后复活（每局 1 次）
 *   doubleScore 激励视频 —— 结算时本局得分翻倍（每局 1 次）
 *   waveClear   插屏     —— 每 3 波的换档期弹出
 *   gameOver    插屏     —— 每 2 局一次（默认关闭，按需打开）
 *
 * 关闭状态下所有入口自动隐藏，玩法完整降级（可直接重开，无任何广告按钮）。
 */
export const ADS_CONFIG = {
  enabled: false,
  provider: "mock",
  testMode: true,

  global: {
    pauseGameDuringAd: true,
    muteAudioDuringAd: true,
    fillTimeoutMs: 9000,
    simulateMs: 1400
  },

  placements: {
    revive: {
      format: "rewarded",
      id: "",
      enabled: true,
      maxPerRun: 1,
      cooldownMs: 0,
      sdk: ""
    },
    doubleScore: {
      format: "rewarded",
      id: "",
      enabled: true,
      maxPerRun: 1,
      cooldownMs: 0,
      sdk: ""
    },
    waveClear: {
      format: "interstitial",
      id: "",
      enabled: true,
      everyNLevels: 3,
      cooldownMs: 45000,
      sdk: ""
    },
    gameOver: {
      format: "interstitial",
      id: "",
      enabled: false,
      everyNPlays: 2,
      cooldownMs: 60000,
      sdk: ""
    }
  },

  providerConfig: {
    poki: {
      sdkUrl: "https://game-cdn.poki.com/scripts/v2/poki-sdk.js",
      gameId: ""
    },
    crazygames: {
      sdkUrl: "https://sdk.crazygames.com/crazygames-sdk-v3.js"
    },
    custom: {
      scriptUrl: "",
      adapterGlobal: "CryzenAdAdapter"
    }
  }
};
