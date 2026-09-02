#!/usr/bin/env python3
"""qc_pairs_r2.py [LANG ...] -- gate 3 for the ENABLE round-2 pass.

Builds, for every ON-HEAD comment on an in-scope (Needs Review) file, a single
side-by-side image:

    LEFT  = the DELIVERED v2 cut  (00_source/delivered_reference/ENABLE_v2/)
    RIGHT = tonight's NEW render  (02_renders/{LANG}/WL_ENABLE/**/)

both at that comment's OWN timestamp, so the note, the frame it was written on
and the frame that answers it are in one picture.

Why not qc_at_comments.py: that one is hardwired to CONNECT - its filename regex
is `HOME-CONNECT-CAT+DATA_` and its output folder is `WL_CONNECT/CONNECT_...`,
so pointed at ENABLE it resolves nothing and reports every file as unavailable.

Why the delivered half matters: the reviewer wrote the note against THAT frame.
Judging the new render alone answers "does this look fine", not "does this do
what she asked", and the second question is the gate.

Frame.io `timestamp` is a FRAME NUMBER. It is converted with the clip's real fps
and a timestamp past the end of the clip is REFUSED rather than clamped - a
frame that is not the one commented on is worse than no frame, because it looks
like evidence.

The one drawn comment in this round has its shapes redrawn on the delivered half
(that is the frame they were drawn on) and on the new half at the same
normalised coordinates, so the box lands on the same element in both.

Output: 01_work/qc/r2_visual/{LANG}/{comp}__f{frame}__{id8}.png + index.md
"""
import glob
import json
import os
import re
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.path.dirname(HERE)
REPO = os.path.dirname(WORK)
SWEEP = os.path.join(WORK, "frameio", "enable_round3_0831.json")
DELIVERED = os.path.join(REPO, "00_source", "delivered_reference", "ENABLE_v2")
OUT = os.path.join(WORK, "qc", "r2_visual")

sys.path.insert(0, HERE)
from annotation_geom import shapes, points  # noqa: E402

# each half this wide in the contact image; the native-resolution frames are
# kept alongside only when --keep-raw, because a 2160x3840 portrait pair is
# 33 MB and the point of this sheet is triage, not measurement
HALF_W = 760


def fps_of(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
                        "-show_entries", "stream=r_frame_rate",
                        "-show_entries", "format=duration",
                        "-print_format", "json", path],
                       capture_output=True, text=True)
    try:
        d = json.loads(r.stdout)
        num, _, den = (d["streams"][0]["r_frame_rate"]).partition("/")
        fps = float(num) / float(den or 1)
        dur = float(d["format"]["duration"])
        return fps, dur
    except Exception:
        return None, None


def grab(mp4, secs, dst, dur=None, fps=25.0):
    """Extract one frame. Falls back to -sseof for a timestamp at the very end.

    Frame.io reports the frame the player was PARKED on, and a reviewer who
    scrubbed to the end leaves timestamp == nb_frames - one past the last frame
    (FR Co-Visits_2: f350 on a 350-frame clip). A plain -ss there decodes
    nothing and the pair silently fails to build, which is exactly the note
    about the END of the animation that most needs looking at. -sseof -0.04
    takes the last frame instead.
    """
    if dur is not None and secs >= dur - (1.5 / fps):
        subprocess.run(["ffmpeg", "-v", "error", "-sseof", "-0.04", "-i", mp4,
                        "-frames:v", "1", "-y", dst], check=False)
        if os.path.isfile(dst):
            return True
    subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{secs:.3f}", "-i", mp4,
                    "-frames:v", "1", "-y", dst], check=False)
    return os.path.isfile(dst)


