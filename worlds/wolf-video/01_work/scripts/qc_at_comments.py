#!/usr/bin/env python3
"""qc_at_comments.py LANG [LANG...] [--sweep SWEEP.json] [--out DIR]

Extract, from the NEW local renders, the exact frame each reviewer was looking at
when they left a comment - so a layout note can be closed on a rendered frame
rather than on the fit report.

Why this exists
---------------
The reviewers commented on the 2026-08-19 upload. Most of their layout notes
target defects the 2026-08-23/24 fitter work already fixes, but CLAUDE.md's hard
rule is that a fix is only real once seen on a frame, and the fit report has
twice reported "within bounds" on a chip that was visibly clipping its pill.
Pulling the frame at the reviewer's own timestamp is the cheapest way to put
their note and the current render side by side.

Frame.io v4 `timestamp` is a FRAME NUMBER, not seconds. The sweep JSON carries it
raw, so this converts with the clip's real frame rate (ffprobe) and REFUSES a
timestamp past the end of the clip rather than silently clamping to the last
frame - a frame that is not the one commented on is worse than no frame, because
it looks like evidence.

Output: {out}/{LANG}/{comp}__f{frame}__{id8}.png at native resolution, plus an
index.md listing each frame next to the comment text. Native resolution matters:
a scaled contact sheet cannot answer "does this cross the container edge", and a
crop that clips the container has already produced four false positives here.
"""
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RENDERS = os.path.join(ROOT, "02_renders")


def ffprobe_json(path, args):
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json"] + args
                         + [path], capture_output=True, text=True)
    if out.returncode != 0:
        return None
    try:
        return json.loads(out.stdout)
    except ValueError:
        return None


def clip_info(path):
    """(fps, duration_seconds) or None."""
    d = ffprobe_json(path, ["-select_streams", "v:0", "-show_entries",
                            "stream=r_frame_rate,duration,nb_frames",
                            "-show_entries", "format=duration"])
    if not d or not d.get("streams"):
        return None
    st = d["streams"][0]
    num, _, den = (st.get("r_frame_rate") or "25/1").partition("/")
    try:
        fps = float(num) / float(den or 1)
    except (ValueError, ZeroDivisionError):
        fps = 25.0
    dur = st.get("duration") or (d.get("format") or {}).get("duration")
    try:
        dur = float(dur)
    except (TypeError, ValueError):
        dur = None
    return fps, dur


def local_path(lang, fname):
    """The local mp4 for a sweep entry, or None if it is not on disk.

    Renders live in 02_renders/{LANG}/WL_CONNECT/CONNECT_CAT+DATA_{tool}/, so the
    tool folder has to be recovered from the filename. Champion-branded CONNECT
    files (`{LANG}_CH_AMF26_...`) are NOT produced by this repo and will never
    resolve - that is a real finding, not a bug here, so they are reported as
    unavailable rather than silently skipped.
    """
    m = re.match(r"^.*?360Tree_HOME-CONNECT-CAT\+DATA_(.+?)_\d+\.mp4$", fname)
    if not m:
        return None
    tool = m.group(1)
    p = os.path.join(RENDERS, lang, "WL_CONNECT",
                     f"CONNECT_CAT+DATA_{tool}", fname)
    return p if os.path.isfile(p) else None


def extract(src, seconds, dst):
    r = subprocess.run(
        ["ffmpeg", "-y", "-v", "error", "-ss", f"{seconds:.3f}", "-i", src,
         "-frames:v", "1", dst],
        capture_output=True, text=True)
    return r.returncode == 0 and os.path.isfile(dst)


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    argv = sys.argv[1:]
    sweep = os.path.join(ROOT, "01_work", "frameio_comments_connect_0824.json")
    out_root = os.path.join(ROOT, "01_work", "qc", "comment_frames")
    langs = []
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--sweep":
            i += 1
            sweep = argv[i]
        elif a == "--out":
            i += 1
            out_root = argv[i]
        else:
            langs.append(a.upper())
        i += 1
    if not langs:
        raise SystemExit(__doc__)

    rows = json.load(open(sweep, encoding="utf-8"))

    for lang in langs:
        mine = [r for r in rows
                if r.get("path") and r["path"][0] == lang
                and r.get("timestamp") is not None]
        outdir = os.path.join(out_root, lang)
        os.makedirs(outdir, exist_ok=True)

        index, done, missing, past_end = [], 0, [], []
        for r in sorted(mine, key=lambda r: (r["file"], r["timestamp"])):
            src = local_path(lang, r["file"])
            if not src:
                missing.append(r["file"])
                continue
            info = clip_info(src)
            if not info:
                missing.append(r["file"] + " (unreadable)")
                continue
            fps, dur = info
            secs = r["timestamp"] / fps
            if dur is not None and secs > dur + 0.001:
                # Do NOT clamp: a wrong frame masquerading as evidence is worse
                # than an honest gap.
                past_end.append(f"{r['file']} @{r['timestamp']} "
                                f"({secs:.1f}s > {dur:.1f}s)")
                continue

            comp = re.sub(r"^.*?360Tree_HOME-CONNECT-CAT\+DATA_", "", r["file"])
            comp = os.path.splitext(comp)[0].replace(" ", "-")
            name = f"{comp}__f{r['timestamp']}__{r['id'][:8]}.png"
            dst = os.path.join(outdir, name)
            if os.path.isfile(dst) or extract(src, secs, dst):
                done += 1
                index.append((comp, r, secs, name))
            else:
                missing.append(f"{r['file']} @{r['timestamp']} (extract failed)")

        with open(os.path.join(outdir, "index.md"), "w", encoding="utf-8") as fh:
            fh.write(f"# {lang} CONNECT - frames at the reviewer's own timestamps\n\n")
            fh.write(f"Source sweep: `{os.path.basename(sweep)}`  \n")
            fh.write(f"Frames from the CURRENT local renders in "
                     f"`02_renders/{lang}/WLCONNECT/`, i.e. the build the "
                     f"reviewer has NOT seen.\n\n")
            for comp, r, secs, name in index:
                fh.write(f"## {comp} @ frame {r['timestamp']} ({secs:.1f}s)\n\n")
                fh.write(f"![{name}]({name})\n\n")
                if r.get("annotation"):
                    fh.write("> *(the original comment carried a drawing)*\n\n")
                fh.write("> " + r["text"].replace("\n", "\n> ") + "\n\n")
            if past_end:
                fh.write("## Timestamps past the end of the clip "
                         "(NOT extracted)\n\n")
                for p in past_end:
                    fh.write(f"- {p}\n")
                fh.write("\n")
            if missing:
                fh.write("## No local render / unreadable\n\n")
                for m in sorted(set(missing)):
                    fh.write(f"- {m}\n")

        print(f"{lang}: {done} frame(s) from {len(mine)} timestamped comment(s)"
              f"{f', {len(past_end)} past end of clip' if past_end else ''}"
              f"{f', {len(set(missing))} unavailable' if missing else ''}"
              f" -> {os.path.relpath(outdir, ROOT)}")


if __name__ == "__main__":
    main()
