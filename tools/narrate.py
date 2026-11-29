"""BreezyVoice（WSL ~/breezyvoice，使用者自己的聲音）把 SCRIPT.md 旁白配成 video/assets/voice/shotN.wav。

    python tools/narrate.py          # 文字或念法有變的段才重錄
    python tools/narrate.py 3 5      # 只重錄第 3、5 段（強制）

改寫自 morning-rounds-assistant-video/jarvis/tools/narrate_breezy.py：一句一句錄（整段送會重複、
會念出參考錄音的話），每句用 Whisper 聽寫字數＋長度檢查，不合理就重錄。
WSL 看不到 Google 雲端硬碟（G:），所以 BreezyVoice 的工作資料夾放在本機 WORK，錄完再複製回專案。
輸出 video/assets/voice/narration.json：每段長度＋每句在段內的起訖秒數（給字幕用）。
"""
import csv
import json
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VOICE = ROOT / "video" / "assets" / "voice"
LEDGER = VOICE / "narration.json"
WORK = Path.home() / "nephron-work" / "breezy"
PROMPT_SRC = Path.home() / ".claude" / "morning-rounds-assistant-video" / "jarvis" / "voice_prompt"
PROMPT = "user_prompt"
BATCH = Path.home() / ".claude" / "morning-rounds-assistant-video" / "tools" / "breezy_batch.py"
# 念錯的字用注音標：字後面加 [:注音聲調]，例如 "囊": "囊[:ㄋㄤ2]"
SAY_AS = {"腎": "慎", "濾": "濾[:ㄌㄩ4]", "液": "液[:ㄧㄝ4]", "ADH": "A、D、H"}  # 使用者 2026-11-29 試聽選 A3/B3
TRIES = 4
GAP = 0.3  # 句與句之間的停頓（秒）
TRIM = ("silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.05,areverse,"
        "silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.1,areverse")


def wsl_path(p: Path) -> str:
    s = str(p.resolve()).replace("\\", "/")
    return "/mnt/" + s[0].lower() + s[2:]


def rows():
    for line in (ROOT / "SCRIPT.md").read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 3 and cells[0].isdigit():
            yield cells[0], cells[2]


def say_as(text):
    for a, b in SAY_AS.items():
        text = text.replace(a, b)
    return text


def sentences(text):
    """在。！？；：切句（標點留在句尾）；句子越短，BreezyVoice 越不會重複。"""
    parts = [p.strip() for p in re.findall(r"[^。！？；：]+[。！？；：]*", text) if p.strip()]
    out = []  # 太短的句子（如「總結：」）併到下一句，BreezyVoice 念極短句容易出怪聲
    for p in parts:
        if out and len(re.findall(r"[一-鿿]", out[-1])) < 4:
            out[-1] += p
        else:
            out.append(p)
    return out


def wav_seconds(p: Path) -> float:
    with wave.open(str(p)) as w:
        return w.getnframes() / w.getframerate()


def n_chars(text):
    return len(re.findall(r"[一-鿿]", text)) + len(re.findall(r"[A-Za-z]+", text))


def repeated(heard, script):
    """聽寫裡出現兩次、稿子裡只有一次的 4 字片段（念重複）。Whisper 錯字不影響：重複的段落會被聽成一樣的錯字。"""
    h = "".join(re.findall(r"[一-鿿A-Za-z0-9]", heard))
    for k in range(len(h) - 3):
        sub = h[k:k + 4]
        if h.count(sub) > 1 and script.count(sub) <= 1:
            return sub
    return ""


def expected_seconds(text):
    return 0.26 * n_chars(text)  # 使用者聲音約 0.26 秒一字（賈維斯介紹片實測）


def trim(src: Path) -> Path:
    dst = src.with_suffix(".trim.wav")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", str(src), "-af", TRIM, "-ac", "1", "-ar", "24000",
                    "-sample_fmt", "s16", str(dst)], check=True)
    return dst


def join(out: Path, names, dst: Path):
    """各句中間補 GAP 秒靜音接成一段，回傳每句在段內的 (起, 訖) 秒數。"""
    frames, params, spans, t = [], None, [], 0.0
    for i, n in enumerate(names):
        with wave.open(str(out / f"{n}.trim.wav")) as w:
            params = params or w.getparams()
            if i:
                frames.append(b"\x00" * int(params.framerate * GAP) * params.sampwidth)
                t += GAP
            n_frames = w.getnframes()
            frames.append(w.readframes(n_frames))
            d = n_frames / params.framerate
            spans.append((round(t, 3), round(t + d, 3)))
            t += d
    with wave.open(str(dst), "wb") as w:
        w.setparams(params)
        w.writeframes(b"".join(frames))
    return spans


