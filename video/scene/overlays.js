// 疊在 3D 畫面上的文字：標籤（跟著 3D 錨點走）、數字卡、字幕。
// 和場景一樣是「時間 → 畫面」的純函式：update(t, p) 只依 t 決定每個元素的位置與透明度，任意跳轉都正確。
// 出現時間用「第幾句旁白（s）＋句內比例（p）」寫，由 timeline.json 換成段內秒數，畫面跟著旁白走。

// kind: label（指向錨點）｜card（固定位置大字）｜tick（滲透壓刻度）
// pos（card）：畫面比例 [x, y]；dx/dy（label）：文字相對錨點的位移（em）
export const OVERLAYS = {
  open: [
    { kind: "label", anchor: "kidney", text: "腎臟剖面（示意）", at: [0, 0.0], until: [0, 0.35], dx: 4, dy: -6 },
    { num: true, kind: "card", text: "每天濾出 180 L", pos: [0.74, 0.3], size: 2.6, at: [0, 0.05] },
    { num: true, kind: "card", text: "排出尿液 約 1.5 L", pos: [0.74, 0.42], size: 2.6, at: [0, 0.55] },
    { num: true, kind: "card", text: "99% 被收回", pos: [0.74, 0.56], size: 3.2, accent: true, at: [0, 0.82] },
  ],
  overview: [
    { kind: "label", anchor: "afferent", text: "入球小動脈", at: [0, 0.05], dx: -7, dy: -2 },
    { kind: "label", anchor: "glomerulus", text: "腎絲球", at: [0, 0.35], dx: -7, dy: 1.5 },
    { kind: "label", anchor: "bowman", text: "鮑氏囊", at: [0, 0.7], dx: -7, dy: 2 },
    { kind: "label", anchor: "pct", text: "近曲小管", at: [1, 0.05], dx: -8, dy: 0 },
    { kind: "label", anchor: "dtl", text: "亨利氏環", at: [1, 0.3], dx: -8, dy: 0 },
    { kind: "label", anchor: "dct", text: "遠曲小管", at: [1, 0.55], dx: 2, dy: -3.5 },
    { kind: "label", anchor: "cd", text: "集尿管", at: [1, 0.8], dx: 3, dy: 0 },
    { kind: "band", text: "皮質", y: 3.2, at: [0, 0.0] },
    { kind: "band", text: "髓質", y: -2.0, at: [0, 0.0] },
  ],
  forces: [
    { kind: "label", anchor: "afferent", text: "入球小動脈", at: [0, 0.0], dx: -2, dy: 2.5 },
    { kind: "label", anchor: "efferent", text: "出球小動脈", at: [0, 0.0], dx: 1, dy: 2.5 },
    { num: true, kind: "card", text: "P<sub>GC</sub>  60", pos: [0.8, 0.26], size: 2.2, align: "right", at: [0, 0.2] },
    { num: true, kind: "card", text: "− P<sub>BS</sub>  18", pos: [0.8, 0.36], size: 2.2, align: "right", at: [0, 0.4] },
    { num: true, kind: "card", text: "− π<sub>GC</sub>  32", pos: [0.8, 0.46], size: 2.2, align: "right", at: [0, 0.56] },
    { num: true, kind: "card", text: "淨過濾壓 ≈ 10 mmHg", pos: [0.8, 0.58], size: 2.4, align: "right", accent: true, at: [0, 0.68] },
    { num: true, kind: "card", text: "濾過分率 ≈ 20%（約 1/5 血漿）", pos: [0.8, 0.68], size: 1.5, align: "right", at: [0, 0.8] },
    { num: true, kind: "note", text: "Guyton & Hall 常用值（mmHg）", pos: [0.8, 0.18], at: [0, 0.2] },
  ],
  barrier: [
    // Blender 片段：blabel 的位置取自 barrier_anchors.json（每格螢幕座標）
    { kind: "card", text: "腎絲球濾過屏障（示意）", pos: [0.5, 0.1], size: 1.9, at: [0, 0.0], until: [1, 0.0] },
    { kind: "blabel", anchor: "lumen", text: "微血管腔（血液）", at: [1, 0.0], until: [1, 0.85], dx: -9, dy: 1.5 },
    { kind: "blabel", anchor: "bowman", text: "鮑氏囊腔", at: [1, 0.0], until: [2, 0.0], dx: 1.5, dy: 1.5 },
    { kind: "blabel", anchor: "fen", text: "有窗孔的內皮　窗孔 60–100 nm", at: [1, 0.1], dx: -13, dy: -5 },
    { kind: "blabel", anchor: "gbm", text: "基底膜（帶負電）", at: [1, 0.38], dx: 9, dy: -3.6 },
    { kind: "blabel", anchor: "slit", text: "足細胞裂孔隔膜　約 40 nm", at: [1, 0.66], dx: -6, dy: 6 },
    { num: true, kind: "card", text: "大小 ＋ 電荷 選擇", pos: [0.5, 0.1], size: 2.0, accent: true, at: [1, 0.9] },
    { num: true, kind: "card", text: "✕ 紅血球　✕ 白蛋白", pos: [0.27, 0.78], size: 1.7, at: [2, 0.05] },
    { num: true, kind: "card", text: "✓ 水　✓ Na<sup>+</sup>　✓ 葡萄糖", pos: [0.73, 0.78], size: 1.7, at: [2, 0.55] },
  ],
  pct: [
    { num: true, kind: "label", anchor: "pct", text: "Na<sup>+</sup>、水　回收約 65%（等張）", at: [0, 0.35], dx: 1.5, dy: -5 },
    { kind: "label", anchor: "capillary", text: "管周微血管", at: [0, 0.15], dx: -9, dy: -2 },
    { num: true, kind: "card", text: "濾液 300 mOsm/kg", pos: [0.8, 0.8], size: 1.8, align: "right", at: [0, 0.75] },
    { num: true, kind: "label", anchor: "pctEarly", text: "SGLT2 ≈ 90%（S1–S2）", at: [1, 0.35], dx: 3, dy: -4.5 },
    { num: true, kind: "label", anchor: "pctLate", text: "SGLT1（S3）收回其餘", at: [1, 0.55], dx: 1.5, dy: 3.5 },
    { num: true, kind: "card", text: "葡萄糖 → 幾乎 0", pos: [0.8, 0.18], size: 2.2, align: "right", accent: true, at: [1, 0.6] },
  ],
  loop: [
    { kind: "label", anchor: "dtl", text: "下行細段：只透水", at: [0, 0.1], dx: -11, dy: -2 },
    { num: true, kind: "label", anchor: "tip", text: "濾液 ≈ 1200", at: [0, 0.6], dx: -9, dy: 1.5, accent: true },
    { kind: "label", anchor: "tal", text: "上行粗段：不透水", at: [1, 0.05], dx: 2.5, dy: -1.5 },
    { num: true, kind: "label", anchor: "tal", text: "NKCC2 送出 Na<sup>+</sup>（約 25%）", at: [1, 0.4], dx: 2.5, dy: 1.8 },
    { num: true, kind: "label", anchor: "maculaDensa", text: "濾液 ≈ 100", at: [1, 0.62], dx: 2.5, dy: -1.5, accent: true },
    { num: true, kind: "tick", y: 0.0, text: "300", at: [1, 0.8] },
    { num: true, kind: "tick", y: -1.667, text: "600", at: [1, 0.83] },
    { num: true, kind: "tick", y: -3.333, text: "900", at: [1, 0.86] },
    { num: true, kind: "tick", y: -5.0, text: "1200 mOsm/kg 髓質間質", at: [1, 0.89] },
  ],
  distal: [
    { num: true, kind: "label", anchor: "dct", text: "NCC：Na<sup>+</sup> 約 5%", at: [0, 0.3], dx: 2, dy: -3.5 },
    { kind: "label", anchor: "cdTop", text: "醛固酮 → ENaC：Na<sup>+</sup> 回收 ↑", at: [1, 0.08], dx: 2, dy: -1 },
    { kind: "label", anchor: "cdDeep", text: "ADH → AQP2：水回收", at: [1, 0.3], dx: -14, dy: -1 },
    { kind: "urine", pos: [0.8, 0.8], at: [1, 0.45] },
  ],
  summary: [
    { kind: "label", anchor: "pctLate", text: "分泌：有機酸、藥物", at: [0, 0.15], dx: -12, dy: 2 },
    { num: true, kind: "label", anchor: "cdDeep", text: "分泌：K<sup>+</sup>、H<sup>+</sup>", at: [0, 0.6], dx: -11, dy: 0 },
    { kind: "ledger", pos: [0.74, 0.53], at: [1, 0.0], rows: [
      { name: "近曲小管", na: 65, water: 65, sec: "有機酸、藥物", at: [1, 0.3], secAt: [1, 0.3] },
      { name: "亨利氏環", na: 25, water: 15, at: [1, 0.38] },
      { name: "遠曲小管", na: 5, water: 0, at: [1, 0.46] },
      { name: "集尿管", na: 4, water: null, waterText: "依 ADH", sec: "K<sup>+</sup>、H<sup>+</sup>", at: [1, 0.58], secAt: [1, 0.58] },
      { name: "尿液", na: 1, water: 1, naText: "< 1%", waterText: "約 1%", urine: true, at: [1, 0.74] },
    ] },
    { kind: "card", text: "血液 → 濾液 → 尿液", pos: [0.74, 0.14], size: 2.2, at: [1, 0.05], until: [1, 0.72] },
    { num: true, kind: "card", text: "180 L → 1.5 L", pos: [0.74, 0.84], size: 2.8, accent: true, at: [1, 0.8] },
  ],
};

