"""配音長度 → timeline.json（每段起訖、每句在段內的秒數、ADH 下降時間）。網頁與影片共用。

    python tools/build_timeline.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NARR = ROOT / "video" / "assets" / "voice" / "narration.json"
IDS = ["open", "overview", "forces", "barrier", "pct", "loop", "distal", "summary"]
LEAD = {"open": 1.3, "barrier": 1.6}  # barrier：Blender 片段先無旁白俯衝   # 旁白開始前的留白（秒）；開場先看腎臟剖面
TAIL = {"summary": 2.2, "distal": 1.2}  # 旁白結束後的留白；集尿管段讓「沒有 ADH」的變化看得到
DEFAULT_LEAD, DEFAULT_TAIL = 0.35, 0.5
MAX_TOTAL = 119.5                       # 使用者要求 120 秒內
LEAD_MIN = {"open": 0.8, "barrier": 1.2}  # 縮留白時的下限：開場先看腎臟、屏障先無旁白俯衝
TAIL_MIN = {"summary": 1.4, "distal": 0.8}


def main():
    narr = json.loads(NARR.read_text(encoding="utf-8"))
    shots, t = [], 0.0
    for i, sid in enumerate(IDS):
        n = narr[str(i + 1)]
        lead, tail = LEAD.get(sid, DEFAULT_LEAD), TAIL.get(sid, DEFAULT_TAIL)
        dur = round(lead + n["duration"] + tail, 3)
        sents = [{"text": s["text"], "start": round(lead + s["start"], 3), "end": round(lead + s["end"], 3)} for s in n["sentences"]]
        shot = {"id": sid, "start": round(t, 3), "dur": dur, "voice": f"shot{i + 1}.wav", "voiceAt": lead, "sentences": sents}
        if sid == "distal":  # 「沒有它則稀到五十」：最後一句裡，依字數比例估時間
            last = sents[-1]
            k = last["text"].find("沒有它")
            frac = k / max(1, len(last["text"])) if k >= 0 else 0.85
            shot["adhDropAt"] = round(last["start"] + frac * (last["end"] - last["start"]), 3)
        shots.append(shot)
        t += dur
    # 超過上限：等比例縮短各段留白（旁白不動），留白有下限
    if t > MAX_TOTAL:
        pads = [(s["sentences"][0]["start"], s["dur"] - s["sentences"][-1]["end"]) for s in shots]
        floor = [(LEAD_MIN.get(s["id"], 0.15), TAIL_MIN.get(s["id"], 0.25)) for s in shots]
        spare = sum(a - fa + b - fb for (a, b), (fa, fb) in zip(pads, floor))
        k = max(0.0, 1 - (t - MAX_TOTAL) / spare) if spare > 0 else 1.0
        t = 0.0
        for s, (a, b), (fa, fb) in zip(shots, pads, floor):
            na, nb = fa + (a - fa) * k, fb + (b - fb) * k
            shift = na - a
            for x in s["sentences"]:
                x["start"] = round(x["start"] + shift, 3)
                x["end"] = round(x["end"] + shift, 3)
            if "adhDropAt" in s:
                s["adhDropAt"] = round(s["adhDropAt"] + shift, 3)
            s["voiceAt"] = round(s["voiceAt"] + shift, 3)
            s["dur"] = round(s["sentences"][-1]["end"] + nb, 3)
            s["start"] = round(t, 3)
            t += s["dur"]
    out = {"shots": shots, "total": round(t, 3), "fps": 30, "width": 1920, "height": 1080}
    (ROOT / "timeline.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"總長 {t:.1f} 秒")
    for s in shots:
        print(f"  {s['id']:9s} {s['start']:6.1f} + {s['dur']:5.1f}")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
