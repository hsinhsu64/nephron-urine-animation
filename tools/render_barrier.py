"""算 Blender 濾過屏障片段（背景模式）→ PNG 序列 → video/assets/barrier.mp4（1080p，影片用）＋ barrier_720.mp4（網頁用）。

    python tools/render_barrier.py            # 先跑 blender_barrier.py 建好 barrier.blend
    python tools/render_barrier.py --encode   # 只重新編碼已算好的畫格
"""
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WORK = Path.home() / "nephron-work" / "barrier"
BLENDER = r"C:\Program Files\Blender Foundation\Blender 4.5\blender.exe"
OUT = ROOT / "video" / "assets"


def main():
    if "--encode" not in sys.argv:
        for f in (WORK / "frames").glob("f_*.png"):
            f.unlink()
        t0 = time.time()
        subprocess.run([BLENDER, "-b", str(WORK / "barrier.blend"), "-a"], check=True)
        print(f"算圖 {time.time() - t0:.0f} 秒")
    frames = sorted((WORK / "frames").glob("f_*.png"))
    if not frames:
        sys.exit("沒有畫格")
    pat = str(WORK / "frames" / "f_%04d.png")
    OUT.mkdir(parents=True, exist_ok=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "30", "-i", pat, "-c:v", "libx264", "-preset", "slow",
                    "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / "barrier.mp4")], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "30", "-i", pat, "-vf", "scale=1280:720", "-c:v", "libx264",
                    "-preset", "slow", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(OUT / "barrier_720.mp4")], check=True)
    for f in ("barrier.mp4", "barrier_720.mp4"):
        print(f, round((OUT / f).stat().st_size / 1e6, 1), "MB")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
