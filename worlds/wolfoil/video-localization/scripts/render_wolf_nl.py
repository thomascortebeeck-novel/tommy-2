"""Localize WL_AMF26 'API Feed Integration' vertical video to Dutch.

Measured animation model (wolf_timing):
- Title: left-to-right soft wipe reveal f2-f24 at centered position (L1 top
  ~1328, 1.19x scale), holds to f93, moves up + shrinks f93-f105, settles at
  final (top ~775) with slow drift. Reproduced from measured tables.
- Bullets: typewriter, measured windows B1 f105-122, B2 f124-141, B3 f144-162.
- Badge line 3 and menu label: static swaps. Checkmarks, API diagram, progress
  bar, backgrounds, audio: untouched original pixels.

Usage: --range A B dumps processed frames; no args = full render.
"""
import argparse, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, maximum_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VID = os.path.join(os.path.dirname(ROOT), "wolf-match-it-up", "assets-video",
                   "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_1.mp4")
# named after the client's .aep project convention + language suffix
OUT = os.path.join(ROOT, "output",
                   "WL_AMF_2026_360 Tree_Connect pillar_NL.mp4")
W, H = 2160, 3840
FDIR = os.path.join(ROOT, "fonts")
F_REG = os.path.join(FDIR, "TitilliumWeb-Regular.ttf")
F_BOLD = os.path.join(FDIR, "TitilliumWeb-SemiBold.ttf")
WHITE = (255, 255, 255)

# ---- measured geometry -----------------------------------------------------
TITLE_LINES = ["API FEED", "INTEGRATIE"]
TITLE_CX, TITLE_CAP, TITLE_PITCH = 1080, 100, 155
# per-frame MEASURED trajectory through the move (f94-105): the master uses an
# eased bell curve (steps -13,-34,-52,-63,-71,-74,-71,...) — linear interp
# between sparse keys lurched at the keyframes and read as juddery/pixelated
TITLE_TOP = [(0, 1328), (93, 1323), (94, 1323), (95, 1310), (96, 1276),
             (97, 1224), (98, 1161), (99, 1090), (100, 1016), (101, 945),
             (102, 882), (103, 830), (104, 796), (105, 783),
             (127, 782), (152, 780), (177, 779), (202, 777), (227, 775),
             (252, 774), (276, 774)]
TITLE_SCALE = [(0, 1.205), (94, 1.206), (95, 1.201), (96, 1.188), (97, 1.169),
               (98, 1.143), (99, 1.117), (100, 1.088), (101, 1.061),
               (102, 1.036), (103, 1.017), (104, 1.002), (105, 1.0),
               (276, 1.0)]
TCENT_SCALE = 1.205
WIPE_F0, WIPE_F1, WIPE_X0, WIPE_X1, WIPE_SOFT = 2, 13, 400, 1900, 400

BADGE3 = {"text": "INTEGRATIE", "left": 473, "top": 355, "cap": 63,
          "zone": (332, 447, 443, 1075)}
# menu text sits inside the pill: icon x878-942, text cap 46 at (968, 3283);
# the cleanup zone stays INSIDE the pill borders so the outline is never touched
MENU = {"text": "Hoofdmenu", "zone": (3268, 3342, 952, 1288),
        "left": 968, "top": 3283, "cap": 46, "maxw": 315}

BULL_X, BULL_CAP, BULL_PITCH, BULL_MAXW = 770, 63, 109, 940
# (top_y, [lines of (text, bold) segments], type_start, type_end)
# tops center each block (cap-top..last baseline) on its check-icon center
# (icons at y1806 / 2238 / 2608): top = icon_c - ((n_lines-1)*109 + 63) / 2
BULLETS = [
    (1611, [[("Product- en/of", 1)],
            [("voertuigdata", 1), (" stroomt", 0)],
            [("rechtstreeks naar ", 0), ("uw", 1)],
            [("ERP en/of webshop.", 1)]], 105, 122),
    (2152, [[("Houdt ", 0), ("klanten", 1)],
            [("op uw ", 0), ("site", 1), (".", 0)]], 124, 141),
    (2468, [[("Geen e-commerce", 1)],
            [("conversieverlies", 1), (" door", 0)],
            [("verouderde content.", 0)]], 144, 162),
]
B_ZONES = [(1548, 2038, 722, 1742), (2096, 2368, 722, 1742),
           (2431, 2792, 722, 1742)]
B_CLEAN_FROM = [106, 120, 140]
TITLE_ZONE_X = (530, 1650)


