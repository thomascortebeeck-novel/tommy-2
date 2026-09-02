#!/usr/bin/env python3
"""build_sbs_es.py -- delivered|current side-by-side composites at every ES
comment frame, for the surgical audit.

"current" comes from the fresh audit snippet when the comp's local render
predates the 0826 localize, and from the local render otherwise. Mixing those
up is what hid the FR RA_1 miss for an entire audit round, so the source of
each side is printed and stamped into the filename.

Usage: python build_sbs_es.py [comp-substring ...]   (default: all)
"""
import glob
import json
import os
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(REPO, "01_work")
SCR = (r"C:/Users/THOMAS~1/AppData/Local/Temp/claude/"
       r"C--Users-ThomasCortebeeck-wolf-video/36c828a1-0b47-491f-93d5-8cfef4d2b483/scratchpad")
SNIP = os.path.join(SCR, "audit_es")
OUT = os.path.join(SCR, "sbs_es")
DEL = os.path.join(REPO, "00_source", "delivered_reference", "CONNECT", "ES")
PREFIX = "ES_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"


def ffmpeg_frame(src, frame, dst, last=False):
    if last:
        cmd = ["ffmpeg", "-nostdin", "-y", "-v", "error", "-sseof", "-0.12",
               "-i", src, "-vframes", "1", dst]
    else:
        cmd = ["ffmpeg", "-nostdin", "-y", "-v", "error", "-i", src,
               "-vf", f"select=eq(n\\,{frame})", "-vframes", "1", dst]
    subprocess.run(cmd, capture_output=True)
    return os.path.exists(dst)


def nframes(src):
    """Frame count from duration x 25 fps. ffprobe -count_frames decodes every
    frame and takes minutes across 31 4K clips; duration is instant and these
    are all exactly 25 fps."""
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                        "-of", "csv=p=0", src], capture_output=True, text=True)
    try:
        return round(float(r.stdout.strip()) * 25)
    except Exception:
        return 0


def main():
    want = sys.argv[1:]
    frames = json.load(open(os.path.join(WORK, "es_comment_frames.json"), encoding="utf-8"))
    state = json.load(open(os.path.join(WORK, "es_render_state.json"), encoding="utf-8"))
    stale = set(state["stale"])
    os.makedirs(OUT, exist_ok=True)
    from PIL import Image

    made = missing = 0
    for comp in sorted(frames):
        if want and not any(w.lower() in comp.lower() for w in want):
            continue
        dsrc = os.path.join(DEL, PREFIX + comp + ".mp4")
        if not os.path.exists(dsrc):
            print(f"  no delivered baseline for {comp}")
            continue
        total = nframes(dsrc)
        for f in frames[comp]:
            tag = f"{comp}_f{f}".replace(" ", "").replace("+", "")
            # a timestamp equal to the clip length means the reviewer paused on
            # the LAST frame - extract with -sseof, don't skip it as past-the-end
            last = f >= total - 1
            dpng = os.path.join(OUT, f"D_{tag}.png")
            if not ffmpeg_frame(dsrc, f, dpng, last=last):
                print(f"  delivered frame failed {comp} f{f}")
                continue
            if comp in stale:
                cpng = os.path.join(SNIP, tag + ".png")
                origin = "snippet"
            else:
                hits = glob.glob(os.path.join(REPO, "02_renders", "ES", "WL_CONNECT", "*",
                                              PREFIX + comp + ".mp4"))
                cpng = os.path.join(OUT, f"C_{tag}.png")
                origin = "render"
                if hits and not ffmpeg_frame(hits[0], f, cpng, last=last):
                    cpng = None
                elif not hits:
                    cpng = None
            if not cpng or not os.path.exists(cpng):
                print(f"  MISSING current ({origin}) for {comp} f{f}")
                missing += 1
                continue
            d = Image.open(dpng).convert("RGB")
            c = Image.open(cpng).convert("RGB")
            w, h = 620, 1102
            canvas = Image.new("RGB", (w * 2 + 16, h), "black")
            canvas.paste(d.resize((w, h)), (0, 0))
            canvas.paste(c.resize((w, h)), (w + 16, 0))
            canvas.save(os.path.join(OUT, f"CMP_{tag}__{origin}.png"))
            made += 1
    print(f"built {made} composites, {missing} missing current frames -> {OUT}")
    print("left = DELIVERED (client-approved baseline), right = CURRENT aep state")


if __name__ == "__main__":
    main()
