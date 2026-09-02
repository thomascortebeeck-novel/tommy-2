"""QC: compare NL render vs EN original.
- outside edited regions: frames must match within encode tolerance
- inside regions: report only (text differs by design)
- stream properties: duration, fps, audio codec
"""
import subprocess, numpy as np, json, os, sys

LANG = (sys.argv[1] if len(sys.argv) > 1 else "nl").upper()
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# QC_REF overrides the reference (e.g. an EN render from the CURRENT comp, so
# designer revisions between the published master and the current save don't
# read as our defects).
EN = os.environ.get("QC_REF") or os.path.join(
    os.path.dirname(ROOT), "wolf-match-it-up", "assets-video",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4")
NL = os.path.join(ROOT, "output",
                  "CH_AMF_2026_Product Display_Motion graphics_E-PULSE MULTI "
                  f"E-ATF FLUID_{LANG}.mp4")
W, H = 1920, 1706
# edited zones (title region, body incl. exit sweep) — everything else untouched.
# AE-route additions: body block reflows lower (box wrap), and the turbine disc
# is an interim proxy (real CH_icon-ev.ai pending from client) whose rotation
# phase differs from the master render — excluded until the vector arrives.
EDIT = [(360, 560, 100, 1560), (425, 1120, 0, 1560), (1080, 1530, 550, 1030)]
SAMPLES = [0, 10, 20, 100, 200, 300, 430, 440, 450, 457]


def frames(path, idxs):
    out = {}
    proc = subprocess.Popen(["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo",
                             "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    nb, f = W * H * 3, 0
    while True:
        buf = proc.stdout.read(nb)
        if len(buf) < nb:
            break
        if f in idxs:
            out[f] = np.frombuffer(buf, np.uint8).reshape(H, W, 3).astype(np.int16)
        f += 1
        if len(out) == len(idxs):
            break
    proc.kill()
    return out


en, nl = frames(EN, SAMPLES), frames(NL, SAMPLES)
mask_out = np.ones((H, W), bool)
for (y0, y1, x0, x1) in EDIT:
    mask_out[y0:y1, x0:x1] = False
ok = True
for f in SAMPLES:
    d = np.abs(en[f] - nl[f]).max(axis=2)
    out_mean = float(d[mask_out].mean())
    out_p999 = float(np.percentile(d[mask_out], 99.9))
    ic = d[1050:1500, 300:800]  # icon zone
    hd = d[140:300, 100:800]    # header zone
    status = "OK" if out_mean < 2.0 and out_p999 < 25 else "CHECK"
    ok &= status == "OK"
    print(f"f{f:3d} outside: mean={out_mean:.2f} p99.9={out_p999:.0f} "
          f"icon_mean={ic.mean():.2f} header_mean={hd.mean():.2f}  {status}")

for tag, path in (("EN", EN), ("NL", NL)):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                        "format=duration:stream=codec_type,codec_name,nb_frames",
                        "-of", "json", path], capture_output=True, text=True)
    info = json.loads(p.stdout)
    streams = [(s["codec_type"], s["codec_name"], s.get("nb_frames"))
               for s in info["streams"]]
    print(tag, info["format"]["duration"], streams)
print("RESULT:", "PASS" if ok else "NEEDS REVIEW")
