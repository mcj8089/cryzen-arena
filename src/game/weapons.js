/**
 * 武器定义。全部数值集中在此，调枪感只看本文件。
 * damage 单发/单弹丸伤害； pellets 弹丸数； projectile = 火箭类。
 */
export const WEAPONS = {
  pistol: {
    key: "pistol",
    damage: 26,
    rpm: 330,
    mag: 12,
    reload: 0.85,
    spread: 0.016,
    auto: false,
    pellets: 1,
    range: 90,
    sfx: "shootPistol",
    tracer: 0xffe9a8,
    kick: 1.05,
    adsZoom: 1.14,
    unlockLevel: 1
  },
  smg: {
    key: "smg",
    damage: 13,
    rpm: 830,
    mag: 32,
    reload: 1.35,
    spread: 0.034,
    auto: true,
    pellets: 1,
    range: 70,
    sfx: "shootSmg",
    tracer: 0xaef4ff,
    kick: 0.55,
    adsZoom: 1.08,
    unlockLevel: 2
  },
  shotgun: {
    key: "shotgun",
    damage: 11,
    rpm: 78,
    mag: 6,
    reload: 1.7,
    spread: 0.085,
    auto: false,
    pellets: 8,
    range: 34,
    sfx: "shootShotgun",
    tracer: 0xffc37a,
    kick: 2.3,
    adsZoom: 1.0,
    unlockLevel: 4
  },
  rifle: {
    key: "rifle",
    damage: 88,
    rpm: 58,
    mag: 5,
    reload: 1.6,
    spread: 0.004,
    auto: false,
    pellets: 1,
    range: 170,
    sfx: "shootRifle",
    tracer: 0x9fffc8,
    kick: 2.6,
    adsZoom: 2.5,
    unlockLevel: 6
  },
  rocket: {
    key: "rocket",
    damage: 130,
    rpm: 62,
    mag: 3,
    reload: 2.1,
    spread: 0.012,
    auto: false,
    pellets: 1,
    range: 130,
    sfx: "shootRocket",
    tracer: 0xff9a5c,
    kick: 2.4,
    adsZoom: 1.06,
    projectile: true,
    splash: 5.4,
    unlockLevel: 8
  }
};

export const WEAPON_ORDER = ["pistol", "smg", "shotgun", "rifle", "rocket"];

/** 每发间隔（秒），考虑射速加成。 */
export function fireInterval(w, rateMult) {
  return 60 / (w.rpm * (rateMult || 1));
}