def interp(table, f):
    ks = [k for k, _ in table]
    if f <= ks[0]:
        return table[0][1]
    if f >= ks[-1]:
        return table[-1][1]
    for (a, va), (b, vb) in zip(table, table[1:]):
        if a <= f <= b:
            return va + (f - a) / (b - a) * (vb - va)


SS = 2                                   # supersampling factor
GLOW_SIGMA, GLOW_GAIN, GLOW_ALPHA = 9.0, 2.2, 0.40
# Master AA ramps (measured): title/bullets/badge are crisp (~0.5-0.7px, our
# render matches) but the menu label is soft (~4.4px) — match it or it looks
# pasted-on next to the master's own rendering.
MENU_SOFT = 1.9


def soften_edges(img, sigma):
    if sigma <= 0:
        return img
    arr = np.asarray(img, np.float32)
    a = arr[..., 3]
    pm = arr[..., :3] * a[..., None]
    ab = gaussian_filter(a, sigma)
    pmb = gaussian_filter(pm, (sigma, sigma, 0))
    out = np.empty_like(arr)
    out[..., 3] = ab
    out[..., :3] = pmb / np.maximum(ab[..., None], 1e-4)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def font_cap(path, cap):
    lo, hi = 4, 800
    while hi - lo > 1:
        mid = (lo + hi) // 2
        ft = ImageFont.truetype(path, mid)
        bb = ft.getbbox("H")
        (lo, hi) = (mid, hi) if bb[3] - bb[1] <= cap else (lo, mid)
    return ImageFont.truetype(path, lo)


def seg_fonts(cap):
    return {0: font_cap(F_REG, cap * SS), 1: font_cap(F_BOLD, cap * SS)}


def add_glow(img):
    """Bake the measured soft dark glow behind a text layer (1x scale input)."""
    pad = int(3 * GLOW_SIGMA)
    a = np.zeros((img.height + 2 * pad, img.width + 2 * pad), np.float32)
    a[pad:-pad, pad:-pad] = np.asarray(img, np.float32)[..., 3] / 255.0
    g = np.clip(gaussian_filter(a, GLOW_SIGMA) * GLOW_GAIN, 0, 1) * GLOW_ALPHA
    out = np.zeros((a.shape[0], a.shape[1], 4), np.float32)
    out[..., 3] = g
    fg = np.zeros_like(out)
    fg[pad:-pad, pad:-pad] = np.asarray(img, np.float32) / 255.0
    fa = fg[..., 3:4]
    out[..., :3] = out[..., :3] * (1 - fa) + fg[..., :3] * fa
    out[..., 3] = out[..., 3] * (1 - fa[..., 0]) + fa[..., 0]
    return Image.fromarray((out * 255).astype(np.uint8)), pad


_INK = {}


