"""Localize EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4 to Dutch.

Pipeline: per frame -> detect text strokes (title + body regions) -> normalized-
convolution inpaint -> composite re-set Dutch text with the measured animation
(per-line alpha fade-in, slide-left + motion-blur exit). Header product names,
icon, background and audio are untouched.

Usage:
  python render_champion_nl.py --preview 200      # single-frame PNG to scratch
  python render_champion_nl.py                    # full render
"""
import argparse, json, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter, maximum_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VID = os.path.join(os.path.dirname(ROOT), "wolf-match-it-up", "assets-video",
                   "EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4")
def out_path(lang):
    # named after the client's .aep project convention + language suffix
    return os.path.join(
        ROOT, "output",
        "CH_AMF_2026_Product Display_Motion graphics_E-PULSE MULTI E-ATF "
        f"FLUID_{lang.upper()}.mp4")
TIMING = os.path.join(os.environ.get("SCRATCH", ""), "timing.json")
FONT = "C:/Windows/Fonts/bahnschrift.ttf"
W, H = 1920, 1706
PURPLE = (116, 80, 156)
WHITE = (255, 255, 255)

NL = None  # set by load_lang() in main


BODY_BUDGET = 1178   # EN body ink spans x252..1429 -> usable line width


def balance_lines(words, font, budget_px, n_lines):
    """Formatted-text-box behaviour: split words into n_lines, every line
    within budget, lines filled as evenly-full as possible (no ragged gaps)."""
    from itertools import combinations
    probe = ImageDraw.Draw(Image.new("RGBA", (4, 4)))

    def wpx(ws):
        return probe.textlength(" ".join(ws), font=font) / 2   # font is at 2x

    best, bestcost = None, None
    for breaks in combinations(range(1, len(words)), n_lines - 1):
        bs = (0,) + breaks + (len(words),)
        lines = [words[a:b] for a, b in zip(bs, bs[1:])]
        widths = [wpx(l) for l in lines]
        if max(widths) > budget_px:
            continue
        cost = sum((budget_px - w) ** 2 for w in widths[:-1])
        if bestcost is None or cost < bestcost:
            best, bestcost = lines, cost
    return best


def load_lang(lang):
    p = os.path.join(ROOT, "translations", f"{lang}.json")
    tr = json.load(open(p, encoding="utf-8"))["champion-epulse-12"]
    # body1 is the bold lead-in line; the rest reflows into 3 balanced lines
    words = " ".join(tr[k] for k in ("body2", "body3", "body4")).split()
    lines = balance_lines(words, font_for_cap(BODY_CAP * 2, 420), BODY_BUDGET, 3)
    if lines is None:                       # cannot fit 3 lines: keep as given
        lines = [tr["body2"].split(), tr["body3"].split(), tr["body4"].split()]
    return {"title": tr["title_kb"],
            "body": [(tr["body1"], 650)] + [(" ".join(l), 420) for l in lines]}
TITLE_POS = (150, 404)          # ink left/top
TITLE_CAP, TITLE_MAXW = 100, 1250
BODY_X, BODY_TOPS, BODY_CAP = 252, [570, 665, 759, 854], 54
TITLE_REGION = (378, 545, 118, 1408)     # y0,y1,x0,x1 (covers glow reach)
BODY_REGION = (533, 952, 218, 1470)
BODY_EXIT_REGION = (545, 940, 0, 1470)   # text slides left during exit
# original EN line ink extents (for low-threshold masking in transition windows)
EN_LINE_BOXES = [(560, 634, 240, 1420), (655, 729, 240, 905),
                 (749, 830, 240, 1440), (844, 925, 240, 1145)]
ENTER_END, EXIT_START, EXIT_GONE = 30, 436, 448

# measured shared slide-in path (template-correlation tracking, timing4):
# the whole body block drops in together; only the alphas are staggered.
DY = {13: -95, 14: -82, 15: -67, 16: -54, 17: -45, 18: -35, 19: -27,
      20: -20, 21: -14, 22: -10, 23: -6, 24: -3, 25: -1, 26: 0}
# measured exit slide-left offsets (template correlation), alpha fades f438->f447
DX = {435: 0, 436: 0, 437: -20, 438: -80, 439: -240, 440: -320, 441: -432,
      442: -516, 443: -588, 444: -660, 445: -704, 446: -748, 447: -784}
EXIT_BLUR = 1.0                          # blur length = factor * velocity

