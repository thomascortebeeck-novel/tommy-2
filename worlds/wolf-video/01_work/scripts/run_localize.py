#!/usr/bin/env python3
"""Drive ae_localize.jsx for one language+family: build job file, trigger AE,
wait for completion, summarize the fit report.

Usage: run_localize.py LANG FAMKEY
"""
import json
import os
import subprocess
import sys
import time

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../01_work

SAVE_NAME = {
    "COOLANT": "CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep",
    "LCCOOLANT": "CH_AMF_2026_Product Display_Motion graphics_e pulse.aep",
    "WLCONNECT": "WL_AMF_2026_360 Tree_Connect pillar.aep",
    "WLENABLE": "WL_AMF_2026_360 Tree_Enable pillar.aep",
}

AFTERFX_WIN = r"C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe"


def run_jsx(jsx):
    """Trigger a jsx in the running AE instance (mac: osascript, win: AfterFX -r)."""
    if sys.platform == "darwin":
        subprocess.run([
            "osascript", "-e",
            'tell application "Adobe After Effects 2026" to DoScript '
            f'"$.evalFile(\\"{jsx}\\")"',
        ], check=True, capture_output=True)
    else:
        subprocess.run([AFTERFX_WIN, "-r", jsx], check=True, capture_output=True)


def main():
    # Windows defaults stdout to cp1252: any accented or Cyrillic string in a
    # progress line kills the run *after* the real work is done.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    lang, famkey = sys.argv[1], sys.argv[2]
    # explicit utf-8: Windows defaults to cp1252 and the job carries accents/RU
    job = json.load(open(f"{WORK}/jobs/job_{lang}_{famkey}.json", encoding="utf-8"))

    src = job["sourceProject"]
    folder = os.path.dirname(src)
    save_as = os.path.join(folder, f"{lang}_{SAVE_NAME[famkey]}")
    if os.path.exists(save_as):
        os.remove(save_as)

    job["saveAs"] = save_as
    job["reportPath"] = f"{WORK}/jobs/report_{lang}_{famkey}.json"
    job["donePath"] = f"{WORK}/ae_localize_done.txt"

    # REFUSE to start on top of a localize that is still in flight. The job and
    # done files below are SHARED, not per-language, so a second run silently
    # overwrites the first one's job and then polls the first one's done file.
    # That is exactly what happened on 2026-08-20: DE hit the (too short) 90 min
    # timeout, the driver moved straight on to RU, and RU's run stamped over DE's
    # job while AE was still 92 minutes into localizing DE.
    # Override with ALLOW_CONCURRENT_LOCALIZE=1 only when you have confirmed AE
    # is idle - a stale job file from a crashed run is the one false positive.
    jobfile = f"{WORK}/ae_localize_job.json"
    if (os.path.exists(jobfile) and not os.path.exists(job["donePath"])
            and time.time() - os.path.getmtime(jobfile) < 3 * 3600
            and os.environ.get("ALLOW_CONCURRENT_LOCALIZE") != "1"):
        try:
            prev = json.load(open(jobfile, encoding="utf-8")).get("lang", "?")
        except Exception:
            prev = "?"
        mins = int((time.time() - os.path.getmtime(jobfile)) / 60)
        print(f"REFUSING to start {lang}: a {prev} localize looks still in "
              f"flight (job file written {mins} min ago, no done file).")
        print("Check AE's CPU and wait for it, or set "
              "ALLOW_CONCURRENT_LOCALIZE=1 if you know AE is idle.")
        sys.exit(2)

    # only now clear the previous run's artefacts - doing it before the guard
    # would delete the very done-file the guard tests, so it would fire on
    # every run
    for p in (job["reportPath"], job["donePath"]):
        if os.path.exists(p):
            os.remove(p)

    with open(f"{WORK}/ae_localize_job.json", "w", encoding="utf-8") as f:
        json.dump(job, f, ensure_ascii=False)

    jsx = os.path.join(WORK, "scripts", "ae_localize.jsx")
    run_jsx(jsx)

    # 8 minutes was enough for CH/CONNECT but NOT for WL ENABLE, whose localize
    # runs ~33 min (126 edits, 31 auto-fit groups, a 140 MB project). The old cap
    # made the script exit 1 while AE was still working and went on to save a
    # perfectly good aep - a false failure that invites someone to "fix" a job
    # that actually succeeded. Wait long enough to cover the real work.
    # Raised 90 -> 180 min on 2026-08-20: the container-edge fix means the wrap
    # repair can no longer widen a box to clear a wrap, so its shrink/measure
    # loop now runs on ~42 layers per language instead of a handful. IT took 89
    # min against the 90 min cap - one minute of margin, on a step that costs an
    # hour and a half to repeat. Poll every 5 s rather than 2; nothing here needs
    # 2 s resolution.
    waited, limit = 0, 180 * 60
    while waited < limit:
        if os.path.exists(job["donePath"]):
            break
        time.sleep(5)
        waited += 5
    else:
        print(f"TIMEOUT waiting for AE after {limit // 60} min.")
        print("AE may STILL be working - check its CPU and whether the "
              f"{lang}_*.aep appears before assuming this failed.")
        sys.exit(1)

    status = open(job["donePath"], encoding="utf-8").read().strip()
    rep = json.load(open(job["reportPath"], encoding="utf-8"))
    if status == "fatal" or "fatal" in rep:
        print("FATAL:", rep.get("fatal"), "line", rep.get("line"))
        sys.exit(1)

    print(f"saved: {save_as}")
    print(f"edits applied: {sum(1 for e in rep['edits'] if e['ok'])}/{len(rep['edits'])}")
    if rep["missingFonts"]:
        print("MISSING FONTS:", rep["missingFonts"])
    if rep["errors"]:
        print("ERRORS:")
        for e in rep["errors"]:
            print("  !", e)
    scaled = [f for f in rep["fit"] if f["scale"] < 0.999]
    overflow = [f for f in rep["fit"] if "STILL-OVERFLOWS" in f["actions"]]
    widened = [f for f in rep["fit"] if any(a.startswith("widen") for a in f["actions"])]
    print(f"fit: {len(rep['fit'])} layers, scaled-down: {len(scaled)}, widened: {len(widened)}, overflows: {len(overflow)}")
    for f2 in scaled:
        print(f"  scaled {f2['comp']} L{f2['layer']} -> {round(f2['scale']*100)}% {f2['actions']}")
    for f2 in overflow:
        print(f"  OVERFLOW {f2['comp']} L{f2['layer']} bottom {round(f2['newBottom'])}/{round(f2['maxBottom'])}")


if __name__ == "__main__":
    main()
