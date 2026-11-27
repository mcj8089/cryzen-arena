/**
 * 竞技场世界：程序化贴图 + 障碍布局 + AABB 碰撞 + 灯光装饰。
 * 所有模型/贴图均由代码现场生成（原创，不抓取任何外部资源）。
 */
import * as THREE from "three";

export const ARENA = { size: 100, wallH: 10, wallT: 2 };

/* ------------------------------------------------------------ canvas 贴图 */

function canvas2d(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return { c, x: c.getContext("2d") };
}

function toTexture(draw, size, repeat) {
  const { c, x } = canvas2d(size);
  draw(x, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat) tex.repeat.set(repeat, repeat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function groundTexture() {
  return toTexture((x, s) => {
    x.fillStyle = "#2f3841";
    x.fillRect(0, 0, s, s);
    // 噪点
    for (let i = 0; i < 2600; i++) {
      const v = 36 + Math.random() * 36;
      x.fillStyle = "rgba(" + v + "," + (v + 4) + "," + (v + 12) + ",0.5)";
      x.fillRect(Math.random() * s, Math.random() * s, 2, 2);
    }
    //  Neon 网格
    x.strokeStyle = "rgba(64,224,255,0.16)";
    x.lineWidth = 2;
    x.strokeRect(0, 0, s, s);
    x.strokeStyle = "rgba(255,64,160,0.10)";
    x.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      x.beginPath();
      x.moveTo((s / 4) * i, 0);
      x.lineTo((s / 4) * i, s);
      x.moveTo(0, (s / 4) * i);
      x.lineTo(s, (s / 4) * i);
      x.stroke();
    }
    // 中央标记
    x.strokeStyle = "rgba(255,214,102,0.5)";
    x.lineWidth = 3;
    x.beginPath();
    x.arc(s / 2, s / 2, s * 0.22, 0, Math.PI * 2);
    x.stroke();
  }, 256, 25);
}

function crateTexture() {
  return toTexture((x, s) => {
    x.fillStyle = "#46566a";
    x.fillRect(0, 0, s, s);
    x.fillStyle = "rgba(255,255,255,0.05)";
    x.fillRect(6, 6, s - 12, s - 12);
    // 铆钉
    x.fillStyle = "rgba(0,0,0,0.35)";
    for (const [px, py] of [[14, 14], [s - 14, 14], [14, s - 14], [s - 14, s - 14]]) {
      x.beginPath();
      x.arc(px, py, 3.4, 0, Math.PI * 2);
      x.fill();
    }
    // 斜纹警示条
    x.strokeStyle = "rgba(255,196,60,0.55)";
    x.lineWidth = 8;
    x.save();
    x.beginPath();
    x.rect(0, 0, s, s);
    x.clip();
    for (let i = -s; i < s * 2; i += 26) {
      x.beginPath();
      x.moveTo(i, 0);
      x.lineTo(i + s, s);
      x.stroke();
    }
    x.restore();
    // 边框
    x.strokeStyle = "rgba(0,0,0,0.5)";
    x.lineWidth = 6;
    x.strokeRect(3, 3, s - 6, s - 6);
  }, 128);
}

function wallTexture() {
  return toTexture((x, s) => {
    x.fillStyle = "#343d4b";
    x.fillRect(0, 0, s, s);
    x.fillStyle = "rgba(0,0,0,0.22)";
    for (let i = 0; i < 4; i++) x.fillRect(0, (s / 4) * i, s, 3);
    x.fillStyle = "rgba(80,200,230,0.10)";
    x.fillRect(0, s * 0.45, s, 5);
    for (let i = 0; i < 900; i++) {
      x.fillStyle = "rgba(0,0,0," + (Math.random() * 0.16) + ")";
      x.fillRect(Math.random() * s, Math.random() * s, 3, 3);
    }
  }, 128, 4);
}

function skyTexture() {
  const { c, x } = canvas2d(512);
  const g = x.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, "#0b1030");
  g.addColorStop(0.42, "#2a1a5e");
  g.addColorStop(0.62, "#7a2a6e");
  g.addColorStop(0.78, "#e05a4e");
  g.addColorStop(0.9, "#ffb56b");
  g.addColorStop(1, "#ffd9a0");
  x.fillStyle = g;
  x.fillRect(0, 0, 512, 512);
  // 星星
  for (let i = 0; i < 160; i++) {
    const y = Math.random() * 200;
    x.fillStyle = "rgba(255,255,255," + (0.15 + Math.random() * 0.5 * (1 - y / 200)) + ")";
    x.fillRect(Math.random() * 512, y, 1.6, 1.6);
  }
  // 落日
  const sun = x.createRadialGradient(360, 400, 8, 360, 400, 120);
  sun.addColorStop(0, "rgba(255,240,200,0.95)");
  sun.addColorStop(0.25, "rgba(255,180,110,0.55)");
  sun.addColorStop(1, "rgba(255,150,90,0)");
  x.fillStyle = sun;
  x.fillRect(200, 240, 320, 320);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function shadowTexture() {
  const { c, x } = canvas2d(64);
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, "rgba(0,0,0,0.55)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function glowTexture() {
  const { c, x } = canvas2d(64);
  const g = x.createRadialGradient(32, 32, 1, 32, 32, 30);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.3, "rgba(255,255,255,0.6)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------ 碰撞 */

/** AABB 盒：{x0,y0,z0,x1,y1,z1} */
export function boxOverlap(px, py, pz, r, h, b) {
  return px + r > b.x0 && px - r < b.x1 && pz + r > b.z0 && pz - r < b.z1 && py < b.y1 && py + h > b.y0;
}

/**
 * 带碰撞的移动（逐轴解算）。pos = {x,y,z}（y 为脚底）。
 * 返回 { grounded }。
 */
export function moveEntity(pos, delta, radius, height, boxes) {
  let grounded = false;
  const feetBefore = pos.y;

  pos.x += delta.x;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!boxOverlap(pos.x, pos.y, pos.z, radius, height, b)) continue;
    if (delta.x > 0) pos.x = b.x0 - radius;
    else if (delta.x < 0) pos.x = b.x1 + radius;
  }

  pos.z += delta.z;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!boxOverlap(pos.x, pos.y, pos.z, radius, height, b)) continue;
    if (delta.z > 0) pos.z = b.z0 - radius;
    else if (delta.z < 0) pos.z = b.z1 + radius;
  }

  pos.y += delta.y;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!boxOverlap(pos.x, pos.y, pos.z, radius, height, b)) continue;
    if (delta.y <= 0 && feetBefore >= b.y1 - 0.001) {
      pos.y = b.y1;
      grounded = true;
    } else if (delta.y > 0) {
      pos.y = b.y0 - height;
      delta.y = 0;
    } else {
      // 侧面嵌入：沿最小重叠轴推出
      const penLeft = pos.x + radius - b.x0;
      const penRight = b.x1 - (pos.x - radius);
      const penBack = pos.z + radius - b.z0;
      const penFront = b.z1 - (pos.z - radius);
      const m = Math.min(penLeft, penRight, penBack, penFront);
      if (m === penLeft) pos.x -= penLeft;
      else if (m === penRight) pos.x += penRight;
      else if (m === penBack) pos.z -= penBack;
      else pos.z += penFront;
    }
  }
  if (pos.y <= 0) {
    pos.y = 0;
    grounded = true;
  }
  return { grounded };
}

