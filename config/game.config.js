/**
 * Cryzen Arena 数值配置 —— 所有手感相关参数集中在此，方便调参。
 * 结构：渲染 / 玩家 / 波次 / 等级 / 终极技能 / 掉落 / 音频 / 存档。
 */
export const GAME_CONFIG = {
  appId: "cryzen-arena",
  version: "1.0.0",
  settingsKey: "cryzenarena.settings.v1",
  bestKey: "cryzenarena.best.v1",

  render: {
    fov: 76,
    maxPixelRatio: 1.75,
    minPixelRatio: 0.85,
    adaptiveFps: 44,
    far: 320,
    attractRadius: 30,
    attractHeight: 15,
    attractSpeed: 0.055
  },

  player: {
    radius: 0.45,
    height: 1.75,
    eye: 1.62,
    walkSpeed: 6.4,
    sprintSpeed: 8.8,
    accel: 66,
    airAccel: 14,
    jumpSpeed: 7.4,
    gravity: 22,
    maxHp: 100,
    regenDelay: 6.5, // 受伤后多久开始回血
    regenRate: 7, // 每秒回血
    sensitivity: 0.0022,
    touchSensitivity: 1.15,
    pitchLimit: 1.55,
    spawnInvuln: 2.5, // 出生无敌秒数
    hitInvuln: 0.12 // 受击后短暂免伤，防止一帧内多次扣血
  },

  waves: {
    breakMs: 3400, // 波次间隔
    baseCount: 2, // 第 1 波敌人数量（起手只有手枪，别一上来就围殴）
    countPerWave: 1.5, // 每波递增
    maxAlive: 11, // 同屏上限
    hpScale: 1.13, // 每波血量系数
    speedScale: 1.03,
    dmgScale: 1.06,
    bossEvery: 5, // 每 5 波一个 BOSS
    /**
     * 难度爬坡（按波次取前 6 项，之后用最后一项）：
     *   dmg      —— 敌人伤害倍率（第 1 波只有 45%）
     *   acc      —— 敌人命中率倍率
     *   volleyMs —— 全场任意两个敌人开火的全局最小间隔（毫秒）
     * 三条曲线叠加后，第 1 波的每秒伤害约为后期的 1/6，方便新手熟悉手感。
     */
    ramp: {
      dmg: [0.55, 0.66, 0.78, 0.86, 1.0, 1.0],
      acc: [0.62, 0.72, 0.82, 0.88, 1.0, 1.0],
      volleyMs: [800, 700, 560, 490, 400, 340]
    },
    xpPerKill: 22,
    xpBoss: 260,
    xpSurvivePerSec: 1.5,
    scorePerKill: 50,
    scoreBoss: 1200,
    scoreWave: 150,
    scoreSurvivePerSec: 4
  },

  level: {
    xpBase: 90, // 升到 2 级所需
    xpGrowth: 1.32, // 每级递增
    cards: 3 // 升级时给出的卡牌数
  },

  ultimate: {
    duration: 6.5, // 持续秒数
    damageMult: 1.5,
    fireRateMult: 1.9,
    speedMult: 1.18,
    shockDamage: 70,
    shockRadius: 9,
    gainPerKill: 12, // 每次击杀获得量
    gainPerDamage: 0.055, // 每点伤害获得量
    max: 100
  },

  pickups: {
    heal: 30, // 医疗包回血量
    dropChance: 0.26, // 敌人掉落医疗包概率
    life: 14,
    magnet: 2.4, // 吸引半径
    // 钻石（可拾取资源，核心收集玩法）
    diamond: {
      value: 30, // 每颗分数
      xp: 7, // 每颗经验
      ult: 3, // 每颗大招充能
      count: 14, // 开局散布数量
      cap: 20, // 场上上限
      respawnMs: 4200, // 补充间隔（毫秒）
      magnet: 3.2, // 吸附半径
      radius: 1.7 // 拾取半径
    }
  },

  share: {
    // 分享链接，留空 = 当前页面地址
    url: ""
  },

  audio: {
    masterVolume: 0.9,
    musicVolume: 0.46,
    sfxVolume: 0.85,
    ambientVolume: 0.38
  },

  save: {
    guard: { bestScore: 5e6, bestWave: 999, totalKills: 1e6, runs: 99999 }
  }
};
