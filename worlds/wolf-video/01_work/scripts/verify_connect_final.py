#!/usr/bin/env python3
"""verify_connect_final.py [LANG ...] - independent proof that a language is done.

    python 01_work/scripts/verify_connect_final.py IT DE NL RU

Deliberately does NOT import finish_connect. That driver decides what to render
and then reports that it rendered it; taking its word is the mistake this project
has made repeatedly. Two separate bugs produced a confident false PASS on the
same day - one graded the files that happened to exist instead of the 31 that
should, the other graded an empty list and printed ALL CLEAN.

So this re-derives everything from scratch and asserts the COUNT:

    31 comps expected per language, per tool
    every file present
    every file NEWER than the aep that produced it (or exempted by a save that
      provably did not touch that comp)
    every file bright at 5 sample points, including 0.98 - a black TAIL does not
      shrink the file, so size proves nothing

Exit 0 only when the counts match. Anything else is a failure, including
"nothing was checked".
"""
import datetime
import json
import os
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(ROOT, "01_work")
PKG = os.path.join(ROOT, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Connect pillar Package")
TOOLS = [("API Feed", 6), ("Market Analyzer", 6), ("Range Analyzer", 7),
         ("Reco Tool", 5), ("TecDoc", 7)]
EXPECTED = sum(n for _t, n in TOOLS)          # 31
SAMPLES = (0.10, 0.35, 0.60, 0.85, 0.98)


def mp4(lang, tool, n):
    return os.path.join(ROOT, "02_renders", lang, "WL_CONNECT",
                        f"CONNECT_CAT+DATA_{tool}",
                        f"{lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{tool}_{n}.mp4")


def exemptions(lang):
    try:
        saves = json.load(open(os.path.join(WORK, "aep_save_manifest.json"),
                               encoding="utf-8"))["saves"]
    except Exception:
        return []
    out = []
    for s in saves:
        if s.get("lang") != lang or s.get("family") != "WLCONNECT":
            continue
        try:
            t = datetime.datetime.fromisoformat(s["saved_at"]).timestamp()
        except Exception:
            continue
        out.append((t, set(s.get("touched_comps") or [])))
    return out


def bright(path):
    try:
        dur = float(subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "csv=p=0", path],
            capture_output=True, text=True, timeout=60).stdout.strip())
    except Exception:
        return "unreadable"
    for f in SAMPLES:
        try:
            r = subprocess.run(
                ["ffmpeg", "-v", "error", "-ss", f"{dur*f:.2f}", "-i", path,
                 "-frames:v", "1", "-vf", "scale=64:-1,format=gray",
                 "-f", "rawvideo", "-"], capture_output=True, timeout=90)
            if not r.stdout:
                return f"no frame at {f}"
            if sum(r.stdout) / len(r.stdout) < 8:
                return f"black at {f}"
        except Exception:
            return f"probe failed at {f}"
    return ""


def main():
    langs = [a.upper() for a in sys.argv[1:]] or ["IT", "DE", "NL", "RU"]
    overall = 0
    for lang in langs:
        aep = os.path.join(PKG, f"{lang}_WL_AMF_2026_360 Tree_Connect pillar.aep")
        if not os.path.exists(aep):
            print(f"{lang}: NO AEP at {aep}")
            overall = 1
            continue
        aep_m = os.path.getmtime(aep)
        ex = exemptions(lang)
        ok = 0
        fails = []
        for tool, n in TOOLS:
            for i in range(1, n + 1):
                comp = f"{tool}_{i}"
                p = mp4(lang, tool, i)
                if not os.path.exists(p):
                    fails.append((comp, "MISSING"))
                    continue
                m = os.path.getmtime(p)
                if m < aep_m:
                    touched = any(t > m and comp in c for t, c in ex)
                    covered = any(t > m for t, _c in ex)
                    if touched or not covered:
                        fails.append((comp, "STALE"))
                        continue
                why = bright(p)
                if why:
                    fails.append((comp, why.upper()))
                    continue
                ok += 1
        print(f"\n{lang}: {ok} of {EXPECTED} expected comps current and clean")
        for comp, why in fails:
            print(f"   {why:12s} {comp}")
        if ok != EXPECTED:
            overall = 1
    print("\n" + ("ALL LANGUAGES VERIFIED" if overall == 0
                  else "VERIFICATION FAILED - see the lines above"))
    return overall


if __name__ == "__main__":
    sys.exit(main())
