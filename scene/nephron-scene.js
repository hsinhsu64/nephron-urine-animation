// 腎元尿液生成 — 共用 3D 場景（互動網頁與 HyperFrames 影片都用這一支）
// 唯一入口：scene.renderAt(t, params)。畫面完全由 t 算出（粒子位置 = f(種子, t)），任意跳轉都正確。
// 示意圖，未依比例；1 顆粒子 ≠ 1 分子，只表示比例。數字來源見 DESIGN.md §1。
import * as THREE from "three";

// ───────────────────────── 配色（DESIGN.md §3 組織配色） ─────────────────────────
export const PAL = {
  bg: 0x140c0c,
  cortex: 0x3a1c18,
  medullaBase: 0x4a2c28,
  medullaApex: 0x6e4a40,
  pelvis: 0xe9d9a8,
  artery: 0xc8323a,
  venous: 0x8e2e4a,
  capsule: 0xe8b4b0,
  tubule: 0xd9897e,
  urine: 0xe9c46a,
  rbc: 0xb3122e,
  albumin: 0xf1e3a0,
  water: 0x8fd3f4,
  na: 0xf5f5f5,
  glucose: 0x5bc27a,
  secreted: 0xb48ce0,
};

// ───────────────────────── 生理比例（DESIGN.md §4） ─────────────────────────
// 每種濾液粒子的命運：在哪一段、被回收的比例（佔濾出量）。其餘進入尿液。
export function fates(species, p) {
  const adh = p.adh ?? 1, aldo = p.aldo ?? 1;
  const m = p.phys; // 互動網頁選了情境時：依 scene/physiology.js 的模型輸出
  if (m) {
    if (species === "water") {
      const dtl = 0.15 * THREE.MathUtils.clamp((m.maxOsm - 300) / 900, 0.2, 1); // 髓質梯度瓦解時下行支少吸水
      return [["pct", 0.65], ["dtl", dtl], ["cd", Math.max(0, 1 - 0.65 - dtl - m.waterUrine)]];
    }
    if (species === "na") {
      const pct = 0.65 - 0.03 * m.sglt2, tal = 0.25 * (1 - 0.8 * m.loop), dct = 0.05;
      return [["pct", pct], ["tal", tal], ["dct", dct], ["cd", Math.max(0, 1 - pct - tal - dct - m.FENa)]];
    }
    if (species === "glucose") return [["pct", 1 - 0.35 * m.sglt2]];
    if (species === "albuminF") return [["pct", 0.5]]; // 近曲小管胞飲回收一部分，其餘成為尿蛋白
  }
  if (species === "water") {
    const urine = 0.01 + 0.12 * (1 - adh); // ADH 高：約 1%；沒有 ADH：最多約 13%
    return [["pct", 0.65], ["dtl", 0.15], ["cd", 1 - 0.8 - urine]];
  }
  if (species === "na") {
    const cd = 0.02 + 0.02 * aldo; // 醛固酮：集尿管約 4%
    return [["pct", 0.65], ["tal", 0.25], ["dct", 0.05], ["cd", cd]];
  }
  if (species === "glucose") return [["pct", 1.0]];
  return [];
}

// 管腔內濾液滲透壓（mOsm/kg）：依位置與 ADH
export function interstitium(y, maxOsm = 1200) {
  return 300 + (maxOsm - 300) * THREE.MathUtils.clamp(-y / 5, 0, 1);
}

// ───────────────────────── 小工具 ─────────────────────────
const v3 = (x, y, z = 0) => new THREE.Vector3(x, y, z);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (x) => { x = clamp01(x); return x * x * (3 - 2 * x); };
const easeInOut = (x) => { x = clamp01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
function hash(a, b) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 沿曲線預先取樣（位置＋法向＋副法向），粒子用查表定位，不必每顆粒子都算曲線
class Track {
  constructor(points, samples = 2400) {
    this.curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.5);
    this.n = samples;
    const fr = this.curve.computeFrenetFrames(samples, false);
    this.pos = []; this.N = fr.normals; this.B = fr.binormals; this.T = fr.tangents;
    for (let i = 0; i <= samples; i++) this.pos.push(this.curve.getPointAt(i / samples));
    // 控制點 i 對應的弧長比例（段落分界）
    const div = (points.length - 1) * 40;
    const L = this.curve.getLengths(div);
    this.length = L[div];
    this.ctrlU = points.map((_, i) => L[i * 40] / L[div]);
  }
  idx(u) { return Math.round(clamp01(u) * this.n); }
  at(u, out = new THREE.Vector3()) { return out.copy(this.pos[this.idx(u)]); }
  offset(u, theta, rho, out = new THREE.Vector3()) {
    const i = this.idx(u);
    return out.copy(this.pos[i])
      .addScaledVector(this.N[i], Math.cos(theta) * rho)
      .addScaledVector(this.B[i], Math.sin(theta) * rho);
  }
}

// 自寫管子：半徑可沿線變化、可帶頂點色
function tubeGeometry(track, u0, u1, radiusFn, { radial = 16, len = 200, colorFn = null } = {}) {
  const pos = [], nor = [], col = [], us = [], idx = [];
  for (let i = 0; i <= len; i++) {
    const u = u0 + (u1 - u0) * (i / len);
    const k = track.idx(u);
    const c = track.pos[k], N = track.N[k], B = track.B[k];
    const r = radiusFn(u);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const nx = Math.cos(a) * N.x + Math.sin(a) * B.x;
      const ny = Math.cos(a) * N.y + Math.sin(a) * B.y;
      const nz = Math.cos(a) * N.z + Math.sin(a) * B.z;
      pos.push(c.x + r * nx, c.y + r * ny, c.z + r * nz);
      nor.push(nx, ny, nz);
      us.push(u);
      if (colorFn) { const cc = colorFn(u); col.push(cc.r, cc.g, cc.b); }
    }
  }
  for (let i = 0; i < len; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j, b = a + radial + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  if (colorFn) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.userData.us = us;
  g.setIndex(idx);
  return g;
}

// ───────────────────────── 幾何配置（單位任意；皮質 y>0、髓質 y<0） ─────────────────────────
export const G = v3(-2.2, 2.7, 0);        // 腎絲球中心
const CAPSULE_R = 0.8, TUFT_R = 0.58;
const VP_DIR = v3(0.62, 0.78, 0).normalize();   // 血管極（右上）
const UP_DIR = v3(-0.6, -0.8, 0).normalize();   // 尿極（左下）
const UPOLE = G.clone().addScaledVector(UP_DIR, CAPSULE_R * 0.92);
export const PAPILLA = v3(1.0, -7.75, 0);