const FADE = 0.35;
// 字幕：旁白稿的國字數字（給 TTS 念）換回阿拉伯數字；長的先換
const CAPTION_NUM = [
  ["一百八十", "180"], ["一點五", "1.5"], ["百分之九十九", "99%"], ["百分之五", "5%"], ["六十", "60"], ["十八", "18"],
  ["三十二", "32"], ["五分之一", "1/5"], ["三分之二", "2/3"], ["四分之一", "1/4"], ["一千兩百", "1200"], ["一百", "100"],
  ["五十", "50"], ["只有十", "只有 10"],
];
const toCaption = (s) => {
  for (const [a, b] of CAPTION_NUM) s = s.replaceAll(a, b);
  return s.replace(/([0-9%])([一-鿿])/g, "$1 $2").replace(/([一-鿿])([0-9])/g, "$1 $2").replace(/ (%)/g, "$1");
};
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };

// 句子 s、句內比例 p → 段內秒數
function resolveAt(shot, at) {
  const sents = shot.sentences || [];
  if (!sents.length) return at[1] * shot.dur;
  const s = sents[Math.min(at[0], sents.length - 1)];
  return s.start + at[1] * (s.end - s.start);
}

// 互動網頁的情境標註：選了情境就一直顯示在作用位置（錨點在畫面內才出現）
export const SCEN_LABELS = {
  loop: [{ anchor: "tal", text: "✕ NKCC2 被阻斷：Na<sup>+</sup> 留在管腔", dx: 2.5, dy: 3.5 }, { anchor: "tip", text: "髓質梯度瓦解", dx: -9, dy: 2 }],
  acei: [{ anchor: "efferent", text: "出球小動脈擴張 → P<sub>GC</sub> ↓", dx: 1.5, dy: 2.5 }],
  sglt2: [{ anchor: "pctEarly", text: "✕ SGLT2 被阻斷：葡萄糖排出", dx: -6, dy: 7 }, { anchor: "afferent", text: "管球回饋 → 入球小動脈收縮", dx: -4, dy: 2.8 }],
  nephrotic: [{ anchor: "glomerulus", text: "屏障受損：白蛋白漏出", dx: -12, dy: -2.5 }, { anchor: "pctLate", text: "濾液含白蛋白 → 尿蛋白", dx: 2, dy: 4 }],
};