def main():
    argv = [a for a in sys.argv[1:] if not a.startswith("-")]
    langs = [a.upper() for a in argv] or ["ES", "FR", "NL", "IT", "DE", "RU"]

    from PIL import Image, ImageDraw

    rows = json.load(open(SWEEP, encoding="utf-8"))
    made = total = skipped = 0
    problems = []

    for lang in langs:
        files = [r for r in rows
                 if r["lang"] == lang and r["status"] != "Approved"
                 and any(c.get("on_head") for c in r["comments"])]
        if not files:
            continue
        outdir = os.path.join(OUT, lang)
        os.makedirs(outdir, exist_ok=True)
        index = []

        for r in sorted(files, key=lambda r: r["name"]):
            name = r["name"]
            comp = re.sub(r"^.*?HOME-ENABLE-[^_]*_", "", name)
            comp = os.path.splitext(comp)[0]

            dele = os.path.join(DELIVERED, lang, name)
            cur = next(iter(glob.glob(os.path.join(
                REPO, "02_renders", lang, "WL_ENABLE", "*", name))), None)

            for c in sorted([c for c in r["comments"] if c.get("on_head")],
                            key=lambda c: c.get("timestamp") or 0):
                total += 1
                ts = c.get("timestamp")
                if ts is None:
                    problems.append(f"{lang} {comp}: comment {c['id'][:8]} has no timestamp")
                    skipped += 1
                    continue
                if not cur:
                    problems.append(f"{lang} {comp}: NO LOCAL RENDER")
                    skipped += 1
                    continue

                fps, dur = fps_of(cur)
                if not fps:
                    problems.append(f"{lang} {comp}: unreadable render")
                    skipped += 1
                    continue
                secs = ts / fps
                if dur and secs > dur + 0.001:
                    problems.append(f"{lang} {comp}: f{ts} = {secs:.1f}s past "
                                    f"end ({dur:.1f}s) - NOT extracted")
                    skipped += 1
                    continue

                tag = f"{comp.replace(' ', '-')}__f{ts}__{c['id'][:8]}"
                halves = []
                for label, src in (("DELIVERED v2", dele), ("NEW", cur)):
                    if not src or not os.path.isfile(src):
                        halves.append((label, None))
                        continue
                    raw = os.path.join(outdir, f".{tag}_{label[:3]}.png")
                    halves.append((label, raw if grab(src, secs, raw, dur, fps)
                                   else None))

                if not any(p for _, p in halves):
                    problems.append(f"{lang} {comp}: no frame extracted")
                    skipped += 1
                    continue

                shs = shapes(c)
                ims = []
                for label, p in halves:
                    if not p:
                        continue
                    im = Image.open(p).convert("RGB")
                    if shs:
                        d = ImageDraw.Draw(im)
                        W, H = im.size
                        for s in shs:
                            xy = [(px * W, py * H) for px, py in points(s)]
                            if len(xy) > 1:
                                lw = max(4, int(W / 300))
                                d.line(xy + ([xy[0]] if (s.get("tool") or "")
                                             .lower() in ("rect", "square", "box")
                                             else []),
                                       fill=s.get("color") or "#F27637", width=lw)
                    sc = HALF_W / im.width
                    im = im.resize((HALF_W, int(im.height * sc)), Image.LANCZOS)
                    ims.append((label, im))
                    os.remove(p)

                gap, band = 12, 34
                H = max(i.height for _, i in ims) + band
                sheet = Image.new("RGB", (sum(i.width for _, i in ims)
                                          + gap * (len(ims) - 1), H), "#101010")
                d = ImageDraw.Draw(sheet)
                x = 0
                for label, im in ims:
                    sheet.paste(im, (x, band))
                    d.text((x + 6, 10), label, fill="#ffffff")
                    x += im.width + gap
                dst = os.path.join(outdir, tag + ".png")
                sheet.save(dst)
                made += 1
                index.append((comp, ts, secs, c, os.path.basename(dst)))

        with open(os.path.join(outdir, "index.md"), "w", encoding="utf-8") as fh:
            fh.write(f"# {lang} ENABLE round 2 - delivered v2 | new, at each "
                     f"comment's own timestamp\n\n")
            for comp, ts, secs, c, fn in index:
                fh.write(f"## {comp} @ frame {ts} ({secs:.1f}s)\n\n")
                fh.write(f"![{fn}]({fn})\n\n")
                if c.get("annotation_raw"):
                    fh.write("> *(carries a drawing - redrawn on both halves)*\n\n")
                fh.write("> " + (c.get("text") or "").replace("\n", "\n> ") + "\n\n")
        print(f"{lang}: {len(index)} pair(s)")

    print(f"\n{made} pair(s) built from {total} on-head comment(s), {skipped} skipped")
    for p in problems:
        print("  !", p)
    # a gate that silently builds nothing must not look like a pass
    return 0 if made and not skipped else 1


if __name__ == "__main__":
    sys.exit(main())