// 腎小管控制點：近曲小管 → 下行細段 → 環頂 → 上行細段 → 上行粗段 → 遠曲小管 → 集尿管
const SEG_PTS = {
  pct: [UPOLE, v3(-3.1, 1.6), v3(-3.75, 2.05), v3(-4.25, 1.5), v3(-3.6, 1.0), v3(-4.1, 0.55), v3(-3.3, 0.42),
        v3(-2.4, 0.9), v3(-1.5, 0.72), v3(-0.95, 0.45)],
  dtl: [v3(-0.72, 0.0), v3(-0.72, -1.6), v3(-0.72, -3.2)],
  tip: [v3(-0.72, -4.55), v3(-0.6, -4.92), v3(-0.25, -4.95)],
  atl: [v3(-0.1, -4.6), v3(-0.1, -3.6)],
  tal: [v3(-0.1, -2.6), v3(-0.1, -0.6), v3(-0.1, 1.2), v3(-0.32, 2.05), v3(-0.95, 2.75)],
  dct: [v3(-1.38, 3.22), v3(-1.0, 3.7), v3(-0.45, 3.25), v3(0.0, 3.82), v3(0.5, 3.3)],
  cd:  [v3(1.0, 3.45), v3(1.0, 1.0), v3(1.0, -2.0), v3(1.0, -5.0), v3(1.0, -7.2), v3(1.0, -7.6)],
};
export const SEGMENTS = [
  { id: "pct", name: "近曲小管", r: 0.165, T: 5.0, wall: 1.0 },
  { id: "dtl", name: "亨利氏環下行細段", r: 0.075, T: 2.6, wall: 0.7 },
  { id: "tip", name: "環頂", r: 0.075, T: 0.5, wall: 0.7 },
  { id: "atl", name: "上行細段", r: 0.075, T: 1.1, wall: 0.7 },
  { id: "tal", name: "上行粗段", r: 0.12, T: 2.6, wall: 1.5 },
  { id: "dct", name: "遠曲小管", r: 0.12, T: 2.4, wall: 1.1 },
  { id: "cd", name: "集尿管", r: 0.17, T: 4.2, wall: 1.0 },
];
const SEG_INDEX = Object.fromEntries(SEGMENTS.map((s, i) => [s.id, i]));
const BOWMAN_T = 1.6;          // 濾出 → 鮑氏囊 → 尿極
const EXIT_T = 0.9;            // 回收：從管腔移到管周微血管
const FADE_T = 1.4;            // 回收後沿微血管漂走、淡出
const CAP_OFFSET = v3(0, 0, -0.42);

// 血管：入球小動脈 → 腎絲球微血管叢（纏繞） → 出球小動脈
function tuftPoints() {
  // 在「血管極朝上」的座標系做兩段球面螺旋：往下繞，再錯開半圈繞回血管極
  const up = VP_DIR, side = v3(-up.y, up.x, 0), fwd = v3(0, 0, 1);
  const pts = [], K = 13;
  for (let half = 0; half < 2; half++)
    for (let k = 0; k <= K; k++) {
      const s = half === 0 ? k / K : 1 - k / K;
      const polar = 0.35 + s * 2.4;
      const az = s * 9.5 + half * Math.PI;
      const r = TUFT_R * (0.78 + 0.2 * Math.sin(k * 1.7 + half));
      const p = G.clone()
        .addScaledVector(up, Math.cos(polar) * r)
        .addScaledVector(side, Math.sin(polar) * Math.cos(az) * r)
        .addScaledVector(fwd, Math.sin(polar) * Math.sin(az) * r);
      if (!(half === 1 && k === 0)) pts.push(p);
    }
  return pts;
}

