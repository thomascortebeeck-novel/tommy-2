"""Build temporally-coherent clean background plates for the master videos.

Approach (classical implementation of the flow-guided propagation principle
used by video-inpainting research such as ProPainter): the EN text is static
while the background CONTENT moves behind it, so pixels occluded at frame f
are visible in nearby frames. Every masked (text-core) pixel is borrowed from
the nearest frame where it is exposed, after tile-wise alignment and a
brightness gate; only never-exposed pixels fall back to spatial fill (which is
invisible there in practice: unexposed = locally static = fill matches).

Runs ONCE per master; every language render then composites over the cached
plate.  Usage:  python build_plates.py champion|wolf
"""
import json, os, subprocess, sys
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(os.path.dirname(ROOT), "wolf-match-it-up", "assets-video")
PLATES = os.path.join(ROOT, "plates")
LUMW = np.array([0.299, 0.587, 0.114], np.float32)

CONF = {
    "champion": {
        "video": os.path.join(SRC, "EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4"),
        "size": (1920, 1706),
        "glow": (8.0, 2.2, 0.72),
        # name: (y0,y1,x0,x1, kind, max_delta, ref_frame_or_None)
        "regions": {
            "title": (378, 545, 118, 1408, "purple", 70, None),
            "body": (465, 980, 0, 1470, "white", 70, None),
        },
    },
    "wolf": {
        "video": os.path.join(SRC, "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_1.mp4"),
        "size": (2160, 3840),
        "glow": (9.0, 2.2, 0.40),
        "regions": {
            "title": (650, 1660, 530, 1650, "white", 40, None),
            "b1": (1548, 2038, 722, 1742, "white", 40, 102),
            "b2": (2096, 2368, 722, 1742, "white", 40, 117),
            "b3": (2431, 2792, 722, 1742, "white", 40, 137),
        },
    },
}


# Wolf title trajectory (measured, from render_wolf_nl.py) — the title-region
# plate may only mask INSIDE the band the title actually occupies per frame;
# outside it sit keep-elements (API diagram) that must never be treated as text.
W_TOP = [(0, 1328), (93, 1323), (94, 1323), (95, 1310), (96, 1276), (97, 1224),
         (98, 1161), (99, 1090), (100, 1016), (101, 945), (102, 882), (103, 830),
         (104, 796), (105, 783), (276, 774)]
W_SC = [(0, 1.205), (94, 1.206), (97, 1.169), (100, 1.088), (103, 1.017),
        (105, 1.0), (276, 1.0)]


def interp(table, f):
    ks = [k for k, _ in table]
    if f <= ks[0]:
        return table[0][1]
    if f >= ks[-1]:
        return table[-1][1]
    for (a, va), (b, vb) in zip(table, table[1:]):
        if a <= f <= b:
            return va + (f - a) / (b - a) * (vb - va)


def wolf_title_band(f, y0, h):
    top = interp(W_TOP, f)
    sc = interp(W_SC, f)
    a = max(0, int(top - (120 if f < 30 else 45)) - y0)
    b = min(h, int(top + 270 * sc + 60) - y0)
    return a, b


def soft_alpha(reg, kind):
    R, G, B = reg[..., 0], reg[..., 1], reg[..., 2]
    if kind == "purple":
        return np.clip((B - G - 15) / 55, 0, 1) * np.clip((R - G) / 30, 0, 1)
    lum = reg @ LUMW
    neutral = (np.abs(R - G) < 45) & (np.abs(G - B) < 45)
    return np.clip((lum - 100) / 90, 0, 1) * neutral


def fill_spatial(out, mask):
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
    return out


