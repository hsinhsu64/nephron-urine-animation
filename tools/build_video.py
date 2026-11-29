"""timeline.json ＋ scene/*.js → HyperFrames 專案 video/（index.html、scene 副本、timeline.js）。

    python tools/build_video.py
    cd video && npx -y hyperframes@0.9.18 check && npx -y hyperframes@0.9.18 render --quality draft --output renders/draft.mp4

影片與網頁共用同一支 scene/nephron-scene.js 與 scene/overlays.js（這裡複製一份進 video/，HyperFrames 只看得到專案資料夾）。
第 4 段（濾過屏障）播 Blender 算好的 assets/barrier.mp4；旁白每段一個 <audio>。
"""
import json
import shutil
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VIDEO = ROOT / "video"
TL = json.loads((ROOT / "timeline.json").read_text(encoding="utf-8"))


def main():
    (VIDEO / "scene").mkdir(parents=True, exist_ok=True)
    for f in ("nephron-scene.js", "overlays.js"):
        shutil.copy2(ROOT / "scene" / f, VIDEO / "scene" / f)
    (VIDEO / "timeline.js").write_text("export default " + json.dumps(TL, ensure_ascii=False) + ";\n", encoding="utf-8")
    anchors = VIDEO / "assets" / "barrier_anchors.json"
    (VIDEO / "barrier_anchors.js").write_text(
        "export default " + (anchors.read_text(encoding="utf-8") if anchors.exists() else "null") + ";\n", encoding="utf-8")
    total = TL["total"]
    media = []
    for i, sh in enumerate(TL["shots"]):
        if sh.get("voice"):
            vo = VIDEO / "assets" / "voice" / sh["voice"]
            with wave.open(str(vo)) as w:
                vdur = w.getnframes() / w.getframerate()
            media.append(f'      <audio id="vo{i + 1}" src="assets/voice/{sh["voice"]}" data-start="{sh["start"] + sh["voiceAt"]:.3f}" '
                         f'data-duration="{vdur:.3f}" data-track-index="{10 + i}" data-volume="1"></audio>')
        if sh["id"] == "barrier" and (VIDEO / "assets" / "barrier.mp4").exists():
            media.append(f'      <video id="barrier-clip" class="clip" src="assets/barrier.mp4" muted playsinline '
                         f'data-start="{sh["start"]:.3f}" data-duration="{sh["dur"]:.3f}" data-track-index="2"></video>')
    html = TEMPLATE.replace("__TOTAL__", f"{total:.3f}").replace("__MEDIA__", "\n".join(media))
    (VIDEO / "index.html").write_text(html, encoding="utf-8")
    print(f"video/index.html：{total:.1f} 秒，{len(media)} 個媒體元素")


TEMPLATE = """<!doctype html>
<html lang="zh-Hant-TW">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <title>腎元：從血液到尿液</title>
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
    <script type="importmap">
      { "imports": { "three": "https://cdn.jsdelivr.net/npm/three@0.181.2/build/three.module.js" } }
    </script>
    <style>
      @font-face { font-family: "NephronTC"; font-weight: 700; src: local("Microsoft JhengHei Bold"), local("MicrosoftJhengHeiBold"), local("Microsoft JhengHei"); }
      @font-face { font-family: "NephronTC"; font-weight: 400; src: local("Microsoft JhengHei"), local("MicrosoftJhengHeiRegular"); }
      body { margin: 0; background: #140c0c; }
      #root { position: relative; width: 100%; height: 100%; overflow: hidden; background: #140c0c; }
      #three-layer { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
      #barrier-clip { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      #ov { position: absolute; inset: 0; z-index: 5; }
    </style>
    <script>
      window.__hf = window.__hf || {};
      window.__hf.buildReady = window.__hf.buildReady || {};
      window.__hf.buildReady["nephron"] = new Promise((r) => { window.__nephronReady = r; });
    </script>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-width="1920" data-height="1080" data-duration="__TOTAL__">
      <canvas id="three-layer" width="1920" height="1080"></canvas>
__MEDIA__
      <div id="ov"></div>
    </div>
    <script>
      const tl = gsap.timeline({ paused: true });
      tl.to({}, { duration: __TOTAL__ });
      window.__timelines["main"] = tl;
    </script>
    <script type="module">
      import { createNephronScene } from "./scene/nephron-scene.js";
      import { createOverlay, OVERLAY_CSS } from "./scene/overlays.js";
      import timeline from "./timeline.js";
      import barrierAnchors from "./barrier_anchors.js";
      const css = document.createElement("style");
      document.head.appendChild(css);
      css.textContent =
        OVERLAY_CSS.replaceAll('"Microsoft JhengHei","PingFang TC","Noto Sans TC",sans-serif', '"NephronTC",sans-serif');
      const ns = createNephronScene(document.getElementById("three-layer"), { width: 1920, height: 1080, pixelRatio: 1 });
      const hasClip = !!document.getElementById("barrier-clip");
      const overlay = createOverlay(document.getElementById("ov"), ns, timeline, { captions: true, legend: true, barrierAnchors: hasClip ? barrierAnchors : null });
      function renderAt(t) {
        const cam = ns.cameraAt(t, timeline);
        const p = { ...ns.paramsAt(t, timeline), cam, clip: hasClip };
        p.showBarrier = !hasClip && cam.shot === "barrier";
        ns.renderAt(t, p);
        overlay.update(t, p, 1920, 1080);
      }
      window.addEventListener("hf-seek", (e) => renderAt(e.detail.time));
      renderAt(window.__hfThreeTime || 0);
      window.__nephronReady(true);
    </script>
  </body>
</html>
"""

if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
