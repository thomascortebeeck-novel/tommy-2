"""Frame-diff a rendered candidate against the approved EN master.

Usage: python compare_render.py <master.mp4> <candidate> <out_prefix> [step]

Decodes both via ffmpeg rawvideo pipes, center/top-crops the candidate to the
master's dimensions when it is at most 2px larger (AE comps are 1707 tall vs
1706 masters), compares every `step`-th frame, writes:
  <out_prefix>_stats.txt   per-sampled-frame mean / p99 abs diff + summary
  <out_prefix>_worst.png   side-by-side master|candidate|amplified-diff of the
                           worst frame
"""
import subprocess, sys, json
import numpy as np
from PIL import Image

FFMPEG = "ffmpeg"
FFPROBE = "ffprobe"


def probe(path):
    out = subprocess.run(
        [FFPROBE, "-v", "error", "-select_streams", "v:0", "-show_entries",
         "stream=width,height,nb_frames,avg_frame_rate", "-of", "json", path],
        capture_output=True, text=True).stdout
    st = json.loads(out)["streams"][0]
    return int(st["width"]), int(st["height"]), st.get("nb_frames")


def reader(path, w, h):
    p = subprocess.Popen(
        [FFMPEG, "-v", "error", "-i", path, "-f", "rawvideo",
         "-pix_fmt", "rgb24", "-"],
        stdout=subprocess.PIPE, bufsize=10 ** 8)
    frame_bytes = w * h * 3
    while True:
        buf = p.stdout.read(frame_bytes)
        if len(buf) < frame_bytes:
            break
        yield np.frombuffer(buf, np.uint8).reshape(h, w, 3)
    p.stdout.close()
    p.wait()


def main():
    master, cand, prefix = sys.argv[1], sys.argv[2], sys.argv[3]
    step = int(sys.argv[4]) if len(sys.argv) > 4 else 10
    mw, mh, _ = probe(master)
    cw, ch, _ = probe(cand)
    if not (0 <= cw - mw <= 2 and 0 <= ch - mh <= 2):
        print(f"DIM MISMATCH beyond crop tolerance: master {mw}x{mh} cand {cw}x{ch}")
        sys.exit(2)
    stats, worst = [], (-1.0, None, None, None)
    mit, cit = reader(master, mw, mh), reader(cand, cw, ch)
    idx = 0
    for mf, cf in zip(mit, cit):
        if idx % step == 0:
            cfc = cf[:mh, :mw]
            d = np.abs(mf.astype(np.int16) - cfc.astype(np.int16)).astype(np.uint8)
            mean = float(d.mean())
            p99 = float(np.percentile(d, 99.9))
            stats.append((idx, mean, p99))
            if mean > worst[0]:
                worst = (mean, mf.copy(), cfc.copy(), d.copy())
        idx += 1
    lines = [f"frames sampled: {len(stats)} (of {idx}, step {step})"]
    means = [s[1] for s in stats]
    p99s = [s[2] for s in stats]
    lines.append(f"mean-abs-diff: avg {np.mean(means):.3f}  max {np.max(means):.3f}")
    lines.append(f"p99.9-abs-diff: avg {np.mean(p99s):.2f}  max {np.max(p99s):.2f}")
    wf = [s for s in stats if s[1] == worst[0]][0]
    lines.append(f"worst frame: {wf[0]} mean {wf[1]:.3f} p99.9 {wf[2]:.2f}")
    for i, m, p in stats:
        lines.append(f"  f{i:04d} mean {m:7.3f} p99.9 {p:6.2f}")
    open(prefix + "_stats.txt", "w").write("\n".join(lines))
    if worst[1] is not None:
        m, c, d = worst[1], worst[2], worst[3]
        amp = np.clip(d.astype(np.int32) * 8, 0, 255).astype(np.uint8)
        panel = np.concatenate([m, c, amp], axis=1)
        scale = min(1.0, 2400 / panel.shape[1])
        img = Image.fromarray(panel)
        if scale < 1.0:
            img = img.resize((int(panel.shape[1] * scale), int(panel.shape[0] * scale)))
        img.save(prefix + "_worst.png")
    print("\n".join(lines[:4]))


if __name__ == "__main__":
    main()
