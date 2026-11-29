# 腎元：從血液到尿液

給住院醫師的腎臟生理教學動畫（正常生理）。同一套 3D 場景做出兩樣東西：

- **互動網頁**：<https://hsinhsu64.github.io/nephron-urine-animation/>：8 個章節、可拖時間軸、自由旋轉；右側「臨床生理與情境模擬」（正常生理、Loop 利尿劑、ACEI/ARB、SGLT2 抑制劑、腎病蛋白尿），控制桿（入球／出球小動脈、ADH、醛固酮）即時改變 GFR、NFP、尿量、尿液 Osm 與 3D 粒子（教學示意模型，見 DESIGN.md §8）。
- **影片**：[`nephron-urine.mp4`](nephron-urine.mp4)（1920×1080，1 分 59.7 秒，繁中旁白＋字幕，響度 −14 LUFS）。

示意圖，未依比例；1 顆粒子 ≠ 1 分子，只表示比例。數字是教科書常用值，查核表與來源見 [DESIGN.md](DESIGN.md)。

## 內容

| # | 段落 | 重點 |
|---|---|---|
| 1 | 開場 | 180 L/天濾出 → 1.5 L 尿，約 99% 被回收 |
| 2 | 全景 | 入球小動脈 → 腎絲球 → 鮑氏囊 → 近曲小管 → 亨利氏環 → 遠曲小管 → 集尿管 |
| 3 | 驅動力 | Starling 力（Guyton）：60 − 18 − 32 = 10 mmHg；濾過分率約 20% |
| 4 | 濾過屏障 | 窗孔內皮、帶負電基底膜、足細胞裂孔隔膜（Blender 算圖） |
| 5 | 近曲小管 | 等張回收約 65% Na⁺ 與水；SGLT2／SGLT1 回收葡萄糖 |
| 6 | 亨利氏環 | 下行支透水、上行粗段 NKCC2；300 → 1200 → 100 mOsm/kg |
| 7 | 遠曲・集尿管 | NCC；醛固酮 → ENaC；ADH → AQP2；尿液 50–1200 mOsm/kg |
| 8 | 分泌・總結 | 分泌（藥物；K⁺、H⁺）與各段回收帳本 |

## 檔案

| 路徑 | 內容 |
|---|---|
| `index.html` | 互動網頁（GitHub Pages 入口） |
| `scene/nephron-scene.js` | 3D 場景核心：`renderAt(t, params)` 是純函式，網頁與影片共用 |
| `scene/physiology.js` | 互動網頁的生理模型與情境設定 |
| `scene/overlays.js` | 標籤、數字卡、回收帳本、字幕（同樣只依時間決定畫面） |
| `timeline.json` | 每段起訖與每句旁白時間（由配音長度產生） |
| `video/` | HyperFrames 影片專案（旁白、Blender 片段、組好的 `index.html`） |
| `tools/` | 可重跑的製作腳本（見下） |

## 重做流程

```powershell
python tools/narrate.py          # SCRIPT.md → BreezyVoice 旁白（WSL；只重錄有改的段）
python tools/build_timeline.py   # 配音長度 → timeline.json
& "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe" -b --factory-startup --python tools/blender_barrier.py
python tools/render_barrier.py   # 算 Blender 片段 → video/assets/barrier.mp4、barrier_720.mp4
python tools/build_video.py      # → video/index.html
cd video; npx -y hyperframes@0.9.106 render --quality high --output ../review/final_raw.mp4; cd ..
ffmpeg -i review/final_raw.mp4 -c:v libx264 -preset slow -crf 21 -c:a copy -movflags +faststart nephron-urine.mp4
```

旁白為作者本人的聲音（BreezyVoice 聲音複製）。
