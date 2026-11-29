"""念法試聽：同一句用不同注音標法各錄一次，串成一個試聽檔（每個候選前有編號提示音）。

    python tools/pron_test.py
輸出：pron_test.m4a（專案根目錄）＋各候選 wav 在 WORK/pron/。
"""
import csv
import json
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import narrate as N  # noqa: E402

CANDS = [
    ("A1", "腎臟每天濾出一百八十公升。"),
    ("A2", "腎[:ㄕㄣ4]臟[:ㄗㄤ4]每天濾[:ㄌㄩ4]出一百八十公升。"),
    ("B1", "血液經入球小動脈進入腎絲球，濾液流入鮑氏囊。"),
    ("B2", "血液經入球小動脈進入腎[:ㄕㄣ4]絲球，濾[:ㄌㄩ4]液[:ㄧㄝ4]流入鮑氏囊。"),
    ("A3", "慎臟每天濾[:ㄌㄩ4]出一百八十公升。"),
    ("B3", "血液經入球小動脈進入慎絲球，濾[:ㄌㄩ4]液[:ㄧㄝ4]流入鮑氏囊。"),
]


def main():
    out = N.WORK / "pron"
    out.mkdir(parents=True, exist_ok=True)
    (N.WORK / "prompt").mkdir(parents=True, exist_ok=True)
    for ext in (".wav", ".txt"):
        src = N.PROMPT_SRC / f"{N.PROMPT}{ext}"
        (N.WORK / "prompt" / f"{N.PROMPT}{ext}").write_bytes(src.read_bytes())
    prompt_text = (N.WORK / "prompt" / f"{N.PROMPT}.txt").read_text(encoding="utf-8").strip()
    segs = {name: ("0", 0, text, text) for name, text in CANDS}
    N.run_batch([c[0] for c in CANDS], segs, prompt_text, out)
    heard = json.loads((out / "heard.json").read_text(encoding="utf-8"))
    for name, _ in CANDS:
        N.trim(out / f"{name}.wav")
        print(name, "聽寫：", heard.get(name))
    # 串接：每個候選前 0.25 秒短嗶聲（A=一聲、B=兩聲…不必）＋ 0.8 秒間隔
    lst = out / "list.txt"
    beep = out / "beep.wav"
    gap = out / "gap.wav"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=880:duration=0.18", "-ar", "24000", "-ac", "1", str(beep)], check=True)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", "0.7", str(gap)], check=True)
    with open(lst, "w", encoding="utf-8") as f:
        for name, _ in CANDS:
            f.write(f"file '{beep.as_posix()}'\nfile '{gap.as_posix()}'\nfile '{(out / f'{name}.trim.wav').as_posix()}'\nfile '{gap.as_posix()}'\n")
    dst = N.ROOT / "pron_test.m4a"
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-ac", "1", "-b:a", "96k", str(dst)], check=True)
    print("試聽檔：", dst)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