// ───────────────────────── 場景 ─────────────────────────
export function createNephronScene(canvas, { width = 1920, height = 1080, pixelRatio = 1, preserve = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: preserve });
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(width, height, false);
  renderer.setClearColor(PAL.bg, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 400);
  scene.add(new THREE.HemisphereLight(0xffeae4, 0x2a0c0c, 1.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(6, 9, 12);
  scene.add(key);

  // ── 腎臟剖面背景（腎皮質、髓質錐體、腎盂） ──
  const BEAN_C = v3(1, -6.6, -1.6), BEAN_A = 17.5, BEAN_B = 11.6;
  const INNER_A = 12.3, INNER_B = 6.6, HILUM = v3(1, -10.6, -1.5);
  {
    const sh = new THREE.Shape();
    for (let i = 0; i <= 160; i++) {
      const th = (i / 160) * Math.PI * 2;
      const notch = 4.2 * Math.exp(-Math.pow((th - 1.5 * Math.PI) / 0.42, 2));
      const x = BEAN_C.x + BEAN_A * Math.cos(th);
      const y = BEAN_C.y + BEAN_B * Math.sin(th) + notch;
      i ? sh.lineTo(x, y) : sh.moveTo(x, y);
    }
    const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 4), new THREE.MeshBasicMaterial({ color: PAL.cortex }));
    m.position.z = BEAN_C.z;
    scene.add(m);
    // 髓質錐體：底在內橢圓上、尖端朝腎門
    const innerAt = (phi) => { // 從腎門沿角度 phi 射出，與內橢圓交點
      const d = v3(Math.sin(phi), Math.cos(phi), 0);
      let lo = 0, hi = 30;
      for (let it = 0; it < 40; it++) {
        const mid = (lo + hi) / 2;
        const px = HILUM.x + d.x * mid - BEAN_C.x, py = HILUM.y + d.y * mid - BEAN_C.y;
        (px * px) / (INNER_A * INNER_A) + (py * py) / (INNER_B * INNER_B) < 1 ? (lo = mid) : (hi = mid);
      }
      return v3(HILUM.x + d.x * lo, HILUM.y + d.y * lo);
    };
    const pyramids = [[0, 0.56], [1.12, 0.42], [-1.12, 0.42], [1.95, 0.32], [-1.95, 0.32]];
    for (const [phi, half] of pyramids) {
      const apex = HILUM.clone().add(v3(Math.sin(phi), Math.cos(phi)).multiplyScalar(2.85));
      const pts = [apex];
      for (let i = 0; i <= 24; i++) pts.push(innerAt(phi - half + (2 * half * i) / 24));
      const s2 = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.y)));
      const g = new THREE.ShapeGeometry(s2, 8);
      // 頂點色：底（300）→ 尖（1200），越深越亮、偏暖
      const c0 = new THREE.Color(PAL.medullaBase), c1 = new THREE.Color(PAL.medullaApex);
      const base = innerAt(phi), span = base.distanceTo(apex);
      const col = [], P = g.attributes.position;
      for (let i = 0; i < P.count; i++) {
        const d = v3(P.getX(i), P.getY(i)).distanceTo(apex) / span;
        const c = c0.clone().lerp(c1, clamp01(1 - d));
        col.push(c.r, c.g, c.b);
      }
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      const pm = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true }));
      pm.position.z = BEAN_C.z + 0.02;
      scene.add(pm);
      // 細直條紋（髓質放射狀外觀）
      const lines = [];
      for (let i = 1; i < 12; i++) {
        const b = innerAt(phi - half + (2 * half * i) / 12);
        lines.push(b.x, b.y, 0, apex.x * 0.85 + b.x * 0.15, apex.y * 0.85 + b.y * 0.15, 0);
      }
      const lg = new THREE.BufferGeometry();
      lg.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3));
      const ln = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x6a4640, transparent: true, opacity: 0.35 }));
      ln.position.z = BEAN_C.z + 0.04;
      scene.add(ln);
    }
    // 腎盂＋輸尿管
    const pel = new THREE.Shape();
    for (let i = 0; i <= 60; i++) {
      const th = (i / 60) * Math.PI * 2;
      const x = HILUM.x + 3.3 * Math.cos(th), y = HILUM.y - 0.6 + 1.6 * Math.sin(th);
      i ? pel.lineTo(x, y) : pel.moveTo(x, y);
    }
    const pm = new THREE.Mesh(new THREE.ShapeGeometry(pel), new THREE.MeshBasicMaterial({ color: PAL.pelvis, transparent: true, opacity: 0.45 }));
    pm.position.z = BEAN_C.z + 0.06;
    scene.add(pm);
    const ur = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 6), pm.material);
    ur.position.set(HILUM.x, HILUM.y - 4.8, BEAN_C.z + 0.06);
    scene.add(ur);
  }

  // ── 腎小管（一條連續曲線；各段分界由控制點決定） ──
  const segOrder = SEGMENTS.map((s) => s.id);
  const allPts = [], segCtrl = [];
  for (const id of segOrder) {
    segCtrl.push(allPts.length);
    allPts.push(...SEG_PTS[id]);
  }
  const tube = new Track(allPts);
  const bounds = segCtrl.map((i) => tube.ctrlU[i]);
  bounds[0] = 0; bounds.push(1);
  const segOf = (u) => { for (let k = SEGMENTS.length - 1; k >= 0; k--) if (u >= bounds[k]) return k; return 0; };
  const radiusAt = (u) => {
    // 分界處 2% 弧長內平滑過渡
    const k = segOf(u), r = SEGMENTS[k].r;
    const w = 0.012;
    if (k > 0 && u - bounds[k] < w) return THREE.MathUtils.lerp(SEGMENTS[k - 1].r, r, smooth((u - bounds[k]) / w));
    return r;
  };

  // 濾液滲透壓（沿管腔）
  const osmAt = (u, adh, mx = 1200) => {
    const k = segOf(u), id = SEGMENTS[k].id, f = (u - bounds[k]) / (bounds[k + 1] - bounds[k]);
    const y = tube.at(u, _v).y;
    const blocked = (1200 - mx) / 1000;                 // Loop 利尿劑：稀釋段失效
    const talEnd = 100 + 200 * blocked, dctEnd = talEnd - 20 * (1 - blocked);
    if (id === "pct") return 300;
    if (id === "dtl") return interstitium(y, mx);
    if (id === "tip") return mx;
    if (id === "atl") return interstitium(y, mx) - 60 * f;
    if (id === "tal") return THREE.MathUtils.lerp(interstitium(-2.6, mx) - 60, talEnd, smooth(f));
    if (id === "dct") return THREE.MathUtils.lerp(talEnd, dctEnd, f);
    if (id === "cd") return (1 - adh) * THREE.MathUtils.lerp(dctEnd, Math.max(50, dctEnd - 30), f) + adh * Math.max(dctEnd, interstitium(y, mx));
    return 300;
  };
  const _v = new THREE.Vector3();
  const OSM_STOPS = [[50, new THREE.Color(0xfff6e6)], [300, new THREE.Color(0xf0dca0)], [1200, new THREE.Color(0xd9861a)]];
  const osmColor = (o) => {
    if (o <= OSM_STOPS[0][0]) return OSM_STOPS[0][1].clone();
    for (let i = 1; i < OSM_STOPS.length; i++)
      if (o <= OSM_STOPS[i][0]) {
        const [a, ca] = OSM_STOPS[i - 1], [b, cb] = OSM_STOPS[i];
        return ca.clone().lerp(cb, (o - a) / (b - a));
      }
    return OSM_STOPS[OSM_STOPS.length - 1][1].clone();
  };

  const walls = SEGMENTS.map((s, k) => {
    const g = tubeGeometry(tube, bounds[k], bounds[k + 1], (u) => radiusAt(u) * 1.0, { len: Math.max(40, Math.round((bounds[k + 1] - bounds[k]) * 900)) });
    const m = new THREE.MeshStandardMaterial({
      color: PAL.tubule, roughness: 0.55, metalness: 0.0, transparent: true, opacity: 0.3,
      depthWrite: false, side: THREE.DoubleSide, emissive: PAL.tubule, emissiveIntensity: 0.0,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 4;
    scene.add(mesh);
    return mesh;
  });
  // 上行粗段管壁較厚：外圈再加一層
  {
    const k = SEG_INDEX.tal;
    const g = tubeGeometry(tube, bounds[k], bounds[k + 1], (u) => radiusAt(u) * 1.28, { len: 160 });
    const m = new THREE.MeshStandardMaterial({ color: PAL.tubule, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 5;
    scene.add(mesh);
    walls[k].userData.outer = mesh;
  }
  // 集尿管上方：其他腎元匯入的皮質集尿管（裝飾）
  {
    const t2 = new Track([v3(1.0, 4.7), v3(1.0, 4.1), v3(1.0, 3.45)], 60);
    const g = tubeGeometry(t2, 0, 1, () => 0.17, { len: 30 });
    const mesh = new THREE.Mesh(g, walls[SEG_INDEX.cd].material);
    mesh.renderOrder = 4;
    scene.add(mesh);
  }
  // 管腔濾液（頂點色 = 滲透壓）
  const lumenGeo = tubeGeometry(tube, 0.0, 1.0, (u) => radiusAt(u) * 0.72, { len: 900, radial: 12, colorFn: (u) => osmColor(osmAt(u, 1)) });
  const lumen = new THREE.Mesh(lumenGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.42, depthWrite: false }));
  lumen.renderOrder = 2;
  scene.add(lumen);
  let lumenAdh = 1, lumenMax = 1200;
  const updateLumen = (adh, mx = 1200) => {
    const mxChanged = Math.abs(mx - lumenMax) > 2;
    if (Math.abs(adh - lumenAdh) < 0.004 && !mxChanged) return;
    lumenAdh = adh;
    lumenMax = mx;
    const us = lumenGeo.userData.us, col = lumenGeo.attributes.color;
    const from = mxChanged ? 0 : bounds[SEG_INDEX.cd];
    for (let i = 0; i < us.length; i++) {
      if (us[i] < from) continue;
      const c = osmColor(osmAt(us[i], adh, mx));
      col.setXYZ(i, c.r, c.g, c.b);
    }
    col.needsUpdate = true;
  };

  // 管周微血管：沿腎小管、在其後方
  const capPts = [];
  for (let i = 0; i <= 120; i++) {
    const u = i / 120;
    const p = tube.at(u).add(CAP_OFFSET);
    const k = tube.idx(u);
    p.addScaledVector(tube.N[k], 0.08 * Math.sin(i * 0.9));
    capPts.push(p);
  }
  const capTrack = new Track(capPts, 1200);
  const capColA = new THREE.Color(PAL.artery), capColB = new THREE.Color(PAL.venous);
  const capMesh = new THREE.Mesh(
    tubeGeometry(capTrack, 0, 1, () => 0.055, { len: 500, radial: 8, colorFn: (u) => capColA.clone().lerp(capColB, u) }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  capMesh.renderOrder = 1;
  scene.add(capMesh);
  const capPoint = (u, out) => capTrack.at(u, out);

  // 鮑氏囊（雙層殼，開口於尿極）
  const capsule = new THREE.Group();
  {
    const mk = (r, op) => {
      const g = new THREE.SphereGeometry(r, 48, 32);
      const m = new THREE.MeshStandardMaterial({ color: PAL.capsule, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5 });
      const mesh = new THREE.Mesh(g, m);
      mesh.position.copy(G);
      mesh.renderOrder = 3;
      return mesh;
    };
    capsule.add(mk(CAPSULE_R, 0.16), mk(CAPSULE_R * 1.08, 0.1));
    scene.add(capsule);
  }
  // 血管
  const afferentPts = [v3(-4.4, 4.75, 0.3), v3(-3.2, 4.45, 0.25), v3(-2.2, 4.0, 0.12), G.clone().addScaledVector(VP_DIR, 0.95).add(v3(-0.18, 0, 0.05))];
  const tuft = tuftPoints();
  const efferentPts = [G.clone().addScaledVector(VP_DIR, 0.95).add(v3(0.2, -0.05, -0.05)), v3(-0.9, 3.95, -0.15), v3(0.0, 4.35, -0.3), v3(0.6, 4.75, -0.42)];
  const bloodTrack = new Track([...afferentPts, ...tuft, ...efferentPts], 3000);
  const bU = { aff: bloodTrack.ctrlU[afferentPts.length - 1], eff: bloodTrack.ctrlU[afferentPts.length + tuft.length] };
  const bloodR = (u) => (u < bU.aff ? 0.15 : u > bU.eff ? 0.12 : 0.085);
  const bloodCol = (u) => (u < bU.eff ? capColA.clone() : capColA.clone().lerp(capColB, (u - bU.eff) / (1 - bU.eff)));
  const vessel = new THREE.Mesh(
    tubeGeometry(bloodTrack, 0, 1, bloodR, { len: 1200, radial: 12, colorFn: bloodCol }),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
  );
  vessel.renderOrder = 3;
  scene.add(vessel);

  // ── 粒子 ──
  const rbcGeo = (() => { // 雙凹圓盤
    const pts = [];
    for (let i = 0; i <= 12; i++) {
      const r = (i / 12) * 0.065;
      const h = 0.012 + 0.022 * Math.pow(r / 0.065, 2) * (1 - Math.pow(r / 0.065, 6));
      pts.push(new THREE.Vector2(r, h));
    }
    for (let i = 12; i >= 0; i--) pts.push(new THREE.Vector2(pts[i].x, -pts[i].y));
    const g = new THREE.LatheGeometry(pts, 20);
    g.rotateX(Math.PI / 2); // 圓盤法向沿 z → lookAt 時面向前進方向
    return g;
  })();
  const species = {
    water: { n: 1100, geo: new THREE.SphereGeometry(0.042, 8, 6), color: PAL.water, seed: 11 },
    na: { n: 520, geo: new THREE.IcosahedronGeometry(0.05, 0), color: PAL.na, seed: 23 },
    glucose: { n: 160, geo: new THREE.CylinderGeometry(0.058, 0.058, 0.03, 6).rotateX(Math.PI / 2), color: PAL.glucose, seed: 37 },
    secreted: { n: 90, geo: new THREE.TetrahedronGeometry(0.055), color: PAL.secreted, seed: 51 },
    rbc: { n: 70, geo: rbcGeo, color: PAL.rbc, seed: 67 },
    albumin: { n: 46, geo: new THREE.SphereGeometry(0.052, 12, 8), color: PAL.albumin, seed: 79 },
    albuminF: { n: 90, geo: new THREE.SphereGeometry(0.052, 12, 8), color: PAL.albumin, seed: 91 }, // 腎病蛋白尿：漏進濾液的白蛋白
  };
  for (const [name, s] of Object.entries(species)) {
    const m = new THREE.MeshStandardMaterial({ color: s.color, roughness: 0.35, emissive: s.color, emissiveIntensity: name === "rbc" ? 0.15 : 0.35 });
    s.mesh = new THREE.InstancedMesh(s.geo, m, s.n);
    s.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    s.mesh.frustumCulled = false;
    s.mesh.renderOrder = 0;
    scene.add(s.mesh);
  }

  // 各段在管內的旅行時間
  const segStart = []; let acc = 0;
  for (const s of SEGMENTS) { segStart.push(acc); acc += s.T; }
  const TUBE_T = acc;
  const PERIOD = BOWMAN_T + TUBE_T + 3.2;
  const uAtTime = (a) => { // 管內時間 a → 弧長比例 u
    if (a <= 0) return 0;
    if (a >= TUBE_T) return 1;
    let k = SEGMENTS.length - 1;
    while (k > 0 && a < segStart[k]) k--;
    const f = (a - segStart[k]) / SEGMENTS[k].T;
    return bounds[k] + f * (bounds[k + 1] - bounds[k]);
  };

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _p2 = new THREE.Vector3();
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  let pScale = 1;
  const setInst = (mesh, i, pos, scale, look = null) => {
    if (mesh.userData.barrier !== true) scale *= pScale;
    if (scale <= 0.001) { mesh.setMatrixAt(i, ZERO); return; }
    if (look) { _m.lookAt(pos, look, THREE.Object3D.DEFAULT_UP); _q.setFromRotationMatrix(_m); } else _q.identity();
    _s.setScalar(scale);
    _m.compose(pos, _q, _s);
    mesh.setMatrixAt(i, _m);
  };
  const tuftU0 = bU.aff, tuftU1 = bU.eff;
  // 濾出：從微血管叢某處 → 囊壁 → 沿囊壁到尿極
  const bowmanPos = (j, seed, f, out) => {
    const su = tuftU0 + (tuftU1 - tuftU0) * (0.08 + 0.84 * hash(j, seed + 5));
    const p0 = bloodTrack.at(su, _p2);
    const dir0 = p0.clone().sub(G).normalize();
    if (f < 0.35) return out.copy(p0).lerp(G.clone().addScaledVector(dir0, CAPSULE_R * 0.88), smooth(f / 0.35));
    const g2 = (f - 0.35) / 0.65;
    const d = dir0.clone().lerp(UP_DIR, smooth(g2)).normalize();
    return out.copy(G).addScaledVector(d, CAPSULE_R * THREE.MathUtils.lerp(0.88, 0.92, g2));
  };

  function updateFiltrate(name, t, p) {
    const s = species[name];
    const vis = name === "albuminF" ? (p.phys?.nephrotic ? 1 : 0) * (p.show?.albumin ?? 1) : p.show?.[name] ?? 1;
    const table = fates(name, p);
    for (let j = 0; j < s.n; j++) {
      const x = t / PERIOD + hash(j, s.seed);
      const cyc = Math.floor(x), age = (x - cyc) * PERIOD;
      const theta = hash(j, s.seed + 1) * Math.PI * 2 + age * 0.35;
      const rho = Math.sqrt(hash(j, s.seed + 2)) * 0.55;
      if (vis <= 0) { s.mesh.setMatrixAt(j, ZERO); continue; }
      if (age < BOWMAN_T) { setInst(s.mesh, j, bowmanPos(j, s.seed, age / BOWMAN_T, _p), vis); continue; }
      const a = age - BOWMAN_T;
      // 命運
      const r = hash(j * 7 + cyc, s.seed + 3);
      let fateK = -1, fateF = 0, accP = 0;
      for (const [seg, pr] of table) {
        if (r < accP + pr) {
          fateK = SEG_INDEX[seg];
          let f = hash(j * 11 + cyc, s.seed + 4);
          if (name === "glucose") f = r < 0.9 ? f * 0.6 : 0.6 + f * 0.35; // SGLT2（前段）約 90%，SGLT1（S3）其餘
          fateF = 0.04 + 0.92 * f;
          break;
        }
        accP += pr;
      }
      const te = fateK >= 0 ? segStart[fateK] + fateF * SEGMENTS[fateK].T : Infinity;
      if (a < te && a < TUBE_T) {
        const u = uAtTime(a);
        setInst(s.mesh, j, tube.offset(u, theta, rho * radiusAt(u), _p), vis);
      } else if (a >= te) {
        const ue = uAtTime(te), ex = a - te;
        if (ex < EXIT_T) {
          tube.offset(ue, theta, rho * radiusAt(ue), _p);
          capPoint(ue, _p2);
          _p.lerp(_p2, smooth(ex / EXIT_T));
          setInst(s.mesh, j, _p, vis);
        } else if (ex < EXIT_T + FADE_T) {
          const g = (ex - EXIT_T) / FADE_T;
          capPoint(Math.min(1, ue + g * 0.04), _p);
          setInst(s.mesh, j, _p, vis * (1 - smooth(g)));
        } else s.mesh.setMatrixAt(j, ZERO);
      } else {
        // 進入尿液：從乳頭滴出、淡出
        const g = (a - TUBE_T) / 2.2;
        if (g < 1) {
          _p.copy(PAPILLA).add(_p2.set(Math.cos(theta) * rho * 0.25, -g * 1.3, Math.sin(theta) * rho * 0.25));
          setInst(s.mesh, j, _p, vis * (1 - smooth(g)));
        } else s.mesh.setMatrixAt(j, ZERO);
      }
    }
    s.mesh.instanceMatrix.needsUpdate = true;
  }

  // 分泌：從管周微血管進入管腔，再隨濾液流到尿液（近曲小管：有機酸與藥物；集尿管：K⁺、H⁺）
  function updateSecreted(t, p) {
    const s = species.secreted, vis = (p.secretion ?? 0) * (p.show?.secreted ?? 1);
    for (let j = 0; j < s.n; j++) {
      if (vis <= 0.001) { s.mesh.setMatrixAt(j, ZERO); continue; }
      const x = t / PERIOD + hash(j, s.seed);
      const cyc = Math.floor(x), age = (x - cyc) * PERIOD;
      const inPct = hash(j * 3 + cyc, s.seed + 1) < 0.5;
      const k = inPct ? SEG_INDEX.pct : SEG_INDEX.cd;
      const f = inPct ? 0.45 + 0.45 * hash(j, s.seed + 2) : 0.1 + 0.6 * hash(j, s.seed + 2);
      const t0 = segStart[k] + f * SEGMENTS[k].T;
      const theta = hash(j, s.seed + 3) * Math.PI * 2 + age * 0.35, rho = Math.sqrt(hash(j, s.seed + 4)) * 0.5;
      const u0 = uAtTime(t0);
      if (age < EXIT_T) {
        capPoint(u0, _p);
        tube.offset(u0, theta, rho * radiusAt(u0), _p2);
        _p.lerp(_p2, smooth(age / EXIT_T));
        setInst(s.mesh, j, _p, vis * smooth(age / 0.3));
        continue;
      }
      const a = t0 + (age - EXIT_T);
      if (a < TUBE_T) { const u = uAtTime(a); setInst(s.mesh, j, tube.offset(u, theta, rho * radiusAt(u), _p), vis); }
      else {
        const g = (a - TUBE_T) / 2.2;
        if (g < 1) { _p.copy(PAPILLA).add(_p2.set(0, -g * 1.3, 0)); setInst(s.mesh, j, _p, vis * (1 - smooth(g))); }
        else s.mesh.setMatrixAt(j, ZERO);
      }
    }
    s.mesh.instanceMatrix.needsUpdate = true;
  }

  const BLOOD_T = 7.5;
  function updateBlood(name, t, p) {
    const s = species[name], vis = p.show?.[name] ?? 1;
    for (let j = 0; j < s.n; j++) {
      if (vis <= 0) { s.mesh.setMatrixAt(j, ZERO); continue; }
      const u = (t / BLOOD_T + hash(j, s.seed)) % 1;
      const theta = hash(j, s.seed + 1) * Math.PI * 2, rho = Math.sqrt(hash(j, s.seed + 2)) * 0.45 * bloodR(u);
      bloodTrack.offset(u, theta, rho, _p);
      const ahead = bloodTrack.offset(Math.min(1, u + 0.004), theta, rho, new THREE.Vector3());
      const fade = smooth(u / 0.03) * smooth((1 - u) / 0.03);
      setInst(s.mesh, j, _p, vis * fade, name === "rbc" ? ahead : null);
    }
    s.mesh.instanceMatrix.needsUpdate = true;
  }

  // ── 濾過屏障特寫（另一個小世界，放在 x = 60） ──
  const D0 = v3(60, 0, 0);
  const barrier = new THREE.Group();
  barrier.position.copy(D0);
  scene.add(barrier);
  const BAR = { lumenY: 1.9, endoY: [1.05, 1.25], gbmY: [0.55, 0.95], podoY: [0.08, 0.45], slitY: 0.16, width: 9, depth: 2.4 };
  const fenX = [], slitX = [];
  {
    const mat = (c, op = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, transparent: op < 1, opacity: op, depthWrite: op >= 1 });
    // 微血管腔（血液側）淡紅背景
    const lum = new THREE.Mesh(new THREE.BoxGeometry(BAR.width, 1.6, 0.05), new THREE.MeshBasicMaterial({ color: 0x5a1416 }));
    lum.position.set(0, 2.1, -BAR.depth / 2 - 0.1);
    barrier.add(lum);
    const bs = new THREE.Mesh(new THREE.BoxGeometry(BAR.width, 1.6, 0.05), new THREE.MeshBasicMaterial({ color: 0x2a1a14 }));
    bs.position.set(0, -0.75, -BAR.depth / 2 - 0.1);
    barrier.add(bs);
    // 內皮：一節一節，中間是窗孔
    const n = 7, cell = BAR.width / n;
    for (let i = 0; i < n; i++) {
      const x0 = -BAR.width / 2 + i * cell;
      const gap = 0.42;
      const b = new THREE.Mesh(new THREE.BoxGeometry(cell - gap, BAR.endoY[1] - BAR.endoY[0], BAR.depth), mat(0xc8545a));
      b.position.set(x0 + (cell - gap) / 2 + gap / 2, (BAR.endoY[0] + BAR.endoY[1]) / 2, 0);
      barrier.add(b);
      if (i > 0) fenX.push(x0);
    }
    // 基底膜（帶負電）
    const gbm = new THREE.Mesh(new THREE.BoxGeometry(BAR.width, BAR.gbmY[1] - BAR.gbmY[0], BAR.depth), mat(0xa88f9a, 0.55));
    gbm.position.set(0, (BAR.gbmY[0] + BAR.gbmY[1]) / 2, 0);
    gbm.renderOrder = 6;
    barrier.add(gbm);
    // 負電荷記號
    const minusGeo = new THREE.BoxGeometry(0.16, 0.035, 0.035);
    for (let i = 0; i < 16; i++) {
      const mm = new THREE.Mesh(minusGeo, new THREE.MeshBasicMaterial({ color: 0x9fd8ff }));
      mm.position.set(-BAR.width / 2 + 0.3 + i * (BAR.width - 0.6) / 15, (BAR.gbmY[0] + BAR.gbmY[1]) / 2 + (i % 2 ? 0.1 : -0.1), BAR.depth / 2 + 0.02);
      barrier.add(mm);
    }
    // 足細胞足突（圓柱，沿 z）與裂孔隔膜
    const m2 = 12, pitch = BAR.width / m2;
    for (let i = 0; i < m2; i++) {
      const x = -BAR.width / 2 + pitch * (i + 0.5);
      const c = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, BAR.depth - 0.42, 6, 14), mat(PAL.capsule));
      c.rotation.x = Math.PI / 2;
      c.position.set(x, (BAR.podoY[0] + BAR.podoY[1]) / 2 + 0.02, 0);
      c.scale.set(1, 1, 0.85);
      barrier.add(c);
      if (i > 0) {
        const sx = x - pitch / 2;
        slitX.push(sx);
        const sd = new THREE.Mesh(new THREE.BoxGeometry(pitch - 0.42, 0.025, BAR.depth), new THREE.MeshBasicMaterial({ color: 0xfff0e0, transparent: true, opacity: 0.8 }));
        sd.position.set(sx, BAR.slitY, 0);
        barrier.add(sd);
      }
    }
  }
  const barrierParticles = { rbc: 14, albumin: 16, water: 60, na: 30, glucose: 18 };
  const barMeshes = {};
  for (const [name, n] of Object.entries(barrierParticles)) {
    const s = species[name];
    const sc = name === "rbc" ? 2.6 : 1.9;
    const m = new THREE.InstancedMesh(s.geo, s.mesh.material, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.userData.scale = sc;
    m.userData.barrier = true;
    barrier.add(m);
    barMeshes[name] = m;
  }
  function updateBarrier(t, p) {
    const BP = 6.0;
    const W = BAR.width / 2 - 0.3;
    for (const [name, m] of Object.entries(barMeshes)) {
      const n = barrierParticles[name], sc = m.userData.scale * (p.show?.[name] ?? 1);
      for (let j = 0; j < n; j++) {
        const seed = 101 + name.length * 13;
        const x = t / BP + hash(j, seed);
        const cyc = Math.floor(x), f = x - cyc;
        const z = (hash(j, seed + 1) - 0.5) * (BAR.depth - 0.6);
        if (name === "rbc") { // 沿微血管腔流過，偶爾擦過內皮
          const y = BAR.lumenY + 0.25 + hash(j, seed + 2) * 0.6;
          _p.set(-W - 0.6 + f * (2 * W + 1.2), y, z);
          setInst(m, j, _p, sc * smooth(f / 0.06) * smooth((1 - f) / 0.06), _p2.set(_p.x + 1, _p.y, _p.z));
          continue;
        }
        const g = fenX[Math.floor(hash(j * 5 + cyc, seed + 3) * fenX.length)];
        const sl = slitX.reduce((a, b) => (Math.abs(b - g) < Math.abs(a - g) ? b : a), slitX[0]) + (hash(j, seed + 4) - 0.5) * 0.1;
        const yTop = BAR.lumenY + 0.1 + hash(j, seed + 2) * 0.3;
        const x0 = g - 2.2 - hash(j, seed + 6);
        let pos;
        if (f < 0.3) pos = _p.set(THREE.MathUtils.lerp(x0, g, f / 0.3), yTop, z);
        else if (name === "albumin" && !(p.phys?.nephrotic && hash(j, seed + 9) < 0.6)) { // 下到基底膜表面就被推回（大小＋負電）；腎病時多數漏過去
          const h = (f - 0.3) / 0.7;
          const dip = Math.sin(Math.min(1, h * 1.6) * Math.PI);
          const yy = THREE.MathUtils.lerp(yTop, BAR.gbmY[1] + 0.12, dip);
          pos = _p.set(g + h * 2.4, h < 0.625 ? yy : yTop + (h - 0.625) * 0.4, z);
        } else {
          const h = (f - 0.3) / 0.7;
          if (h < 0.3) pos = _p.set(g, THREE.MathUtils.lerp(yTop, BAR.gbmY[1], h / 0.3), z);
          else if (h < 0.55) { const q = (h - 0.3) / 0.25; pos = _p.set(THREE.MathUtils.lerp(g, sl, q), THREE.MathUtils.lerp(BAR.gbmY[1], BAR.gbmY[0], q), z); }
          else if (h < 0.75) pos = _p.set(sl, THREE.MathUtils.lerp(BAR.gbmY[0], BAR.slitY - 0.1, (h - 0.55) / 0.2), z);
          else pos = _p.set(sl + (h - 0.75) * 0.8, THREE.MathUtils.lerp(BAR.slitY - 0.1, -1.3, (h - 0.75) / 0.25), z);
        }
        const fade = smooth(f / 0.05) * smooth((1 - f) / 0.06);
        setInst(m, j, pos, sc * fade);
      }
      m.instanceMatrix.needsUpdate = true;
    }
  }

  // ── 標註錨點（給 HTML 疊字投影用） ──
  const segMid = (id, f = 0.5) => tube.at(bounds[SEG_INDEX[id]] + f * (bounds[SEG_INDEX[id] + 1] - bounds[SEG_INDEX[id]]));
  const anchors = {
    kidney: v3(1, -6.6, 0), glomerulus: G.clone(), bowman: G.clone().addScaledVector(UP_DIR, CAPSULE_R),
    afferent: afferentPts[1].clone(), efferent: efferentPts[2].clone(),
    pct: segMid("pct", 0.35), dtl: segMid("dtl", 0.55), tip: segMid("tip", 0.5), atl: segMid("atl", 0.5),
    tal: segMid("tal", 0.35), dct: segMid("dct", 0.5), cd: segMid("cd", 0.55), papilla: PAPILLA.clone(),
    capillary: capTrack.at(0.18), maculaDensa: segMid("tal", 0.98),
    cdTop: segMid("cd", 0.12), cdDeep: segMid("cd", 0.85), pctEarly: segMid("pct", 0.2), pctLate: segMid("pct", 0.8),
    endo: D0.clone().add(v3(-2.4, 1.15, 1.2)), gbm: D0.clone().add(v3(1.2, 0.75, 1.2)), podo: D0.clone().add(v3(-1.8, 0.27, 1.2)),
    slit: D0.clone().add(v3(slitX[7] ?? 1.5, BAR.slitY, 1.2)), fen: D0.clone().add(v3(fenX[3] ?? 0, 1.15, 1.2)),
    bloodSide: D0.clone().add(v3(3.4, 2.3, 0)), urineSide: D0.clone().add(v3(3.4, -0.7, 0)),
  };

  // ── 鏡頭 ──
  const OV = { pos: v3(-0.9, -1.3, 21.5), tgt: v3(-0.9, -1.4, 0) };
  const SHOTS = {
    open: { keys: [{ at: 0, pos: v3(1, -6.6, 36), tgt: v3(1, -6.6, 0) }, { at: 0.18, pos: v3(1, -6.6, 36), tgt: v3(1, -6.6, 0) }, { at: 1, ...OV }] },
    overview: { keys: [{ at: 0, ...OV }, { at: 1, pos: v3(2.6, -1.0, 20.8), tgt: v3(-0.9, -1.4, 0) }] },
    forces: { fly: 1.6, keys: [{ at: 0, pos: v3(-0.6, 3.1, 6.2), tgt: v3(-1.6, 2.75, 0) }, { at: 1, pos: v3(-0.7, 3.0, 5.4), tgt: v3(-1.6, 2.75, 0) }] },
    barrier: { cut: true, keys: [{ at: 0, pos: D0.clone().add(v3(0.5, 1.4, 10.5)), tgt: D0.clone().add(v3(0, 0.55, 0)) }, { at: 1, pos: D0.clone().add(v3(-0.4, 1.1, 9.4)), tgt: D0.clone().add(v3(0, 0.5, 0)) }] },
    pct: { cut: true, keys: [{ at: 0, pos: v3(-2.2, 0.5, 6.4), tgt: v3(-2.8, 1.25, 0) }, { at: 1, pos: v3(-1.6, 0.7, 6.0), tgt: v3(-2.2, 1.05, 0) }] },
    loop: { fly: 1.6, keys: [{ at: 0, pos: v3(2.6, -2.2, 13.0), tgt: v3(0.6, -2.5, 0) }, { at: 1, pos: v3(1.9, -2.6, 12.2), tgt: v3(0.6, -2.6, 0) }] },
    distal: { fly: 1.4, keys: [{ at: 0, pos: v3(0.6, 2.8, 6.4), tgt: v3(-0.2, 3.2, 0) }, { at: 0.3, pos: v3(0.9, 2.5, 6.6), tgt: v3(0.1, 3.0, 0) },
      { at: 0.55, pos: v3(3.4, -1.5, 9.0), tgt: v3(1.4, -2.0, 0) }, { at: 1, pos: v3(3.8, -5.0, 8.0), tgt: v3(1.6, -5.2, 0) }] },
    summary: { fly: 2.2, keys: [{ at: 0, pos: v3(3.4, -1.3, 22.5), tgt: v3(3.4, -1.4, 0) }, { at: 1, pos: v3(3.4, -1.3, 23.5), tgt: v3(3.4, -1.5, 0) }] }, // 腎元靠左，右邊留給回收帳本
  };
  const poseAt = (shot, f) => {
    const k = SHOTS[shot].keys;
    if (f <= k[0].at) return k[0];
    for (let i = 1; i < k.length; i++)
      if (f <= k[i].at) {
        const g = easeInOut((f - k[i - 1].at) / (k[i].at - k[i - 1].at));
        return { pos: k[i - 1].pos.clone().lerp(k[i].pos, g), tgt: k[i - 1].tgt.clone().lerp(k[i].tgt, g) };
      }
    return k[k.length - 1];
  };
  function cameraAt(t, timeline) {
    const shots = timeline.shots;
    let i = shots.length - 1;
    while (i > 0 && t < shots[i].start) i--;
    const sh = shots[i], def = SHOTS[sh.id];
    const local = Math.max(0, t - sh.start), f = clamp01(local / sh.dur);
    let pose = poseAt(sh.id, f);
    if (i > 0 && def.fly && !def.cut && local < def.fly) {
      const prev = poseAt(shots[i - 1].id, 1);
      const g = easeInOut(local / def.fly);
      pose = { pos: prev.pos.clone().lerp(pose.pos, g), tgt: prev.tgt.clone().lerp(pose.tgt, g) };
    }
    return { shot: sh.id, index: i, local, f, pos: pose.pos, tgt: pose.tgt };
  }

  // 每段的預設參數（影片用；互動網頁可覆寫）
  function paramsAt(t, timeline) {
    const c = cameraAt(t, timeline);
    const sh = timeline.shots[c.index];
    const p = { adh: 1, aldo: 1, secretion: 0, focus: null, shot: c.shot, local: c.local };
    if (c.shot === "overview") {
      // 依旁白順序逐段亮起
      const order = ["glom", "pct", "loop", "dct", "cd"];
      p.focus = order[Math.min(order.length - 1, Math.floor(clamp01((c.local - 0.8) / (sh.dur - 1.6)) * order.length))];
    }
    if (c.shot === "forces") p.focus = "glom";
    if (c.shot === "pct") p.focus = "pct";
    if (c.shot === "loop") p.focus = "loop";
    if (c.shot === "distal") {
      p.focus = c.f < 0.3 ? "dct" : "cd";
      if (sh.adhDropAt != null) p.adh = 1 - smooth((c.local - sh.adhDropAt) / 1.2);
    }
    if (c.shot === "summary") {
      p.secretion = smooth(c.local / 1.5);
      const ss = sh.sentences || [];
      const k = ss.findIndex((s, i) => c.local < (ss[i + 1]?.start ?? Infinity));
      // 結論句：依「腎絲球過濾 → 腎小管回收 → ADH 濃縮」依序亮起
      const last = ss[ss.length - 1];
      const f = last ? (c.local - last.start) / (last.end - last.start) : -1;
      p.focus = k < ss.length - 1 ? null : f < 0.25 ? "glom" : f < 0.55 ? "loop" : f < 0.72 ? "cd" : null;
    }
    return p;
  }

  const FOCUS_SEGS = { glom: [], pct: ["pct"], loop: ["dtl", "tip", "atl", "tal"], dct: ["dct"], cd: ["cd"], tal: ["tal"], dtl: ["dtl"] };
  function applyFocus(focus) {
    const on = focus ? new Set(FOCUS_SEGS[focus] ?? [focus]) : null;
    SEGMENTS.forEach((s, k) => {
      const m = walls[k].material;
      const lit = on && on.has(s.id);
      m.opacity = on ? (lit ? 0.5 : 0.17) : 0.3;
      m.emissiveIntensity = lit ? 0.35 : 0.0;
    });
    capsule.children.forEach((c, i) => { c.material.opacity = (focus === "glom" ? 0.26 : 0.16) * (i ? 0.6 : 1); });
  }

  // ── 主入口 ──
  let lastFocus = "∅";
  function renderAt(t, params = {}) {
    const p = params;
    const adh = p.adh ?? 1;
    updateLumen(adh, p.phys?.maxOsm ?? 1200);
    if (p.focus !== lastFocus) { applyFocus(p.focus); lastFocus = p.focus; }
    const inBarrier = p.shot === "barrier";
    if (!p.freeCamera && p.cam) {
      camera.position.copy(p.cam.pos);
      camera.lookAt(p.cam.tgt);
    }
    // 近拍時粒子縮小（看起來大小接近），遠景維持原大小
    const camDist = p.freeCamera && p.orbitTarget ? camera.position.distanceTo(p.orbitTarget) : (p.cam ? p.cam.pos.distanceTo(p.cam.tgt) : 20);
    pScale = Math.min(1.15, Math.max(0.42, Math.pow(camDist / 18, 0.75)));
    for (const name of ["water", "na", "glucose", "albuminF"]) updateFiltrate(name, t, p);
    updateSecreted(t, p);
    updateBlood("rbc", t, p);
    updateBlood("albumin", t, p);
    barrier.visible = inBarrier || p.showBarrier === true;
    if (barrier.visible) updateBarrier(t, p);
    renderer.render(scene, camera);
  }

  function setSize(w, h, pr = pixelRatio) {
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  // 世界座標 → 畫面像素（給 HTML 疊字）
  function project(v, w, h) {
    const q = v.clone().project(camera);
    return { x: (q.x * 0.5 + 0.5) * w, y: (-q.y * 0.5 + 0.5) * h, visible: q.z < 1 && q.z > -1 };
  }

  return {
    THREE, renderer, scene, camera, renderAt, cameraAt, paramsAt, setSize, project, anchors, SHOTS,
    osmAt: (seg, f, adh = 1) => osmAt(bounds[SEG_INDEX[seg]] + f * (bounds[SEG_INDEX[seg] + 1] - bounds[SEG_INDEX[seg]]), adh),
    overviewPose: OV, barrierCenter: D0,
  };
}

// 影片與網頁共用的預設時間軸（真正的時間軸由 tools/build_timeline.py 依配音長度產生 timeline.json）
export const DEFAULT_TIMELINE = {
  shots: [
    { id: "open", start: 0, dur: 10 }, { id: "overview", start: 10, dur: 11 }, { id: "forces", start: 21, dur: 14 },
    { id: "barrier", start: 35, dur: 15 }, { id: "pct", start: 50, dur: 10 }, { id: "loop", start: 60, dur: 16 },
    { id: "distal", start: 76, dur: 17, adhDropAt: 13.5 }, { id: "summary", start: 93, dur: 13 },
  ],
  total: 106,
};