/** 射线是否被世界盒阻挡（slab 法）。返回命中距离或 Infinity。 */
export function rayHitWorld(ox, oy, oz, dx, dy, dz, maxDist, boxes) {
  let best = maxDist;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    let t0 = 0;
    let t1 = best;
    let ok = true;
    for (let a = 0; a < 3; a++) {
      const o = a === 0 ? ox : a === 1 ? oy : oz;
      const d = a === 0 ? dx : a === 1 ? dy : dz;
      const lo = a === 0 ? b.x0 : a === 1 ? b.y0 : b.z0;
      const hi = a === 0 ? b.x1 : a === 1 ? b.y1 : b.z1;
      if (Math.abs(d) < 1e-8) {
        if (o < lo || o > hi) {
          ok = false;
          break;
        }
      } else {
        let ta = (lo - o) / d;
        let tb = (hi - o) / d;
        if (ta > tb) {
          const tmp = ta;
          ta = tb;
          tb = tmp;
        }
        if (ta > t0) t0 = ta;
        if (tb < t1) t1 = tb;
        if (t0 > t1) {
          ok = false;
          break;
        }
      }
    }
    if (ok && t0 < best && t0 >= 0) best = t0;
  }
  return best;
}

/** 射线 vs 竖直 AABB（敌人），命中返回距离，否则 Infinity。 */
export function rayHitBox(ox, oy, oz, dx, dy, dz, cx, cy, cz, hx, hy, hz, maxDist) {
  let t0 = 0;
  let t1 = maxDist;
  const axes = [
    [ox, dx, cx, hx],
    [oy, dy, cy, hy],
    [oz, dz, cz, hz]
  ];
  for (let i = 0; i < 3; i++) {
    const o = axes[i][0];
    const d = axes[i][1];
    const c = axes[i][2];
    const h = axes[i][3];
    if (Math.abs(d) < 1e-8) {
      if (o < c - h || o > c + h) return Infinity;
    } else {
      let ta = (c - h - o) / d;
      let tb = (c + h - o) / d;
      if (ta > tb) {
        const tmp = ta;
        ta = tb;
        tb = tmp;
      }
      if (ta > t0) t0 = ta;
      if (tb < t1) t1 = tb;
      if (t0 > t1) return Infinity;
    }
  }
  return t0 >= 0 ? t0 : Infinity;
}