// 粒子圖例（顏色與形狀和 scene/nephron-scene.js 的 PAL、Blender 材質一致）
const LEGEND = [
  ["nf-ic-water", "水"], ["nf-ic-na", "Na<sup>+</sup>"], ["nf-ic-glu", "葡萄糖"],
  ["nf-ic-sec", "分泌物"], ["nf-ic-rbc", "紅血球"], ["nf-ic-alb", "白蛋白"],
];

export function createOverlay(root, scene, timeline, { captions = false, footnote = true, barrierAnchors = null, barrierRect = null, legend = false } = {}) {
  root.classList.add("nf-overlay");
  const items = [];
  for (const sh of timeline.shots) {
    for (const def of OVERLAYS[sh.id] || []) {
      const el = document.createElement("div");
      el.className = `nf-${def.kind}${def.accent ? " nf-accent" : ""}`;
      if (def.kind === "label" || def.kind === "blabel") el.innerHTML = `<span class="nf-dot"></span><span class="nf-line"></span><span class="nf-text">${def.text}</span>`;
      else if (def.kind === "ledger") {
        el.innerHTML = `<div class="nf-lg-head"><span></span><span>Na<sup>+</sup> 回收</span><span>水 回收</span><span>分泌</span></div>` +
          def.rows.map((r) => `<div class="nf-lg-row${r.urine ? " nf-lg-urine" : ""}"><span class="nf-lg-name">${r.name}</span>` +
            `<span class="nf-lg-cell"><i class="nf-bar nf-bar-na"></i><b>${r.naText ?? r.na + "%"}</b></span>` +
            `<span class="nf-lg-cell"><i class="nf-bar nf-bar-w"></i><b>${r.waterText ?? (r.water ? r.water + "%" : "—")}</b></span>` +
            `<span class="nf-lg-sec">${r.sec ?? ""}</span></div>`).join("");
      }
      else if (def.kind === "urine") el.innerHTML = `<div class="nf-urine-k">尿液滲透壓</div><div class="nf-urine-v"></div>`;
      else el.innerHTML = def.text;
      if (def.size) el.style.fontSize = def.size + "em";
      if (def.align) el.style.textAlign = def.align;
      el.style.opacity = 0;
      root.appendChild(el);
      const t0 = resolveAt(sh, def.at);
      const t1 = def.until ? resolveAt(sh, def.until) : sh.dur - 0.15;
      const rows = def.rows ? def.rows.map((r) => ({ r, t0: resolveAt(sh, r.at), ts: r.secAt ? resolveAt(sh, r.secAt) : null })) : null;
      items.push({ def, el, shot: sh, t0, t1, rows });
    }
  }
  let foot = null;
  if (footnote) {
    foot = document.createElement("div");
    foot.className = "nf-foot";
    foot.setAttribute("data-layout-ignore", "");
    foot.textContent = "示意圖，未依比例｜1 顆粒子 ≠ 1 分子，只表示比例";
    root.appendChild(foot);
  }
  const scenItems = [];
  for (const [key, defs] of Object.entries(SCEN_LABELS))
    for (const def of defs) {
      const el = document.createElement("div");
      el.className = "nf-label nf-scen";
      el.innerHTML = `<span class="nf-dot"></span><span class="nf-line"></span><span class="nf-text">${def.text}</span>`;
      el.style.opacity = 0;
      root.appendChild(el);
      scenItems.push({ key, def, el });
    }
  let leg = null;
  if (legend) {
    leg = document.createElement("div");
    leg.className = "nf-legend";
    leg.innerHTML = `<div class="nf-lg-title">粒子圖例</div>` + LEGEND.map(([c, n]) => `<div class="nf-lg-item"><i class="${c}"></i><span>${n}</span></div>`).join("");
    root.appendChild(leg);
  }
  const legendFrom = timeline.shots[1]?.start ?? 0;
  // 字幕：每句在逗號處再切，句內依字數比例分配時間
  const caps = [];
  if (captions) {
    const box = document.createElement("div");
    box.className = "nf-caption";
    root.appendChild(box);
    for (const sh of timeline.shots)
      for (const s of sh.sentences || []) {
        const parts = s.text.split(/(?<=[，、：；])/).map((x) => x.trim()).filter(Boolean);
        const merged = []; // 太短的片段併到下一段
        for (const part of parts) {
          if (merged.length && merged[merged.length - 1].replace(/[，、：；。]/g, "").length < 6) merged[merged.length - 1] += part;
          else merged.push(part);
        }
        const n = merged.reduce((a, x) => a + x.length, 0);
        let acc = 0;
        for (const part of merged) {
          const a = s.start + ((s.end - s.start) * acc) / n;
          acc += part.length;
          const b = s.start + ((s.end - s.start) * acc) / n;
          caps.push({ abs0: sh.start + a, abs1: sh.start + b, text: toCaption(part.replace(/[，、：；。]$/, "").replace(/[，：；]/g, " ")) });
        }
      }
    caps.box = box;
  }

  function update(t, p, w, h) {
    root.style.fontSize = (w / 1920) * 22 + "px";
    for (const it of items) {
      const { def, el, shot } = it;
      const local = t - shot.start;
      const inShot = local >= 0 && local < shot.dur;
      let op = inShot ? smooth((local - it.t0) / FADE) * (1 - smooth((local - it.t1) / FADE)) : 0;
      if (def.num && p.scen) op = 0; // 互動網頁選了非正常情境：旁白的正常值標籤先隱藏，數字看右側指標
      if (def.kind === "label") {
        const pr = scene.project(scene.anchors[def.anchor], w, h);
        if (!pr.visible) op = 0;
        const em = (w / 1920) * 22;
        el.style.transform = `translate(${pr.x}px, ${pr.y}px)`;
        const tx = el.querySelector(".nf-text"), ln = el.querySelector(".nf-line");
        const dx = def.dx * em, dy = def.dy * em;
        tx.style.transform = `translate(${dx}px, ${dy}px) translate(${dx < 0 ? "-100%" : "0"}, -50%)`;
        const len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
        ln.style.width = Math.max(0, len - 0.4 * em) + "px";
        ln.style.transform = `rotate(${ang}rad)`;
      } else if (def.kind === "blabel") {
        const em = (w / 1920) * 22;
        const fa = barrierAnchors?.frames;
        if (!fa || p.clip === false) { op = 0; } else {
          const k = Math.max(0, Math.min(fa.length - 1, Math.round(local * (barrierAnchors.fps || 30))));
          const [ax, ay] = fa[k][def.anchor];
          const R = barrierRect ? barrierRect(w, h) : { x: 0, y: 0, w, h };
          el.style.transform = `translate(${R.x + ax * R.w}px, ${R.y + ay * R.h}px)`;
        }
        const tx = el.querySelector(".nf-text"), ln = el.querySelector(".nf-line");
        const dx = def.dx * em, dy = def.dy * em;
        tx.style.transform = `translate(${dx}px, ${dy}px) translate(${dx < 0 ? "-100%" : "0"}, -50%)`;
        ln.style.width = Math.max(0, Math.hypot(dx, dy) - 0.4 * em) + "px";
        ln.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
      } else if (def.kind === "ledger") {
        el.style.left = def.pos[0] * 100 + "%";
        el.style.top = def.pos[1] * 100 + "%";
        const rowsEl = el.querySelectorAll(".nf-lg-row");
        it.rows.forEach(({ r, t0, ts }, i) => {
          const g = smooth((local - t0) / 0.7);
          const re = rowsEl[i];
          re.style.opacity = (0.15 + 0.85 * smooth((local - t0) / FADE)).toFixed(3);
          re.querySelector(".nf-bar-na").style.width = (g * Math.max(2, r.na)) * 0.9 + "%";
          re.querySelector(".nf-bar-w").style.width = (g * Math.max(r.water == null ? 30 : 2, r.water ?? 30)) * 0.9 + "%";
          re.querySelector(".nf-bar-w").classList.toggle("nf-bar-var", r.water == null);
          re.querySelector(".nf-lg-sec").style.opacity = ts == null ? 0 : smooth((local - ts) / FADE).toFixed(3);
        });
      } else if (def.kind === "band" || def.kind === "tick") {
        const ref = def.kind === "band" ? 5.6 : 2.6;
        const pr = scene.project(new scene.THREE.Vector3(ref, def.y, 0), w, h);
        el.style.transform = `translate(${pr.x}px, ${pr.y}px) translate(0, -50%)`;
      } else {
        el.style.left = def.pos[0] * 100 + "%";
        el.style.top = def.pos[1] * 100 + "%";
        if (def.kind === "urine") {
          const v = Math.round((p.phys ? p.phys.uOsm : scene.osmAt("cd", 1, p.adh ?? 1)) / 10) * 10;
          el.querySelector(".nf-urine-v").textContent = `${v} mOsm/kg`;
          el.classList.toggle("nf-accent", v >= 600);
        }
      }
      el.style.opacity = op.toFixed(3);
      el.style.visibility = op > 0.001 ? "visible" : "hidden";
    }
    if (caps.box) {
      let c = null;
      for (const x of caps) if (t >= x.abs0) c = x; else break;
      if (c && t > c.abs1 + 0.25) c = null;
      caps.box.textContent = c ? c.text : "";
      caps.box.style.visibility = c ? "visible" : "hidden";
    }
    for (const { key, def, el } of scenItems) {
      const on = p.scenKey === key && p.shot !== "barrier" || (p.scenKey === key && p.clip === false && def.anchor === "glomerulus");
      const pr = scene.project(scene.anchors[def.anchor], w, h);
      const em = (w / 1920) * 22;
      const vis = on && pr.visible && pr.x > 0 && pr.x < w && pr.y > 0 && pr.y < h;
      el.style.opacity = vis ? 1 : 0;
      el.style.visibility = vis ? "visible" : "hidden";
      if (!vis) continue;
      el.style.transform = `translate(${pr.x}px, ${pr.y}px)`;
      const tx = el.querySelector(".nf-text"), ln = el.querySelector(".nf-line");
      const dx = def.dx * em, dy = def.dy * em;
      tx.style.transform = `translate(${dx}px, ${dy}px) translate(${dx < 0 ? "-100%" : "0"}, -50%)`;
      ln.style.width = Math.max(0, Math.hypot(dx, dy) - 0.4 * em) + "px";
      ln.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
    }
    if (leg) leg.style.opacity = smooth((t - legendFrom - 0.3) / 0.6).toFixed(3);
    if (foot) foot.style.opacity = p.shot === "barrier" ? 0.85 : 0.7;
  }
  return { update };
}

