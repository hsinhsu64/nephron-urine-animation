// 教學示意模型：腎絲球血流動力學＋尿液生成（不是實測值；設定與文獻對照見 DESIGN.md §8）
// 基準：Guyton P_GC 60、P_BS 18、π_GC 平均 32 → NFP 10、Kf 12.5 → GFR 125 mL/min；RPF 625、濾過分率 20%。

export const BASE = { Pa: 100, Pv: 20, Pbs: 18, piP: 28.44, Kf: 12.5, RPF: 625, plasmaNa: 0.14, glucose: 0.0055 };

// 情境：只寫和正常不同的地方（作者 2026-11-29 確認）
export const SCENARIOS = {
  normal: { name: "正常生理", rA: 1, rE: 1, adh: 0.5, aldo: 1,
    note: "GFR 125 mL/min、NFP 10 mmHg、尿量約 1.5 L/天。ADH 控制桿可模擬大量飲水（低 ADH）或脫水（高 ADH）。" },
  loop: { name: "Loop 利尿劑", rA: 1, rE: 1, adh: 0.5, aldo: 1, loop: 0.75,
    note: "抑制上行粗段 NKCC2：Na⁺ 大量排出（FENa 可達 20–25%），髓質梯度瓦解，尿液無法濃縮也無法稀釋，尿量增加（靜脈注射後的高峰效應）。" },
  acei: { name: "ACEI / ARB", rA: 1, rE: 0.85, adh: 0.5, aldo: 1,
    note: "阻斷 angiotensin II：出球小動脈擴張 → P_GC 下降 → GFR 初期下降（肌酸酐上升 < 30% 一般可接受），腎絲球內壓降低，有護腎效果。" },
  sglt2: { name: "SGLT2 抑制劑", rA: 1.06, rE: 1, adh: 0.55, aldo: 1, sglt2: 1,
    note: "阻斷近曲小管 SGLT2：尿糖約 50–60 g/天、滲透性利尿；更多 Na⁺ 到達緻密斑 → 管球回饋使入球小動脈收縮 → GFR 初期下降。ADH 代償使尿液 Osm 略升。" },
  nephrotic: { name: "腎病蛋白尿", rA: 1, rE: 1, adh: 0.5, aldo: 1, nephrotic: 1, piP: 20, Kf: 5.5,
    note: "屏障受損（基底膜負電荷流失、足突消失）：白蛋白漏出，尿蛋白 > 3.5 g/天。Kf 下降與血漿膠體滲透壓下降互相抵銷，GFR 不變或減少。" },
};

// p：{ rA, rE, adh, aldo, loop, sglt2, nephrotic, piP, Kf }（缺的用正常值）
export function compute(p = {}) {
  const rA = p.rA ?? 1, rE = p.rE ?? 1, adh = p.adh ?? 0.5, aldo = p.aldo ?? 1;
  const loop = p.loop ?? 0, sglt2 = p.sglt2 ?? 0, nephrotic = p.nephrotic ?? 0;
  const piP = p.piP ?? BASE.piP, Kf = p.Kf ?? BASE.Kf;
  // 血流動力學：入球／出球阻力分壓決定 P_GC；π_GC 隨濾過分率上升（取入口與出口平均）
  const Pgc = BASE.Pa - (BASE.Pa - BASE.Pv) * rA / (rA + rE);
  const RPF = BASE.RPF * 2 / (rA + rE);
  let gfr = 125, piMean = 32, nfp = 10;
  for (let i = 0; i < 80; i++) {
    const ff = Math.min(0.6, gfr / RPF);
    piMean = (piP + piP / (1 - ff)) / 2;
    nfp = Math.max(0, Pgc - BASE.Pbs - piMean);
    gfr = 0.5 * gfr + 0.5 * Kf * nfp;
  }
  // 腎小管：FENa、髓質梯度、尿液 Osm 與尿量（溶質排出量 ÷ 尿液 Osm）
  const FENa = 0.01 + (1 - aldo) * 0.02 + 0.19 * loop + 0.005 * sglt2;
  const maxOsm = 1200 - 1000 * loop;           // Loop 利尿劑：髓質梯度瓦解（阻斷 75% 時約 450）
  const uMax = 1200 - 1000 * loop, uMin = 50 + 300 * loop;
  const uOsm = uMin + (uMax - uMin) * adh;
  const glucoseOut = 0.35 * sglt2 * gfr * BASE.glucose;          // mmol/min（濾出的約 35%）
  const osmOut = 2 * FENa * gfr * BASE.plasmaNa + 0.30 * gfr / 125 + glucoseOut; // mOsm/min
  const V = 1000 * osmOut / uOsm;                                 // mL/min
  return {
    Pgc, RPF, gfr, nfp, piMean, ff: gfr / RPF, FENa, uOsm, V, Lday: V * 1.44,
    UGE: glucoseOut * 180 * 1.44,                                 // g/天
    maxOsm, waterUrine: Math.min(0.2, V / gfr), loop, sglt2, nephrotic, adh, aldo,
  };
}