def probe_ink(ft, text):
    """(left bearing, ink width) of rendered text — measured, because
    ft.getbbox() reports x0=0 while the ink actually lands ~15px in."""
    key = (id(ft), text)
    if key not in _INK:
        m = ft.size
        img = Image.new("L", (int(ft.getlength(text)) + 2 * m, 2 * m), 0)
        ImageDraw.Draw(img).text((m // 2, m // 2), text, font=ft, fill=255)
        cols = np.asarray(img).max(axis=0).nonzero()[0]
        _INK[key] = ((int(cols[0]) - m // 2, int(cols[-1] - cols[0]) + 1)
                     if len(cols) else (0, 0))
    return _INK[key]


def draw_line(draw, x, cap_top, segs, fonts, n_chars=None):
    """Draw styled segments at SS scale; n_chars limits visible characters.
    The first glyph's measured left bearing is cancelled so the INK starts
    exactly at x (EN badge ink-left is x473; without this, "INTEGRATIE"
    landed 8px right of the lines above it)."""
    remaining = n_chars
    cx = x * SS
    first = True
    for text, bold in segs:
        if remaining is not None:
            if remaining <= 0:
                break
            text = text[:remaining]
            remaining -= len(text)
        ft = fonts[bold]
        if first and text:
            cx -= probe_ink(ft, text[0])[0]
            first = False
        bbH = ft.getbbox("H")
        y = cap_top * SS - bbH[1]
        draw.text((cx, y), text, font=ft, fill=WHITE + (255,))
        cx += draw.textlength(text, font=ft)


def render_block(lines, fonts, cap, pitch, n_chars=None, width=W, glow=True,
                 soften=0.0):
    """Supersampled render, downscaled to 1x; optionally glow-baked.
    Returns (Image, pad) — paste at (x - pad, y - pad)."""
    img = Image.new("RGBA", (width * SS, (pitch * len(lines) + cap) * SS),
                    (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    remaining = n_chars
    for i, segs in enumerate(lines):
        if remaining is not None and remaining <= 0:
            break
        line_len = sum(len(t) for t, _ in segs)
        take = None if remaining is None else min(remaining, line_len)
        draw_line(d, 0, i * pitch, segs, fonts, take)
        if remaining is not None:
            remaining -= line_len + 1  # +1 for the implicit space/newline
    img = img.resize((img.width // SS, img.height // SS), Image.LANCZOS)
    img = soften_edges(img, soften)
    if not glow:
        return img, 0
    return add_glow(img)


def build_title_block(scale):
    """Title block rendered NATIVELY at the given scale (no upscaling later)."""
    cap, pitch = round(TITLE_CAP * scale), round(TITLE_PITCH * scale)
    tf = seg_fonts(cap)
    # center by measured INK width (draw_line anchors ink at the given x)
    tw = [probe_ink(tf[1], t)[1] / SS for t in TITLE_LINES]
    cw = 1900
    img = Image.new("RGBA", (cw * SS, (pitch + cap + 40) * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for i, (t, wdt) in enumerate(zip(TITLE_LINES, tw)):
        draw_line(d, (cw - wdt) / 2, i * pitch, [(t, 1)], tf)
    img = img.resize((img.width // SS, img.height // SS), Image.LANCZOS)
    return add_glow(img)


def build_static_layers():
    # badge line 3 — the master has NO glow here (ring 36.7 vs bg 28.8):
    # baking one reads as a "dark shade behind INTEGRATIE"
    bf = seg_fonts(BADGE3["cap"])
    badge, bpad = render_block([[(BADGE3["text"], 1)]], bf, BADGE3["cap"], 100,
                               glow=False)
    # menu label, fitted to the pill's inner width — master has no glow either
    cap = MENU["cap"]
    mf = seg_fonts(cap)
    probe = ImageDraw.Draw(Image.new("RGBA", (10, 10)))
    while probe.textlength(MENU["text"], font=mf[1]) / SS > MENU["maxw"] and cap > 30:
        cap -= 2
        mf = seg_fonts(cap)
    menu, mpad = render_block([[(MENU["text"], 1)]], mf, cap, 100,
                              soften=MENU_SOFT, glow=False)
    tb_final, tfpad = build_title_block(1.0)
    tb_cent, tcpad = build_title_block(TCENT_SCALE)
    return {"badge": (badge, bpad), "menu": (menu, mpad),
            "tfinal": (tb_final, tfpad), "tcent": (tb_cent, tcpad)}


def stroke_mask(fr, region, thr=170, grow=5, prev_lum=None, dthr=30):
    y0, y1, x0, x1 = region
    r = fr[y0:y1, x0:x1].astype(np.int16)
    R, G, B = r[..., 0], r[..., 1], r[..., 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    m = (lum > thr) & (np.abs(R - G) < 45) & (np.abs(G - B) < 45)
    if prev_lum is not None:
        m |= (lum - prev_lum[y0:y1, x0:x1]) > dthr
    return maximum_filter(m, size=2 * grow + 1)


def deglow_clean(fr, region, lo=120, prev_lum=None, dthr=30, grow=4):
    """Remove EN text while PRESERVING the real background: invert the
    measured glow (observed = true * (1 - g)) to recover halo detail, then
    inpaint only the thin stroke cores (+ delta-detected fading strokes).
    Replaces the old grow-14 fill that smudged photo/card backgrounds."""
    y0, y1, x0, x1 = region
    reg = fr[y0:y1, x0:x1].astype(np.float64)
    lum = reg @ np.array([0.299, 0.587, 0.114])
    R, G, B = reg[..., 0], reg[..., 1], reg[..., 2]
    neutral = (np.abs(R - G) < 45) & (np.abs(G - B) < 45)
    alpha = np.clip((lum - lo) / 90, 0, 1) * neutral
    g = np.clip(gaussian_filter(alpha, GLOW_SIGMA) * GLOW_GAIN, 0, 1) * GLOW_ALPHA
    rec = reg / np.maximum(1 - g[..., None], 0.30)
    fr[y0:y1, x0:x1] = np.clip(rec, 0, 255).astype(np.uint8)
    core = maximum_filter(alpha > 0.10, size=2 * (grow + 2) + 1) | (g > 0.55)
    if prev_lum is not None:
        d = lum - prev_lum[y0:y1, x0:x1]
        core |= maximum_filter(d > dthr, size=2 * grow + 1)
    fill_region(fr, region, core)


def fill_region(fr, region, mask):
    y0, y1, x0, x1 = region
    out = fr[y0:y1, x0:x1].astype(np.float32)
    remaining = mask.copy()
    for sigma in (3, 7, 15, 31):
        if not remaining.any():
            break
        w = (~remaining).astype(np.float32)
        bw = gaussian_filter(w, sigma)
        ok = remaining & (bw > 0.05)
        if ok.any():
            for c in range(3):
                fc = gaussian_filter(out[..., c] * w, sigma) / np.maximum(bw, 1e-4)
                out[..., c][ok] = fc[ok]
            remaining &= ~ok
    fr[y0:y1, x0:x1] = np.clip(out, 0, 255).astype(np.uint8)


def box_blur_y(rgba, length):
    if length < 2:
        return rgba
    pad = length
    p = np.pad(rgba, ((pad, pad), (0, 0), (0, 0)))
    c = np.cumsum(p, axis=0)
    return (c[length:, :, :] - c[:-length, :, :])[:rgba.shape[0], :, :] / length


def paste(out, img, x, y, alpha_col=None):
    a = (img if isinstance(img, np.ndarray)
         else np.asarray(img, np.float32) / 255.0)
    ph, pw = a.shape[:2]
    y0, x0 = max(0, y), max(0, x)
    y1, x1 = min(H, y + ph), min(W, x + pw)
    if y1 <= y0 or x1 <= x0:
        return
    p = a[y0 - y:y1 - y, x0 - x:x1 - x]
    al = p[..., 3:4]
    if alpha_col is not None:
        al = al * alpha_col[None, x0:x1, None]
    out[y0:y1, x0:x1] = p[..., :3] * al * 255.0 + out[y0:y1, x0:x1] * (1 - al)


def total_chars(lines):
    return sum(sum(len(t) for t, _ in segs) + 1 for segs in lines) - 1


def load_plates():
    """Cached temporally-coherent clean backgrounds (build_plates.py)."""
    d = os.path.join(ROOT, "plates", "wolf")
    meta = os.path.join(d, "meta.json")
    if not os.path.exists(meta):
        return None
    import json
    m = json.load(open(meta))
    return {"regions": m["regions"],
            **{n: np.load(os.path.join(d, f"{n}.npy"), mmap_mode="r")
               for n in m["regions"]}}


def process(fr, f, layers, bfonts, prev_lum, plates=None):
    badge, bpad = layers["badge"]
    menu_img, mpad = layers["menu"]
    # ---- badge/menu: no glow in the master, uniform surroundings (small masks)
    m = stroke_mask(fr, BADGE3["zone"], grow=5)
    fill_region(fr, BADGE3["zone"], m)
    m = stroke_mask(fr, MENU["zone"], grow=6)
    fill_region(fr, MENU["zone"], m)
    top = interp(TITLE_TOP, f)
    sc = interp(TITLE_SCALE, f)
    if plates is not None:
        # temporally-coherent clean plate for title band + bullet zones
        for n, (y0, y1, x0, x1) in plates["regions"].items():
            fr[y0:y1, x0:x1] = plates[n][f]
    else:
        tz = (max(0, int(top) - (120 if f < 30 else 45)),
              min(H, int(top + 270 * sc) + 60),
              TITLE_ZONE_X[0], TITLE_ZONE_X[1])
        # delta vs the cleaned frame ~8 frames back catches slow letter fade-ins
        old_lum = prev_lum[0]
        tthr = 70 if f < 20 else (100 if f < 35 else 150)
        deglow_clean(fr, tz, lo=tthr - 20, prev_lum=old_lum)
        for zone, start in zip(B_ZONES, B_CLEAN_FROM):
            if f >= start:
                deglow_clean(fr, zone, lo=120, prev_lum=old_lum)
    prev_lum.append((0.299 * fr[..., 0] + 0.587 * fr[..., 1]
                     + 0.114 * fr[..., 2]).astype(np.float32))
    # ---- NL overlays
    out = fr.astype(np.float32)
    paste(out, badge, BADGE3["left"] - bpad, BADGE3["top"] - bpad)
    paste(out, menu_img, MENU["left"] - mpad, MENU["top"] - mpad)
    # title: native centered block, native final block, downscale-only in between
    if sc >= TCENT_SCALE - 0.003:
        blk, pd = layers["tcent"]
    elif sc <= 1.005:
        blk, pd = layers["tfinal"]
    else:
        base, bp = layers["tcent"]
        rs = sc / TCENT_SCALE
        blk = base.resize((int(base.width * rs), int(base.height * rs)),
                          Image.LANCZOS)
        pd = bp * rs
    acol = None
    if f < WIPE_F1:
        front = WIPE_X0 + (WIPE_X1 - WIPE_X0) * max(0.0, (f - WIPE_F0)) / (WIPE_F1 - WIPE_F0)
        xs = np.arange(W, dtype=np.float32)
        acol = np.clip((front - xs) / WIPE_SOFT, 0, 1)
    # micro motion blur while moving fast — master shows a ~2px ramp at peak
    vel = abs(interp(TITLE_TOP, f + 1) - interp(TITLE_TOP, f - 1)) / 2
    ty = int(round(top - pd))
    if vel >= 25:
        L = max(2, int(round(vel / 30)))
        arr = np.asarray(blk, np.float32) / 255.0
        arr = np.pad(arr, ((L, L), (0, 0), (0, 0)))
        arr[..., :3] *= arr[..., 3:4]
        arr = box_blur_y(arr, L)
        al = arr[..., 3:4]
        arr = np.concatenate([np.divide(arr[..., :3], np.maximum(al, 1e-4)), al],
                             axis=-1)
        paste(out, arr, int(TITLE_CX - blk.width / 2), ty - L, acol)
    else:
        paste(out, blk, int(TITLE_CX - blk.width / 2), ty, acol)
    # bullets typewriter
    for (btop, lines, t0, t1), fonts in zip(BULLETS, bfonts):
        if f < t0:
            continue
        tot = total_chars(lines)
        n = tot if f >= t1 else max(0, int(round(tot * (f - t0) / (t1 - t0))))
        if n <= 0:
            continue
        img, ppad = render_block(lines, fonts, BULL_CAP, BULL_PITCH,
                                 None if n >= tot else n, width=1100)
        paste(out, img, BULL_X - ppad, btop - ppad)
    fr[...] = np.clip(out, 0, 255).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--range", type=int, nargs=2, default=None)
    args = ap.parse_args()
    layers = build_static_layers()
    bfonts = [seg_fonts(BULL_CAP) for _ in BULLETS]
    plates = load_plates()
    print("plates:", "loaded" if plates else "NOT FOUND (per-frame fallback)",
          flush=True)
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", VID, "-f", "rawvideo",
                            "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    enc = None
    if args.range is None:
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        enc = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt",
             "rgb24", "-s", f"{W}x{H}", "-r", "25", "-i", "-", "-i", VID,
             "-map", "0:v", "-map", "1:a?", "-c:v", "libx264", "-crf", "14",
             "-preset", "slow",
             "-x264-params", "aq-mode=3:aq-strength=1.0",
             "-pix_fmt", "yuv420p", "-colorspace", "bt709",
             "-color_primaries", "bt709", "-color_trc", "bt709",
             "-c:a", "copy", OUT], stdin=subprocess.PIPE)
    nb, f = W * H * 3, 0
    prev_lum = None
    while True:
        buf = dec.stdout.read(nb)
        if len(buf) < nb:
            break
        fr = np.frombuffer(buf, np.uint8).reshape(H, W, 3).copy()
        if prev_lum is None:
            from collections import deque
            prev_lum = deque([(0.299 * fr[..., 0] + 0.587 * fr[..., 1]
                               + 0.114 * fr[..., 2]).astype(np.float32)],
                             maxlen=8)
        lo = args.range[0] if args.range else 0
        hi = args.range[1] if args.range else 10 ** 9
        if enc is not None or lo - 8 <= f <= hi:
            process(fr, f, layers, bfonts, prev_lum, plates)
        if enc is None:
            if lo <= f <= hi:
                p = os.path.join(os.environ.get("SCRATCH", "."), f"wolf_nl_f{f}.png")
                Image.fromarray(fr).save(p)
                print("saved:", p, flush=True)
            if f == hi:
                dec.kill()
                return
        else:
            enc.stdin.write(fr.tobytes())
            if f % 50 == 0:
                print("frame", f, flush=True)
        f += 1
    dec.stdout.close(); dec.wait()
    if enc:
        enc.stdin.close(); enc.wait()
        print('{"ok": %s, "frames": %d}' % (str(enc.returncode == 0).lower(), f))


if __name__ == "__main__":
    sys.exit(main())
