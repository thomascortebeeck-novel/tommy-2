"""QC: NL Wolf render vs EN original — untouched zones must match within encode noise."""
import subprocess, numpy as np, json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EN = os.path.join(os.path.dirname(ROOT), "wolf-match-it-up", "assets-video",
                  "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_1.mp4")
NL = os.path.join(ROOT, "output",
                  "WL_AMF_2026_360 Tree_Connect pillar_NL.mp4")
W, H = 2160, 3840
EDIT = [(180, 520, 430, 1100),      # badge all 3 lines (AE route refonts the
                                    # whole block to TitilliumWeb-* until the
                                    # client's original Titillium OTFs arrive)
        (3240, 3370, 850, 1400),    # menu text (Hoofdmenu wider than Main menu)
        (630, 2060, 540, 1640),     # title sweep (all positions)
        (1560, 2050, 715, 1755), (2100, 2370, 715, 1755),
        (2430, 2795, 715, 1755)]    # bullet zones (icon-centered blocks + glow)
SAMPLES = [0, 10, 30, 60, 100, 120, 150, 200, 260, 276]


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
    logo = d[150:350, 1450:1950].mean()      # wolf logo
    icons = d[1100:1450, 750:1420].mean()    # api diagram (final pos)
    checks = d[1700:2710, 460:700].mean()    # checkmark column
    status = "OK" if out_mean < 2.5 and out_p999 < 30 else "CHECK"
    ok &= status == "OK"
    print(f"f{f:3d} outside: mean={out_mean:.2f} p99.9={out_p999:.0f} "
          f"logo={logo:.2f} icons={icons:.2f} checks={checks:.2f}  {status}")

for tag, path in (("EN", EN), ("NL", NL)):
    p = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                        "format=duration:stream=codec_type,codec_name,nb_frames",
                        "-of", "json", path], capture_output=True, text=True)
    info = json.loads(p.stdout)
    print(tag, info["format"]["duration"],
          [(s["codec_type"], s["codec_name"], s.get("nb_frames")) for s in info["streams"]])
print("RESULT:", "PASS" if ok else "NEEDS REVIEW")