def run_batch(names, segs, prompt_text, out):
    with open(WORK / "batch.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["speaker_prompt_audio_filename", "speaker_prompt_text_transcription",
                    "content_to_synthesize", "output_audio_filename"])
        for n in names:
            w.writerow([PROMPT, prompt_text, segs[n][2], n])
    cmd = (f"cd ~/breezyvoice && source .venv/bin/activate && export PYTHONUTF8=1 && "
           f"export LD_LIBRARY_PATH=$HOME/breezyvoice/.venv/lib/python3.10/site-packages/nvidia/cuda_nvrtc/lib:$LD_LIBRARY_PATH && "
           f"python '{wsl_path(BATCH)}' '{wsl_path(WORK / 'batch.csv')}' "
           f"'{wsl_path(WORK / 'prompt')}' '{wsl_path(out)}'")
    r = subprocess.run(["wsl.exe", "-d", "Ubuntu", "--", "bash", "-lc", cmd])
    if r.returncode:
        sys.exit(f"BreezyVoice 失敗（exit {r.returncode}）")


def main():
    VOICE.mkdir(parents=True, exist_ok=True)
    (WORK / "prompt").mkdir(parents=True, exist_ok=True)
    for ext in (".wav", ".txt"):
        shutil.copy2(PROMPT_SRC / f"{PROMPT}{ext}", WORK / "prompt" / f"{PROMPT}{ext}")
    ledger = json.loads(LEDGER.read_text(encoding="utf-8")) if LEDGER.exists() else {}
    prompt_text = (WORK / "prompt" / f"{PROMPT}.txt").read_text(encoding="utf-8").strip()
    only = set(sys.argv[1:])
    todo = []
    for num, text in rows():
        if only and num not in only:
            continue
        tts = say_as(text)
        old = ledger.get(num, {})
        if not only and old.get("tts") == tts and (VOICE / f"shot{num}.wav").exists():
            print(num, "已錄過", old["duration"])
            continue
        todo.append((num, text, tts))
    if not todo:
        print("沒有要重錄的段")
        return
    out = WORK / "out"
    out.mkdir(parents=True, exist_ok=True)
    segs = {}  # 檔名 → (段, 第幾句, 送 TTS 的文字, 原文)
    for num, text, tts in todo:
        for k, (sent, orig) in enumerate(zip(sentences(tts), sentences(text))):
            segs[f"shot{num}_{k:02d}"] = (num, k, sent, orig)
    pending = list(segs)
    heard_all = {}
    for attempt in range(1, TRIES + 1):
        run_batch(pending, segs, prompt_text, out)
        heard = json.loads((out / "heard.json").read_text(encoding="utf-8"))
        heard_all.update(heard)  # heard.json 只有這一輪錄的句子
        bad = []
        for name in pending:
            dur = wav_seconds(trim(out / f"{name}.wav"))
            exp = expected_seconds(segs[name][2])
            want, got = n_chars(segs[name][2]), n_chars(heard.get(name, ""))
            rep = repeated(heard.get(name, ""), segs[name][3])
            if got > 1.06 * want + 2 or rep:
                bad.append(name)
                print(f" 第 {attempt} 次：{name} 聽寫 {got} 字（稿子 {want} 字）{'重複「' + rep + '」' if rep else ''}→ 重錄", heard.get(name))
            elif not (0.5 * exp <= dur <= 1.45 * exp + 0.8):
                bad.append(name)
                print(f" 第 {attempt} 次：{name} {dur:.1f} 秒（預期約 {exp:.1f}）→ 重錄", segs[name][2])
        pending = bad
        if not pending:
            break
    for num, text, tts in todo:
        names = sorted(n for n in segs if segs[n][0] == num)
        dst = VOICE / f"shot{num}.wav"
        spans = join(out, names, dst)
        ledger[num] = {"text": text, "tts": tts, "duration": round(wav_seconds(dst), 3),
                       "sentences": [{"text": segs[n][3], "start": s, "end": e, "heard": heard_all.get(n, "")}
                                     for n, (s, e) in zip(names, spans)],
                       "suspect": [n for n in names if n in pending]}
    LEDGER.write_text(json.dumps(dict(sorted(ledger.items(), key=lambda kv: int(kv[0]))),
                                 ensure_ascii=False, indent=1), encoding="utf-8")
    for num in sorted(ledger, key=int):
        v = ledger[num]
        print(num, v["duration"], ("可疑：" + "、".join(v["suspect"])) if v["suspect"] else "")
    print("合計", round(sum(v["duration"] for v in ledger.values()), 1), "秒")


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
