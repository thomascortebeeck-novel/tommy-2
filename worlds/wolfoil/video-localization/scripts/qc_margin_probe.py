"""Is NEEDS-REVIEW a defect, or translated text sitting just past its zone?

COOLANT_0 NL judges NEEDS-REVIEW with outside mean=1.37 and p99.9=255: the
artwork matches the EN master almost exactly on average, while a thin scatter
of pixels differs by the full range.  That is the signature of text painting a
few pixels beyond the zone rectangle -- the zones are derived from the ENGLISH
text bounds, and a longer Dutch line naturally overhangs them -- not of an
animation or artwork difference, which would lift the mean everywhere.

This tests that reading instead of assuming it: re-judge the same file against
zones grown by N pixels on every side.  If a small dilation flips the verdict,
the overhang explanation holds and the fix is a zone margin.  If it does not,
something really is different outside the text and the gate is right.

    python scripts/qc_margin_probe.py EN_CH_COOLANT_0 NL 4 8 16
"""
import json
import os
import subprocess
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
SCRATCH = os.path.join(BASE, "run-logs", "_qc_margin_probe")


def master_for(comp):
    for root, _dirs, files in os.walk(os.path.join(BASE, "packages", "EN-masters")):
        if comp + ".mp4" in files:
            return os.path.join(root, comp + ".mp4")
    return None


def dilate(zones_path, px, out_path):
    doc = json.load(open(zones_path, encoding="utf-8"))
    zones = doc["zones"] if isinstance(doc, dict) and "zones" in doc else doc
    grown = []
    for z in zones:
        if isinstance(z, dict):
            # the zone files use x0,y0,x1,y1 -- and already carry pad:14, so
            # this probe measures overhang BEYOND the padding already applied
            g = dict(z)
            for k, d in (("x0", -px), ("y0", -px), ("x1", px), ("y1", px)):
                if k in g:
                    g[k] = g[k] + d
        else:
            x0, y0, x1, y1 = z
            g = [x0 - px, y0 - px, x1 + px, y1 + px]
        grown.append(g)
    if isinstance(doc, dict) and "zones" in doc:
        doc["zones"] = grown
    else:
        doc = grown
    json.dump(doc, open(out_path, "w", encoding="utf-8"))


def judge(master, cand, zones):
    r = subprocess.run(
        [sys.executable, os.path.join(BASE, "scripts", "qc_generic.py"),
         "--ref", master, "--cand", cand, "--zones", zones, "--samples", "6"],
        capture_output=True, text=True, timeout=600)
    out = r.stdout or ""
    verdict = "ERROR"
    if "RESULT: PASS" in out:
        verdict = "PASS"
    elif "NO CHANGE DETECTED" in out:
        verdict = "NO-CHANGE"
    elif "RESULT:" in out:
        verdict = "NEEDS-REVIEW"
    worst_out = worst_in = 0.0
    for line in out.splitlines():
        if "outside mean=" in line:
            try:
                worst_out = max(worst_out, float(line.split("outside mean=")[1].split()[0]))
                worst_in = max(worst_in, float(line.split("inside mean=")[1].split()[0]))
            except (IndexError, ValueError):
                pass
    return verdict, worst_out, worst_in, out


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    comp, lang = sys.argv[1], sys.argv[2]
    margins = [int(x) for x in sys.argv[3:]] or [4, 8, 16]
    os.makedirs(SCRATCH, exist_ok=True)

    master = master_for(comp)
    cand = os.path.join(BASE, "output", "batch", lang, "%s_%s.mp4" % (comp, lang))
    zones = os.path.join(BASE, "qc_zones", "%s.json" % comp)
    for label, p in (("master", master), ("render", cand), ("zones", zones)):
        if not p or not os.path.exists(p):
            sys.exit("no %s for %s %s" % (label, comp, lang))

    v, o, i, _ = judge(master, cand, zones)
    print("%-6s margin=0   %-13s outside<=%.2f inside<=%.2f" % (lang, v, o, i))
    for px in margins:
        gp = os.path.join(SCRATCH, "%s_%dpx.json" % (comp, px))
        dilate(zones, px, gp)
        v, o, i, _ = judge(master, cand, gp)
        print("%-6s margin=%-3d %-13s outside<=%.2f inside<=%.2f" % (lang, px, v, o, i))
    return 0


if __name__ == "__main__":
    sys.exit(main())
