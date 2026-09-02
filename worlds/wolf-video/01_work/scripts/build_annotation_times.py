#!/usr/bin/env python3
"""build_annotation_times.py {LANG} - which comp/frame pairs carry a drawing.

Feeds dump_layer_bounds.jsx: for each comp, the set of FRAMES a reviewer drew
on. Bounds have to be measured at the comment's own frame, not at some settled
time - these are animated reveals, and a layer parked off-screen mid slide-in
measures nowhere near where the reviewer saw it.

Writes 01_work/{lang}_annotation_times.json:  {comp: [frame, ...]}
"""
import glob
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "DE").upper()
    sweep = os.path.join(WORK, "frameio_comments_0826_drawings.json")
    rows = json.load(open(sweep, encoding="utf-8"))

    times = {}
    for c in rows:
        p = c.get("path") or []
        if not p or p[0] != lang or len(p) < 2 or p[1] != "WOLF service":
            continue
        if "CONNECT" not in p:
            continue
        if not shapes(c):
            continue
        m = re.search(r"CAT\+DATA_(.+)\.mp4$", c.get("file") or "")
        if not m:
            continue
        ts = c.get("timestamp")
        if not isinstance(ts, (int, float)):
            continue
        times.setdefault(m.group(1), set()).add(int(ts))

    out = {k: sorted(v) for k, v in sorted(times.items())}
    path = os.path.join(WORK, f"{lang.lower()}_annotation_times.json")
    json.dump(out, open(path, "w", encoding="utf-8"), indent=0)
    print(f"{lang}: {len(out)} comps, {sum(len(v) for v in out.values())} distinct "
          f"drawn frames -> {os.path.basename(path)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