# soft left-to-right wipe fronts (absolute x per frame); lines 1-2 wipe while
# still invisible, lines 3-4 wipe visibly. Linear between keys, full after.
WIPE = {2: {14: 300, 15: 700, 16: 1050, 17: 1350, 18: 1500},
        3: {16: 260, 17: 300, 18: 640, 19: 1080, 20: 1300}}
WIPE_SOFT = 120.0


def wipe_front(line, f):
    tab = WIPE.get(line)
    if tab is None or f >= max(tab):
        return None                      # fully revealed
    if f <= min(tab):
        return tab[min(tab)]
    ks = sorted(tab)
    for a, b in zip(ks, ks[1:]):
        if a <= f <= b:
            return tab[a] + (f - a) / (b - a) * (tab[b] - tab[a])
    return None


def slide_dy(line, f):
    if f <= min(DY):
        return DY[min(DY)]
    if f >= max(DY):
        return 0.0
    return DY.get(f, 0.0)


def exit_dx(f):
    return DX.get(min(max(f, min(DX)), max(DX)))


def exit_vel(f):
    return abs(exit_dx(f + 1) - exit_dx(f - 1)) / 2.0


def exit_alpha(f):
    return min(1.0, max(0.0, (447 - f) / 9.0)) if f >= 438 else 1.0


def font_for_cap(cap, wght, wdth=90):
    lo, hi = 4, 400
    while hi - lo > 1:
        mid = (lo + hi) // 2
        f = ImageFont.truetype(FONT, mid)
        f.set_variation_by_axes([wght, wdth])
        bb = f.getbbox("H")
        (lo, hi) = (mid, hi) if bb[3] - bb[1] <= cap else (lo, mid)
    f = ImageFont.truetype(FONT, lo)
    f.set_variation_by_axes([wght, wdth])
    return f


GLOW_SIGMA, GLOW_GAIN, GLOW_ALPHA = 8.0, 2.2, 0.72
# Measured on the EN master: title glyphs carry a ~2.0px AA ramp, body ~1.0px.
# LANCZOS-downscaled glyphs measure ~0.7px and stair-step when players scale
# the video — soften each element to its master-measured ramp.
TITLE_SOFT, BODY_SOFT = 1.25, 0.65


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


