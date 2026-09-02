#!/usr/bin/env python3
"""build_enable_annotation_times.py - which ENABLE comp/frame pairs carry a drawing.

    python 01_work/scripts/build_enable_annotation_times.py

Feeds dump_bounds_enable.jsx. Bounds must be measured at the COMMENT'S OWN
frame, not at some settled time: these are animated reveals and a layer mid
slide-in measures nowhere near where the reviewer saw it.

Scoped to the work list (01_work/enable_worklist.json), so approved comps are
never measured, let alone edited.

Writes 01_work/enable_annotation_times.json:
    {LANG: {comp: [frame, ...]}}     comp = the LOCALIZED comp name
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes  # noqa: E402,F401

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    work = json.load(open(os.path.join(WORK, "enable_worklist.json"), encoding="utf-8"))
    rows = json.load(open(os.path.join(WORK, "frameio_comments_enable_0827.json"),
                          encoding="utf-8"))
    wanted = {(r["lang"], r["file"]) for r in work}

    times = {}
    for c in rows:
        p = c.get("path") or []
        if len(p) < 3 or p[1] != "WOLF service" or p[2] != "ENABLE":
            continue
        if c.get("completed"):
            continue
        if (p[0], c.get("file")) not in wanted:
            continue
        # NOT just the drawn ones. A text-only comment ("mineria is coming off
        # the light box") still needs the layer rect at that frame to say WHICH
        # layer and by how many px - ES ENABLE is 10 comments with zero
        # drawings, and without bounds every one of them is a guess.
        ts = c.get("timestamp")
        if not isinstance(ts, (int, float)):
            continue
        comp = c["file"][:-4]
        times.setdefault(p[0], {}).setdefault(comp, set()).add(int(ts))

    out = {L: {k: sorted(v) for k, v in sorted(d.items())}
           for L, d in sorted(times.items())}
    path = os.path.join(WORK, "enable_annotation_times.json")
    json.dump(out, open(path, "w", encoding="utf-8"), indent=0, ensure_ascii=False)
    for L, d in out.items():
        print(f"  {L}: {len(d)} comps, {sum(len(v) for v in d.values())} drawn frames")
    print(f"wrote {os.path.basename(path)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
