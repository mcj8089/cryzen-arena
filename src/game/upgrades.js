/**
 * 升级卡牌池：升级时随机抽 3 张（过滤已满级）。
 * apply 直接改写 player.mult 上的乘区；武器卡解锁新武器。
 */
export const UPGRADES = [
  {
    key: "dmg",
    nameKey: "upgrade.dmg",
    descKey: "upgrade.dmg.d",
    max: 6,
    weight: 10,
    apply: (p) => {
      p.mult.damage *= 1.25;
    }
  },
  {
    key: "rate",
    nameKey: "upgrade.rate",
    descKey: "upgrade.rate.d",
    max: 5,
    weight: 10,
    apply: (p) => {
      p.mult.fireRate *= 1.18;
    }
  },
  {
    key: "hp",
    nameKey: "upgrade.hp",
    descKey: "upgrade.hp.d",
    max: 5,
    weight: 8,
    apply: (p) => {
      p.maxHp += 25;
      p.hp = Math.min(p.maxHp, p.hp + 25);
    }
  },
  {
    key: "speed",
    nameKey: "upgrade.speed",
    descKey: "upgrade.speed.d",
    max: 4,
    weight: 8,
    apply: (p) => {
      p.mult.speed *= 1.12;
    }
  },
  {
    key: "reload",
    nameKey: "upgrade.reload",
    descKey: "upgrade.reload.d",
    max: 3,
    weight: 7,
    apply: (p) => {
      p.mult.reload *= 1.3;
    }
  },
  {
    key: "mag",
    nameKey: "upgrade.mag",
    descKey: "upgrade.mag.d",
    max: 3,
    weight: 7,
    apply: (p) => {
      p.mult.mag *= 1.35;
    }
  },
  {
    key: "heal",
    nameKey: "upgrade.heal",
    descKey: "upgrade.heal.d",
    max: 99,
    weight: 6,
    apply: (p) => {
      p.hp = Math.min(p.maxHp, p.hp + 60);
    }
  },
  {
    key: "lifesteal",
    nameKey: "upgrade.lifesteal",
    descKey: "upgrade.lifesteal.d",
    max: 3,
    weight: 6,
    apply: (p) => {
      p.mult.lifesteal += 0.04;
    }
  },
  {
    key: "ult",
    nameKey: "upgrade.ult",
    descKey: "upgrade.ult.d",
    max: 3,
    weight: 6,
    apply: (p) => {
      p.mult.ultGain *= 1.6;
    }
  },
  {
    key: "armor",
    nameKey: "upgrade.armor",
    descKey: "upgrade.armor.d",
    max: 3,
    weight: 6,
    apply: (p) => {
      p.mult.armor *= 0.85;
    }
  },
  {
    key: "wep.smg",
    nameKey: "upgrade.wep.smg",
    descKey: "upgrade.wep.smg.d",
    max: 1,
    weight: 0, // 仅条件满足时注入
    apply: (p) => {
      p.unlockWeapon("smg");
    }
  },
  {
    key: "wep.shotgun",
    nameKey: "upgrade.wep.shotgun",
    descKey: "upgrade.wep.shotgun.d",
    max: 1,
    weight: 0,
    apply: (p) => {
      p.unlockWeapon("shotgun");
    }
  },
  {
    key: "wep.rifle",
    nameKey: "upgrade.wep.rifle",
    descKey: "upgrade.wep.rifle.d",
    max: 1,
    weight: 0,
    apply: (p) => {
      p.unlockWeapon("rifle");
    }
  },
  {
    key: "wep.rocket",
    nameKey: "upgrade.wep.rocket",
    descKey: "upgrade.wep.rocket.d",
    max: 1,
    weight: 0,
    apply: (p) => {
      p.unlockWeapon("rocket");
    }
  }
];

const BY_KEY = {};
for (const u of UPGRADES) BY_KEY[u.key] = u;

/** 抽 n 张不重复卡牌；到达解锁等级时优先塞入对应武器卡。 */
export function rollUpgradeChoices(player, count) {
  const pool = [];
  for (const u of UPGRADES) {
    const owned = player.upgradeCount[u.key] || 0;
    if (owned >= u.max) continue;
    if (u.weight > 0) pool.push(u);
  }
  // 武器解锁卡：等级达标且未持有
  const weaponCards = [];
  for (const u of UPGRADES) {
    if (u.weight !== 0) continue;
    if ((player.upgradeCount[u.key] || 0) >= 1) continue;
    const wpn = player.weaponByUpgradeKey[u.key];
    if (!wpn) continue;
    if (player.owned[wpn]) continue;
    if (player.level < player.weaponUnlockLevel[wpn]) continue;
    weaponCards.push(u);
  }
  const out = [];
  // 至少 1 张武器卡（若有）
  if (weaponCards.length && out.length < count) {
    out.push(weaponCards[Math.floor(Math.random() * weaponCards.length)]);
  }
  while (out.length < count && pool.length) {
    const total = pool.reduce((s, u) => s + u.weight, 0);
    let r = Math.random() * total;
    let idx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= pool[i].weight;
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    const pick = pool.splice(idx, 1)[0];
    if (out.indexOf(pick) === -1) out.push(pick);
  }
  // 武器卡补位
  for (const u of weaponCards) {
    if (out.length >= count) break;
    if (out.indexOf(u) === -1) out.push(u);
  }
  return out.map((u) => ({ key: u.key, nameKey: u.nameKey, descKey: u.descKey }));
}

export function getUpgrade(key) {
  return BY_KEY[key] || null;
}