/* ------------------------------------------------------------ 世界构建 */

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

export function buildWorld(scene) {
  const rng = seeded(20260920);
  const boxes = [];
  const group = new THREE.Group();
  const blinkers = [];
  const spinners = [];
  const half = ARENA.size / 2;

  const shadowTex = shadowTexture();
  const glowTex = glowTexture();

  // 天空
  // 注意：半径必须 < 相机 far（320）。半径 300 时，相机在半径 42 的出生点朝场地中心看，
  // 背侧球面距离达 342 会被远裁剪面切出一个洞（画面中央的黑色穹顶）。
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(220, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
  );
  group.add(sky);

  // 地面
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(ARENA.size, ARENA.size),
    new THREE.MeshStandardMaterial({ map: groundTexture(), roughness: 0.94, metalness: 0.06 })
  );
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const crateMat = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.72, metalness: 0.28 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9, metalness: 0.12 });
  const neonCyan = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
  const neonPink = new THREE.MeshBasicMaterial({ color: 0xf472b6 });
  const neonAmber = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

  const addBox = (cx, cy, cz, sx, sy, sz, mat) => {
    const m = new THREE.Mesh(boxGeo, mat);
    m.position.set(cx, cy + sy / 2, cz);
    m.scale.set(sx, sy, sz);
    group.add(m);
    boxes.push({ x0: cx - sx / 2, y0: cy, z0: cz - sz / 2, x1: cx + sx / 2, y1: cy + sy, z1: cz + sz / 2 });
    return m;
  };

  // 外墙
  addBox(0, 0, -half - ARENA.wallT / 2 + 0.01, ARENA.size + ARENA.wallT * 2, ARENA.wallH, ARENA.wallT, wallMat);
  addBox(0, 0, half + ARENA.wallT / 2 - 0.01, ARENA.size + ARENA.wallT * 2, ARENA.wallH, ARENA.wallT, wallMat);
  addBox(-half - ARENA.wallT / 2 + 0.01, 0, 0, ARENA.wallT, ARENA.wallH, ARENA.size + ARENA.wallT * 2, wallMat);
  addBox(half + ARENA.wallT / 2 - 0.01, 0, 0, ARENA.wallT, ARENA.wallH, ARENA.size + ARENA.wallT * 2, wallMat);

  // 中央高台（可跳上：周围 3 级矮箱）
  addBox(0, 0, 0, 13, 1.15, 13, wallMat);
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 2) * i + Math.PI / 4;
    addBox(Math.cos(a) * 10.5, 0, Math.sin(a) * 10.5, 2.6, 0.58, 2.6, crateMat);
    addBox(Math.cos(a) * 8.6, 0.58, Math.sin(a) * 8.6, 2.6, 0.57, 2.6, crateMat);
  }
  // 高台上的能量核心（装饰）
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshBasicMaterial({ color: 0x67e8f9, wireframe: true }));
  core.position.set(0, 3.4, 0);
  group.add(core);
  spinners.push({ obj: core, speed: 0.7, bob: 0.5 });
  const coreGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0x67e8f9, transparent: true, opacity: 0.5, depthWrite: false }));
  coreGlow.position.copy(core.position);
  coreGlow.scale.set(7, 7, 7);
  group.add(coreGlow);

  // 障碍布局
  const layouts = [
    [-30, -30, 8, 4, 1.4],
    [30, -30, 8, 4, 1.4],
    [-30, 30, 8, 4, 1.4],
    [30, 30, 8, 4, 1.4],
    // 轴线长墙挪出出生视线： (±38,0) 与 (0,±38) 原本正对出生点，4m 外糊满画面
    [-38, -9, 1.2, 3.4, 12],
    [38, 9, 1.2, 3.4, 12],
    [-22, -38, 12, 3.4, 1.2],
    [22, 38, 12, 3.4, 1.2],
    [-18, -14, 5, 2.6, 2.6],
    [18, 14, 5, 2.6, 2.6],
    [18, -14, 2.6, 5, 2.6],
    [-18, 14, 2.6, 5, 2.6],
    [-24, 2, 2.2, 2.2, 2.2],
    [24, -2, 2.2, 2.2, 2.2],
    [2, 24, 2.2, 2.2, 2.2],
    [-2, -24, 2.2, 2.2, 2.2],
    [-14, 34, 3, 1.6, 3],
    [14, -34, 3, 1.6, 3],
    [34, 14, 3, 1.6, 3],
    [-34, -14, 3, 1.6, 3],
    [-42, -26, 6, 2.2, 1.2],
    [42, 26, 6, 2.2, 1.2],
    [-26, -42, 1.2, 2.2, 6],
    [26, 42, 1.2, 2.2, 6],
    [-8, -44, 2, 2, 2],
    [8, 44, 2, 2, 2],
    [44, -8, 2, 2, 2],
    [-44, 8, 2, 2, 2]
  ];
  for (const [x, z, sx, sy, sz] of layouts) {
    const mat = rng() > 0.45 ? crateMat : wallMat;
    addBox(x, 0, z, sx, sy, sz, mat);
    // 部分箱子上叠放小箱（可攀爬）
    if (sy < 3 && rng() > 0.55) addBox(x + (rng() - 0.5) * 1.2, sy, z + (rng() - 0.5) * 1.2, 1.3, 1.1, 1.3, crateMat);
  }

  // 霓虹灯带（沿墙）
  const stripGeo = new THREE.BoxGeometry(1, 0.22, 0.22);
  for (let i = 0; i < 4; i++) {
    const col = [neonCyan, neonPink, neonAmber, neonCyan][i];
    const side = i;
    for (let j = -1; j <= 1; j++) {
      const m = new THREE.Mesh(stripGeo, col);
      const off = j * 28;
      if (side === 0) m.position.set(off, 6.2, -half + 0.4);
      else if (side === 1) m.position.set(off, 6.2, half - 0.4);
      else if (side === 2) m.position.set(-half + 0.4, 6.2, off);
      else m.position.set(half - 0.4, 6.2, off);
      const len = side < 2 ? 16 : 0.01;
      m.scale.set(len, 1, side < 2 ? 0.01 : 16);
      group.add(m);
      blinkers.push({ obj: m, mat: col, phase: Math.random() * 6, rate: 0.6 + Math.random() });
    }
  }

  // 雷达塔（旋转装饰）
  for (const [tx, tz] of [[-46, -46], [46, -46], [-46, 46], [46, 46]]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 1.1, 9, 8), wallMat);
    tower.position.set(tx, 4.5, tz);
    group.add(tower);
    boxes.push({ x0: tx - 1.1, y0: 0, z0: tz - 1.1, x1: tx + 1.1, y1: 9, z1: tz + 1.1 });
    const dish = new THREE.Mesh(new THREE.ConeGeometry(1.6, 1.1, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.7, side: THREE.DoubleSide }));
    dish.position.set(tx, 9.2, tz);
    dish.rotation.x = Math.PI / 2.6;
    group.add(dish);
    spinners.push({ obj: dish, speed: 0.5, bob: 0 });
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28), new THREE.MeshBasicMaterial({ color: 0xff4d4d }));
    beacon.position.set(tx, 10.2, tz);
    group.add(beacon);
    blinkers.push({ obj: beacon, mat: beacon.material, phase: Math.random() * 6, rate: 1.4 });
  }

  scene.add(group);

  // 灯光（整体提亮，保证截图与实机观感）
  const hemi = new THREE.HemisphereLight(0xa89bee, 0x2a2018, 1.35);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xffc9a3, 1.7);
  dir.position.set(38, 55, 24);
  scene.add(dir);
  const fill = new THREE.DirectionalLight(0x6ea8ff, 0.55);
  fill.position.set(-30, 25, -35);
  scene.add(fill);
  const lamps = [
    [-30, 8, -30, 0x22d3ee],
    [30, 8, -30, 0xf472b6],
    [-30, 8, 30, 0xfbbf24],
    [30, 8, 30, 0x4ade80]
  ];
  const pointLights = [];
  for (const [lx, ly, lz, col] of lamps) {
    const pl = new THREE.PointLight(col, 75, 46, 1.7);
    pl.position.set(lx, ly, lz);
    scene.add(pl);
    pointLights.push(pl);
  }
  scene.fog = new THREE.Fog(0x3a2a5e, 80, 260);

  // 出生点（环形 + 四角）
  const spawnPoints = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    spawnPoints.push({ x: Math.cos(a) * 42, z: Math.sin(a) * 42 });
  }
  spawnPoints.push({ x: -42, z: 0 }, { x: 42, z: 0 }, { x: 0, z: -42 }, { x: 0, z: 42 });

  const decor = {
    boxes,
    spawnPoints,
    group,
    update(dt, t) {
      for (const s of spinners) {
        s.obj.rotation.y += s.speed * dt;
        if (s.bob) s.obj.position.y = 3.4 + Math.sin(t * 1.4) * s.bob;
      }
      for (const b of blinkers) {
        const k = 0.45 + 0.55 * Math.abs(Math.sin(t * b.rate + b.phase));
        b.mat.opacity = k;
        b.mat.transparent = true;
      }
    },
    shadowTexture: shadowTex,
    glowTexture: glowTex
  };
  return decor;
}

/** 通用假影prite（贴在实体脚下）。 */
export function makeBlobShadow(tex, size) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
}