def tile_shift(a, b, valid):
    """Per-tile translation (dy,dx) aligning donor b -> target a."""
    h, w = a.shape
    ny, nx = max(1, round(h / 170)), max(1, round(w / 170))
    shifts = np.zeros((ny, nx, 2), np.float32)
    for iy in range(ny):
        for ix in range(nx):
            ys = slice(iy * h // ny, (iy + 1) * h // ny)
            xs = slice(ix * w // nx, (ix + 1) * w // nx)
            ta = a[ys, xs].astype(np.float32)
            tb = b[ys, xs].astype(np.float32)
            tv = valid[ys, xs]
            if tv.mean() < 0.25 or ta[tv].std() < 0.5:
                continue
            m = tv.astype(np.float32)
            fa = np.fft.rfft2((ta - ta[tv].mean()) * m)
            fb = np.fft.rfft2((tb - tb[tv].mean()) * m)
            r = fa * np.conj(fb)
            r /= np.maximum(np.abs(r), 1e-9)
            c = np.fft.irfft2(r, s=ta.shape)
            py, px = np.unravel_index(np.argmax(c), c.shape)
            dy = py if py <= ta.shape[0] // 2 else py - ta.shape[0]
            dx = px if px <= ta.shape[1] // 2 else px - ta.shape[1]
            if abs(dy) <= 30 and abs(dx) <= 30:
                shifts[iy, ix] = (dy, dx)
    return shifts


def donor_pass(plate_i, hole, C, M, LOW, i, j, tgt_low, scale_gate=False):
    """Try donor frame j for remaining holes of frame i (in-place).
    Donors are RESCALED to the target's low-frequency lighting (the background
    ramps brightness), and each tile must pass a texture-correlation check on
    the valid overlap so misaligned content is rejected, not pasted."""
    donor_ok = ~M[j]
    valid = donor_ok & ~M[i]
    sh = tile_shift(LOW[i], LOW[j], valid)
    h, w = hole.shape
    ny, nx = sh.shape[:2]
    Cj = np.asarray(C[j], np.float32)
    dlow_full = np.asarray(LOW[j], np.float32)
    tlum = np.asarray(LOW[i], np.float32)
    for iy in range(ny):
        for ix in range(nx):
            ys = slice(iy * h // ny, (iy + 1) * h // ny)
            xs = slice(ix * w // nx, (ix + 1) * w // nx)
            th = hole[ys, xs]
            if not th.any():
                continue
            dy, dx = int(round(sh[iy, ix, 0])), int(round(sh[iy, ix, 1]))
            dsrc = np.roll(np.roll(Cj, dy, axis=0), dx, axis=1)[ys, xs]
            dok = np.roll(np.roll(donor_ok, dy, axis=0), dx, axis=1)[ys, xs]
            dlow = np.roll(np.roll(dlow_full, dy, axis=0), dx, axis=1)[ys, xs]
            tl = tgt_low[ys, xs]
            # lighting transfer instead of rejection
            s = np.clip((tl + 4) / (dlow + 4), 0.55, 1.9)
            dsrc = dsrc * s[..., None]
            # texture agreement on the valid overlap (reject misalignment)
            tv = valid[ys, xs] & dok
            if not scale_gate:
                if tv.sum() < 120:
                    continue
                da = (dsrc @ LUMW) - dlow * s
                ta = np.asarray(C[i], np.float32)[ys, xs] @ LUMW - tl
                va, vb = ta[tv], da[tv]
                if va.std() > 0.4 and vb.std() > 0.4:
                    if np.corrcoef(va, vb)[0, 1] < 0.30:
                        continue
            take = th & dok & (np.abs(dlow * s - tl) < 20)
            if take.any():
                blk = plate_i[ys, xs]
                blk[take] = dsrc[take]
                plate_i[ys, xs] = blk
                hole[ys, xs] = th & ~take
    return plate_i, hole


def build(master):
    cfg = CONF[master]
    W, H = cfg["size"]
    GS, GG, GA = cfg["glow"]
    outdir = os.path.join(PLATES, master)
    os.makedirs(outdir, exist_ok=True)
    names = list(cfg["regions"])

    # probe frame count
    p = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams",
                        "v", "-show_entries", "stream=nb_read_packets", "-of", "csv=p=0",
                        cfg["video"]], capture_output=True, text=True)
    N = int(p.stdout.strip())

    mm = {}
    for n in names:
        y0, y1, x0, x1 = cfg["regions"][n][:4]
        h, w = y1 - y0, x1 - x0
        mm[n] = {
            "C": np.lib.format.open_memmap(os.path.join(outdir, f"_{n}_crop.npy"),
                                           mode="w+", dtype=np.uint8, shape=(N, h, w, 3)),
            "M": np.lib.format.open_memmap(os.path.join(outdir, f"_{n}_core.npy"),
                                           mode="w+", dtype=bool, shape=(N, h, w)),
            "LOW": np.lib.format.open_memmap(os.path.join(outdir, f"_{n}_low.npy"),
                                             mode="w+", dtype=np.float16, shape=(N, h, w)),
        }

    # ---- pass A: decode once; de-glow; crops+cores+lowfreq to memmaps
    prev_pl = {}
    dec = subprocess.Popen(["ffmpeg", "-v", "error", "-i", cfg["video"], "-f",
                            "rawvideo", "-pix_fmt", "rgb24", "-"],
                           stdout=subprocess.PIPE)
    nb, f = W * H * 3, 0
    while True:
        buf = dec.stdout.read(nb)
        if len(buf) < nb:
            break
        fr = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        for n in names:
            y0, y1, x0, x1, kind, _, _ = cfg["regions"][n]
            reg = fr[y0:y1, x0:x1].astype(np.float32)
            alpha = soft_alpha(reg, kind)
            g = np.clip(gaussian_filter(alpha, GS) * GG, 0, 1) * GA
            reg = reg / np.maximum(1 - g[..., None], 0.30)
            core = maximum_filter(alpha > 0.10, size=13) | (g > 0.55)
            lum = reg @ LUMW
            if n in prev_pl:
                core |= maximum_filter(lum - prev_pl[n] > 12, size=9)
            if master == "wolf" and n == "title":
                a, b = wolf_title_band(f, y0, y1 - y0)
                core[:a] = False
                core[b:] = False
            regc = np.clip(reg, 0, 255)
            mm[n]["C"][f] = regc.astype(np.uint8)
            mm[n]["M"][f] = core
            mm[n]["LOW"][f] = gaussian_filter(lum, 6).astype(np.float16)
            prov = fill_spatial(regc.copy(), core)
            prev_pl[n] = prov @ LUMW
        f += 1
        if f % 100 == 0:
            print(f"passA {f}/{N}", flush=True)
    dec.stdout.close(); dec.wait()
    print(f"passA done ({f} frames)")

    # ---- pass B: temporal donors nearest-first, then spatial fallback
    for n in names:
        y0, y1, x0, x1, kind, maxd, ref = cfg["regions"][n]
        C, M, LOW = mm[n]["C"], mm[n]["M"], mm[n]["LOW"]
        h, w = y1 - y0, x1 - x0
        P = np.lib.format.open_memmap(os.path.join(outdir, f"{n}.npy"), mode="w+",
                                      dtype=np.uint8, shape=(N, h, w, 3))
        deltas = []
        d = 1
        while d <= maxd:
            deltas += [d, -d]
            d = int(np.ceil(d * 1.45))
        holes_total = spatial_total = 0
        for i in range(N):
            plate_i = np.asarray(C[i], np.float32)
            hole = np.asarray(M[i]).copy()
            holes_total += int(hole.sum())
            if hole.any():
                tgt_low = np.asarray(LOW[i], np.float32)
                for dd in deltas:
                    j = i + dd
                    if 0 <= j < N and hole.any() and not np.asarray(M[j]).all():
                        plate_i, hole = donor_pass(plate_i, hole, C, M, LOW, i, j,
                                                   tgt_low)
                if ref is not None and hole.any():
                    plate_i, hole = donor_pass(plate_i, hole, C, M, LOW, i, ref,
                                               tgt_low, scale_gate=True)
                if hole.any():
                    spatial_total += int(hole.sum())
                    plate_i = fill_spatial(plate_i, hole)
            P[i] = np.clip(plate_i, 0, 255).astype(np.uint8)
            if i % 100 == 0:
                print(f"passB {n} {i}/{N}", flush=True)
        cov = 100.0 * (1 - spatial_total / max(1, holes_total))
        print(f"region {n}: temporal donor coverage = {cov:.1f}% "
              f"({spatial_total} px spatial fallback)")
        P.flush()
    meta = {n: list(cfg["regions"][n][:4]) for n in names}
    json.dump({"regions": meta, "frames": N}, open(os.path.join(outdir, "meta.json"), "w"))
    # drop intermediates (close memmaps first — Windows locks open files)
    import gc
    for n in names:
        mm[n].clear()
    gc.collect()
    for n in names:
        for t in ("crop", "core", "low"):
            try:
                os.remove(os.path.join(outdir, f"_{n}_{t}.npy"))
            except OSError:
                pass
    print("plates written:", outdir)


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "champion")