export const OVERLAY_CSS = `
.nf-overlay { position:absolute; inset:0; pointer-events:none; overflow:hidden;
  font-family:"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif; font-weight:700; color:#F2F0EA; }
.nf-overlay sub, .nf-overlay sup { font-size:0.6em; line-height:0; }
.nf-label { position:absolute; left:0; top:0; will-change:transform; }
.nf-dot { position:absolute; width:0.5em; height:0.5em; margin:-0.25em 0 0 -0.25em; border-radius:50%; background:#F2F0EA; box-shadow:0 0 0.4em rgba(0,0,0,.8); }
.nf-line { position:absolute; height:2px; background:rgba(242,240,234,.75); transform-origin:0 50%; top:-1px; }
.nf-text { position:absolute; white-space:nowrap; font-size:1.25em; padding:0.15em 0.5em; border-radius:0.35em;
  background:rgba(20,12,12,.72); border:1px solid rgba(242,240,234,.25); }
.nf-accent .nf-text, .nf-card.nf-accent, .nf-urine.nf-accent .nf-urine-v { color:#FF9F1C; }
.nf-card { position:absolute; transform:translate(-50%,-50%); white-space:nowrap; text-shadow:0 0.08em 0.4em rgba(0,0,0,.9);
  padding:0.08em 0.45em; border-radius:0.25em; background:rgba(20,12,12,.55); }
.nf-card[style*="right"] { transform:translate(-100%,-50%); }
.nf-note { position:absolute; transform:translate(-100%,-50%); font-size:0.9em; opacity:.75; font-weight:400; }
.nf-band { position:absolute; left:0; top:0; font-size:1.3em; letter-spacing:0.3em; opacity:.6; }
.nf-tick { position:absolute; left:0; top:0; font-size:1.0em; padding-left:0.6em; border-left:3px solid #d9861a; }
.nf-urine { position:absolute; transform:translate(-100%,-50%); text-align:right; }
.nf-urine-k { font-size:1.2em; opacity:.85; }
.nf-urine-v { font-size:2.6em; }
.nf-ledger { position:absolute; transform:translate(-50%,-50%); width:31em; font-size:1.3em; padding:0.8em 1em 0.6em; border-radius:0.5em;
  background:rgba(20,12,12,.78); border:1px solid rgba(242,240,234,.2); }
.nf-lg-head, .nf-lg-row { display:grid; grid-template-columns:5.2em 1fr 1fr 6.5em; gap:0.6em; align-items:center; }
.nf-lg-head { font-size:0.85em; opacity:.7; font-weight:400; margin-bottom:0.3em; }
.nf-lg-row { font-size:1.15em; padding:0.28em 0; border-top:1px solid rgba(242,240,234,.12); }
.nf-lg-urine { color:#FF9F1C; }
.nf-lg-cell { position:relative; height:1.3em; display:flex; align-items:center; }
.nf-lg-cell b { position:relative; font-size:0.9em; padding-left:0.3em; white-space:nowrap; text-shadow:0 0 0.3em #000; }
.nf-bar { position:absolute; left:0; top:0.2em; bottom:0.2em; border-radius:0.2em; width:0; }
.nf-bar-na { background:rgba(245,245,245,.28); }
.nf-bar-w { background:rgba(143,211,244,.32); }
.nf-bar-var { background:repeating-linear-gradient(90deg, rgba(143,211,244,.6) 0 0.4em, transparent 0.4em 0.7em); }
.nf-lg-sec { font-size:0.8em; color:#cfa8ff; white-space:nowrap; }
.nf-scen .nf-text { color:#1a0f0f; background:#FF9F1C; border-color:#FF9F1C; }
.nf-scen .nf-dot { background:#FF9F1C; }
.nf-scen .nf-line { background:#FF9F1C; }
.nf-legend { position:absolute; right:1.4%; top:2.4%; padding:0.5em 0.8em 0.4em; border-radius:0.45em;
  background:rgba(20,12,12,.72); border:1px solid rgba(242,240,234,.2); font-size:1.3em; }
.nf-lg-title { font-size:0.8em; opacity:.7; font-weight:400; margin-bottom:0.2em; }
.nf-lg-item { display:flex; align-items:center; gap:0.55em; line-height:1.4; white-space:nowrap; }
.nf-lg-item i { display:inline-block; width:0.9em; height:0.9em; flex:none; }
.nf-ic-water { border-radius:50%; background:#8FD3F4; width:0.65em !important; height:0.65em !important; margin:0 0.125em; }
.nf-ic-na { background:#F5F5F5; clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%); }
.nf-ic-glu { background:#5BC27A; clip-path:polygon(25% 5%,75% 5%,100% 50%,75% 95%,25% 95%,0 50%); }
.nf-ic-sec { background:#B48CE0; clip-path:polygon(50% 5%,100% 95%,0 95%); }
.nf-ic-rbc { border-radius:50%; background:radial-gradient(circle,#7a0c20 0 28%,#B3122E 32%); height:0.75em !important; }
.nf-ic-alb { border-radius:50%; background:#F1E3A0; }
.nf-foot { position:absolute; left:2.2%; bottom:2.6%; font-size:0.8em; font-weight:400; color:#F2F0EA; }
.nf-caption { position:absolute; left:50%; bottom:6.5%; transform:translateX(-50%); font-size:2.1em; white-space:nowrap;
  padding:0.18em 0.7em; border-radius:0.3em; background:rgba(10,6,6,.62); }
`;