def render_text(text, cap, wght, color, shear=0.0, max_w=None, soften=0.0):
    """RGBA layer of the text's ink, cropped to ink bbox. 2x supersampled."""
    f = font_for_cap(cap * 2, wght)
    for _ in range(3):
        pad = 200
        bb = f.getbbox(text)
        cw, ch = bb[2] - bb[0] + 2 * pad, bb[3] - bb[1] + 2 * pad
        img = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        ImageDraw.Draw(img).text((pad - bb[0], pad - bb[1]), text, font=f,
                                 fill=color + (255,))
        if shear:
            img = img.transform((cw + int(shear * ch), ch), Image.AFFINE,
                                (1, shear, -shear * ch, 0, 1, 0),
                                resample=Image.BICUBIC)
        ink = img.getbbox()
        img = img.crop(ink)
        if max_w and img.width > max_w * 2:
            newcap = int(cap * max_w * 2 / img.width) - 1
            f = font_for_cap(newcap * 2, wght)
            continue
        return soften_edges(img.resize(
            (max(1, img.width // 2), max(1, img.height // 2)), Image.LANCZOS),
            soften)
    return soften_edges(img.resize(
        (max(1, img.width // 2), max(1, img.height // 2)), Image.LANCZOS),
        soften)


def add_glow(img):
    """Bake the measured soft dark glow behind a text layer. Returns (img, pad)."""
    pad = int(3 * GLOW_SIGMA)
    a = np.zeros((img.height + 2 * pad, img.width + 2 * pad), np.float32)
    a[pad:-pad, pad:-pad] = np.asarray(img, np.float32)[..., 3] / 255.0
    g = np.clip(gaussian_filter(a, GLOW_SIGMA) * GLOW_GAIN, 0, 1) * GLOW_ALPHA
    out = np.zeros((a.shape[0], a.shape[1], 4), np.float32)
    out[..., 3] = g                                   # black glow
    fg = np.zeros_like(out)
    fg[pad:-pad, pad:-pad] = np.asarray(img, np.float32) / 255.0
    fa = fg[..., 3:4]
    out[..., :3] = out[..., :3] * (1 - fa) + fg[..., :3] * fa
    out[..., 3] = out[..., 3] * (1 - fa[..., 0]) + fa[..., 0]
    return Image.fromarray((out * 255).astype(np.uint8)), pad


def build_layers():
    title = render_text(NL["title"], TITLE_CAP, 300, PURPLE, shear=0.20,
                        max_w=TITLE_MAXW, soften=TITLE_SOFT)
    title, tpad = add_glow(title)
    body = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    lines = []
    for (text, wght), top in zip(NL["body"], BODY_TOPS):
        li = render_text(text, BODY_CAP, wght, WHITE, soften=BODY_SOFT)
        li, lpad = add_glow(li)
        # anchor by cap-top: accents (Ó, Ё) extend ink above the caps
        f = font_for_cap(BODY_CAP * 2, wght)
        delta = max(0, (f.getbbox("H")[1] - f.getbbox(text)[1]) // 2)
        x, y = BODY_X - lpad, top - delta - lpad
        lines.append((np.asarray(li, np.float32) / 255.0, x, y))
        body.paste(li, (x, y), li)
    tcanvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    tcanvas.paste(title, (TITLE_POS[0] - tpad, TITLE_POS[1] - tpad), title)
    return (np.asarray(tcanvas, np.float32) / 255.0,
            lines, np.asarray(body, np.float32) / 255.0)


def blend_patch(out, patch, x, y, alpha, front=None):
    ph, pw = patch.shape[:2]
    y0, x0 = max(0, y), max(0, x)
    y1, x1 = min(H, y + ph), min(W, x + pw)
    if y1 <= y0 or x1 <= x0:
        return
    p = patch[y0 - y:y1 - y, x0 - x:x1 - x]
    a = p[..., 3:4] * alpha
    if front is not None:
        xs = np.arange(x0, x1, dtype=np.float32)
        ramp = np.clip((front - xs) / WIPE_SOFT, 0, 1)[None, :, None]
        a = a * ramp
    out[y0:y1, x0:x1] = p[..., :3] * a * 255.0 + out[y0:y1, x0:x1] * (1 - a)


def alpha_curves():
    d = json.load(open(os.path.join(os.path.dirname(TIMING), "timing2.json")))
    return [np.asarray(c, np.float64) for c in d["alpha"]]


def stroke_mask(fr, region, thr, purple=False, grow=5, growx=None):
    y0, y1, x0, x1 = region
    r = fr[y0:y1, x0:x1].astype(np.int16)
    R, G, B = r[..., 0], r[..., 1], r[..., 2]
    lum = 0.299 * R + 0.587 * G + 0.114 * B
    if purple:
        m = (R > 55) & (B > 95) & (B > R) & (R > G + 15) & (B > G + 35)
    else:
        m = (lum > thr) & (np.abs(R - G) < 45) & (np.abs(G - B) < 45)
    size = (2 * grow + 1, 2 * (growx or grow) + 1)
    return maximum_filter(m, size=size)


def soft_alpha_purple(reg):
    """Continuous 0..1 coverage of the purple title strokes."""
    R, G, B = reg[..., 0], reg[..., 1], reg[..., 2]
    return np.clip((B - G - 15) / 55, 0, 1) * np.clip((R - G) / 30, 0, 1)


def soft_alpha_white(reg):
    """Continuous 0..1 coverage of white body strokes."""
    lum = reg @ np.array([0.299, 0.587, 0.114])
    R, G, B = reg[..., 0], reg[..., 1], reg[..., 2]
    neutral = (np.abs(R - G) < 45) & (np.abs(G - B) < 45)
    return np.clip((lum - 110) / 90, 0, 1) * neutral


def deglow_clean(fr, region, alpha, extra_core=None, grow=4, growx=None):
    """Remove EN text while PRESERVING the real background: invert the
    measured glow (observed = true * (1 - g)) to recover detail in the halo,
    then inpaint only the thin stroke cores. Replaces the old wide-dilation
    fill that smudged the moving background around titles."""
    y0, y1, x0, x1 = region
    reg = fr[y0:y1, x0:x1].astype(np.float64)
    g = np.clip(gaussian_filter(alpha, GLOW_SIGMA) * GLOW_GAIN, 0, 1) * GLOW_ALPHA
    rec = reg / np.maximum(1 - g[..., None], 0.30)
    fr[y0:y1, x0:x1] = np.clip(rec, 0, 255).astype(np.uint8)
    size = (2 * grow + 1, 2 * (growx or grow) + 1)
    core = maximum_filter(alpha > 0.10, size=(size[0] + 4, size[1] + 4)) | (g > 0.55)
    if extra_core is not None:
        core |= extra_core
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


def over(bg, fg, alpha=1.0):
    a = fg[..., 3:4] * alpha
    bg[...] = fg[..., :3] * a * 255.0 + bg * (1 - a)


def box_blur_x(rgba, length):
    if length < 2:
        return rgba
    pad = length
    p = np.pad(rgba, ((0, 0), (pad, pad), (0, 0)))
    c = np.cumsum(p, axis=1)
    return (c[:, length:, :] - c[:, :-length, :])[:, :rgba.shape[1], :] / length


def exit_layer(body, f):
    dx = int(exit_dx(f))
    L = max(1, int(EXIT_BLUR * exit_vel(f)))
    sh = np.zeros_like(body)
    if -dx < W:
        sh[:, : W + dx if dx < 0 else W] = body[:, -dx:] if dx < 0 else body
    pre = sh.copy()
    pre[..., :3] *= pre[..., 3:4]
    pre = box_blur_x(pre, L)
    a = pre[..., 3:4] * exit_alpha(f)
    rgb = np.divide(pre[..., :3], np.maximum(pre[..., 3:4], 1e-4))
    return np.concatenate([rgb, a], axis=-1)


def frame_lum(fr):
    return (0.299 * fr[..., 0] + 0.587 * fr[..., 1]
            + 0.114 * fr[..., 2]).astype(np.float32)


def delta_mask(fr, prev_lum, region, grow=6, growx=None, thr=9.0):
    """Text = brighter than the previous CLEANED frame (bg drifts slowly)."""
    y0, y1, x0, x1 = region
    d = frame_lum(fr[y0:y1, x0:x1]) - prev_lum[y0:y1, x0:x1]
    m = d > thr
    size = (2 * grow + 1, 2 * (growx or grow) + 1)
    return maximum_filter(m, size=size)


def load_plates():
    """Cached temporally-coherent clean backgrounds (build_plates.py)."""
    d = os.path.join(ROOT, "plates", "champion")
    meta = os.path.join(d, "meta.json")
    if not os.path.exists(meta):
        return None
    m = json.load(open(meta))
    return {"regions": m["regions"],
            **{n: np.load(os.path.join(d, f"{n}.npy"), mmap_mode="r")
               for n in m["regions"]}}


def process(fr, f, title_l, line_ls, body_l, curves, prev_lum, plates=None):
    if plates is not None:
        # temporally-coherent clean plate: real background under/around EN text
        for n, (y0, y1, x0, x1) in plates["regions"].items():
            fr[y0:y1, x0:x1] = plates[n][f]
        prev_lum[...] = frame_lum(fr)
        out = fr.astype(np.float32)
        over(out, title_l)
        if f < ENTER_END:
            for i, ((patch, x, top), cv) in enumerate(zip(line_ls, curves)):
                a = float(cv[f]) if f < len(cv) else 1.0
                if a > 0.005:
                    blend_patch(out, patch, x, int(round(top + slide_dy(i, f))), a,
                                front=wipe_front(i, f))
        elif f < EXIT_START:
            over(out, body_l)
        elif f < EXIT_GONE:
            over(out, exit_layer(body_l, f))
        fr[...] = np.clip(out, 0, 255).astype(np.uint8)
        return
    # --- fallback (no plates): de-glow + core-only inpaint
    alpha_t = soft_alpha_purple(
        fr[TITLE_REGION[0]:TITLE_REGION[1],
           TITLE_REGION[2]:TITLE_REGION[3]].astype(np.float64))
    deglow_clean(fr, TITLE_REGION, alpha_t)
    if f < ENTER_END:
        # dim fading text: delta vs previous cleaned frame, inside sliding boxes
        for i, box in enumerate(EN_LINE_BOXES):
            dy = int(round(slide_dy(i, f)))
            b = (max(0, box[0] + dy - 28), min(H, box[1] + dy + 28),
                 max(0, box[2] - 24), min(W, box[3] + 24))
            aw = soft_alpha_white(fr[b[0]:b[1], b[2]:b[3]].astype(np.float64))
            dm = delta_mask(fr, prev_lum, b, grow=4)
            deglow_clean(fr, b, aw, extra_core=dm, grow=4)
    elif EXIT_START - 6 <= f < EXIT_GONE + 4:
        dx, L = exit_dx(f), EXIT_BLUR * exit_vel(f)
        for box in EN_LINE_BOXES:
            x0 = max(0, int(box[2] + dx - L - 50))
            x1 = min(W, int(box[3] + dx + L + 50))
            if x1 <= x0:
                continue
            b = (box[0] - 28, box[1] + 28, x0, x1)
            aw = soft_alpha_white(fr[b[0]:b[1], b[2]:b[3]].astype(np.float64))
            dm = delta_mask(fr, prev_lum, b, grow=4, growx=12)
            deglow_clean(fr, b, aw, extra_core=dm, grow=4, growx=12)
    else:
        aw = soft_alpha_white(
            fr[BODY_REGION[0]:BODY_REGION[1],
               BODY_REGION[2]:BODY_REGION[3]].astype(np.float64))
        deglow_clean(fr, BODY_REGION, aw)
    prev_lum[...] = frame_lum(fr)        # cleaned, before overlay
    # --- dutch text
    out = fr.astype(np.float32)
    over(out, title_l)
    if f < ENTER_END:
        for i, ((patch, x, top), cv) in enumerate(zip(line_ls, curves)):
            a = float(cv[f]) if f < len(cv) else 1.0
            if a > 0.005:
                blend_patch(out, patch, x, int(round(top + slide_dy(i, f))), a,
                            front=wipe_front(i, f))
    elif f < EXIT_START:
        over(out, body_l)
    elif f < EXIT_GONE:
        over(out, exit_layer(body_l, f))
    fr[...] = np.clip(out, 0, 255).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--lang", default="nl", help="translations/<lang>.json")
    ap.add_argument("--preview", type=int, default=None)
    ap.add_argument("--range", type=int, nargs=2, default=None,
                    help="dump processed frames A..B as PNGs, no encode")
    args = ap.parse_args()
    if args.range:
        args.preview = None
    global NL
    NL = load_lang(args.lang)
    title_l, line_ls, body_l = build_layers()
    curves = alpha_curves()
    plates = load_plates()
    print("plates:", "loaded" if plates else "NOT FOUND (per-frame fallback)",
          flush=True)
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", VID, "-f", "rawvideo",
                            "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    enc = None
    OUT = out_path(args.lang)
    if args.preview is None and args.range is None:
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        enc = subprocess.Popen(
            ["ffmpeg", "-v", "error", "-y",
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "25",
             "-i", "-", "-i", VID, "-map", "0:v", "-map", "1:a?",
             "-c:v", "libx264", "-crf", "14", "-preset", "slow",
             # aq-mode 3 biases bits into dark areas: kills the macroblock
             # "tiles" around titles when the background moves
             "-x264-params", "aq-mode=3:aq-strength=1.0",
             "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries",
             "bt709", "-color_trc", "bt709", "-c:a", "copy", OUT],
            stdin=subprocess.PIPE)
    nbytes, f = W * H * 3, 0
    prev_lum = None
    while True:
        buf = dec.stdout.read(nbytes)
        if len(buf) < nbytes:
            break
        fr = np.frombuffer(buf, np.uint8).reshape(H, W, 3).copy()
        if prev_lum is None:
            prev_lum = frame_lum(fr)
        lo = (args.range[0] if args.range else
              (args.preview if args.preview is not None else 0))
        hi = (args.range[1] if args.range else
              (args.preview if args.preview is not None else 10 ** 9))
        if enc is not None or lo - 10 <= f <= hi:
            process(fr, f, title_l, line_ls, body_l, curves, prev_lum, plates)
        if enc is None:
            if lo <= f <= hi:
                p = os.path.join(os.environ.get("SCRATCH", "."),
                                 f"nl_preview_f{f}.png")
                Image.fromarray(fr).save(p)
                print("saved:", p, flush=True)
            if f == hi:
                dec.kill()
                return
        else:
            enc.stdin.write(fr.tobytes())
        f += 1
        if f % 100 == 0:
            print(f"frame {f}", flush=True)
    dec.stdout.close(); dec.wait()
    if enc:
        enc.stdin.close(); enc.wait()
        print(json.dumps({"ok": enc.returncode == 0, "frames": f, "out": OUT}))


if __name__ == "__main__":
    sys.exit(main())
