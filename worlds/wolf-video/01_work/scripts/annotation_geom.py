#!/usr/bin/env python3
"""annotation_geom.py - parse Frame.io drawing shapes. One copy, two consumers.

Frame.io uses a DIFFERENT schema per drawing tool, and the difference is silent:
a rect-only reader returns x=y=w=h=0 for the other two and every pencil comment
lands in the inventory as "at 0-0, 0-0" - present, plausible, and useless.

    rect  x, y, w, h              (top-left + size)
    line  x1, y1, x2, y2          (endpoints)
    pen   xs[], ys[]              (parallel freehand point arrays)

Counted across this project's 688 drawn comments: pen 406, rect 400, line 19 -
so freehand is the MOST common tool, not an edge case.

All values are normalised 0..1 against the frame, so multiplying by comp width
and height gives comp pixels: the units the layer positions and the fitter use.
"""
import json


def shapes(comment):
    """The shape list on a comment, or [] - annotation_raw is a JSON *string*."""
    raw = comment.get("annotation_raw")
    if not raw:
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except Exception:
            return []
    return raw if isinstance(raw, list) else []


def points(s):
    """Normalised (x, y) points describing the shape's outline/path."""
    tool = (s.get("tool") or "rect").lower()
    try:
        if tool == "pen":
            xs, ys = s.get("xs") or [], s.get("ys") or []
            return [(float(x), float(y)) for x, y in zip(xs, ys)]
        if tool == "line":
            return [(float(s["x1"]), float(s["y1"])), (float(s["x2"]), float(s["y2"]))]
        x, y = float(s.get("x", 0)), float(s.get("y", 0))
        w, h = float(s.get("w", 0)), float(s.get("h", 0))
        return [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
    except Exception:
        return []


def bbox(s, W=1.0, H=1.0):
    """(x0, y0, x1, y1) bounding box, scaled by W/H. None if unparseable."""
    p = points(s)
    if not p:
        return None
    xs = [q[0] for q in p]
    ys = [q[1] for q in p]
    return (min(xs) * W, min(ys) * H, max(xs) * W, max(ys) * H)


def describe(s, W, H):
    """One-line human description in comp pixels."""
    b = bbox(s, W, H)
    tool = s.get("tool") or "?"
    if not b:
        return f"{tool} (unparseable geometry)"
    x0, y0, x1, y1 = b
    if x1 - x0 < 2 and y1 - y0 < 2:
        return f"{tool} point at **x {x0:.0f}, y {y0:.0f}** comp px"
    return (f"{tool} covering **x {x0:.0f}–{x1:.0f}, y {y0:.0f}–{y1:.0f}** comp px "
            f"({x1 - x0:.0f}x{y1 - y0:.0f})")
