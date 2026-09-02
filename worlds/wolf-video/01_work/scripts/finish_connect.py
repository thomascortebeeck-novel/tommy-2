#!/usr/bin/env python3
"""finish_connect.py [LANG ...] - render every CONNECT comp that is not CURRENT,
and keep going until a verifier says the language is clean.

    python 01_work/scripts/finish_connect.py IT DE NL RU

Why a driver rather than a list: three separate bugs on this project produced a
confident false PASS, and all three came from grading the wrong set.

  * A checker must assert what SHOULD exist. This iterates the 31 expected comps
    per language; a missing file is a failure, not an absence.
  * ...and that they are CURRENT. An mp4 older than the aep that produced it is
    stale even though it exists and looks fine. Brightness cannot see superseded
    fitting.
  * ...and a comp a save provably did not touch is NOT stale. One surgical fix
    re-saves the whole project and would otherwise condemn 30 correct siblings,
    so aep_save_manifest.json exempts them. Unlisted = treated as stale, which is
    the safe direction.

Black tails are intermittent (a comp failed 4x then rendered clean), so finishing
means looping until the verifier passes - not "the script ran".

PAR=1, always. This machine cannot hold two 4K AE renders plus the pagefile that
backs them: at PAR=2 free disk went 54 -> 0 GB twice and nothing finished for 40
minutes.
"""
import datetime
import json
import os
import re
import subprocess
import sys
import time

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(ROOT, "01_work")
AER = r"C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\aerender.exe"
PKG = os.path.join(ROOT, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Connect pillar Package")
TOOLS = [("API Feed", 6), ("Market Analyzer", 6), ("Range Analyzer", 7),
         ("Reco Tool", 5), ("TecDoc", 7)]
WD_LOG = os.path.join(WORK, "purge_watchdog.ps.log")
WD_PS1 = os.path.join(WORK, "scripts", "purge_watchdog.ps1")
LOG = os.path.join(WORK, "finish_connect.log")
MAX_ROUNDS = 6


def say(msg):
    line = f"[{datetime.datetime.now():%H:%M:%S}] {msg}"
    print(line, flush=True)
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(line + "\n")


def ps(cmd):
    try:
        return subprocess.run(["powershell", "-NoProfile", "-Command", cmd],
                              capture_output=True, text=True, timeout=90).stdout.strip()
    except Exception:
        return ""


def free_gb():
    try:
        return float(ps("[math]::Round((Get-PSDrive C).Free/1GB,1)") or 0)
    except ValueError:
        return 0.0


def aerender_running():
    try:
        return int(ps("@(Get-Process aerender -EA SilentlyContinue).Count") or 0)
    except ValueError:
        return 0


def watchdog_ok():
    """A warning nobody is awake to read protects nothing - restart it."""
    try:
        last = None
        with open(WD_LOG, encoding="utf-8", errors="ignore") as f:
            for line in f:
                m = re.match(r"\[(\d{2}:\d{2}:\d{2})\]", line)
                if m:
                    last = m.group(1)
        if last:
            now = datetime.datetime.now()
            t = datetime.datetime.combine(
                now.date(), datetime.datetime.strptime(last, "%H:%M:%S").time())
            age = (now - t).total_seconds()
            if age < 0:
                age += 86400
            if age < 420:
                return True
    except Exception:
        pass
    say("watchdog stale or missing - relaunching")
    ps(f"Start-Process powershell -WindowStyle Hidden "
       f"-ArgumentList '-File','{WD_PS1}'")
    return False


def out_path(lang, tool, n):
    return os.path.join(ROOT, "02_renders", lang, "WL_CONNECT",
                        f"CONNECT_CAT+DATA_{tool}",
                        f"{lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{tool}_{n}.mp4")


def aep_path(lang):
    return os.path.join(PKG, f"{lang}_WL_AMF_2026_360 Tree_Connect pillar.aep")


def exemptions(lang):
    """{comp: [save_times]} - saves that provably did NOT touch this comp."""
    p = os.path.join(WORK, "aep_save_manifest.json")
    try:
        saves = json.load(open(p, encoding="utf-8"))["saves"]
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


def brightness_ok(path):
    """Sample across the clip: a black TAIL does not shrink the file, so size is
    never a valid check."""
    try:
        dur = float(subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration",
             "-of", "csv=p=0", path], capture_output=True, text=True, timeout=60).stdout.strip())
    except Exception:
        return False, "unreadable"
    for frac in (0.15, 0.45, 0.75, 0.92):
        t = f"{dur * frac:.2f}"
        try:
            r = subprocess.run(
                ["ffmpeg", "-v", "error", "-ss", t, "-i", path, "-frames:v", "1",
                 "-vf", "scale=64:-1,format=gray", "-f", "rawvideo", "-"],
                capture_output=True, timeout=90)
            data = r.stdout
            if not data:
                return False, f"no frame at {frac}"
            mean = sum(data) / len(data)
            if mean < 8:
                return False, f"black at {frac}"
        except Exception:
            return False, f"probe failed at {frac}"
    return True, "ok"


def work_list(lang, check_brightness=True):
    """The comps that are missing, stale, or black. Asserts all 31 expected."""
    aep_m = os.path.getmtime(aep_path(lang))
    exempt = exemptions(lang)
    todo = []
    for tool, n in TOOLS:
        for i in range(1, n + 1):
            comp = f"{tool}_{i}"
            p = out_path(lang, tool, i)
            if not os.path.exists(p):
                todo.append((tool, i, "MISSING"))
                continue
            m = os.path.getmtime(p)
            if m < aep_m:
                # stale only if some save NEWER than the mp4 actually touched it
                touched = any(t > m and comp in comps for t, comps in exempt)
                covered = any(t > m for t, _c in exempt)
                if touched or not covered:
                    todo.append((tool, i, "STALE"))
                    continue
            if check_brightness:
                ok, why = brightness_ok(p)
                if not ok:
                    todo.append((tool, i, why.upper()))
    return todo


def render(lang, tool, n):
    p = out_path(lang, tool, n)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    # delete first: a black-but-present mp4 is indistinguishable from a good one
    # to any skip check downstream
    if os.path.exists(p):
        try:
            os.remove(p)
        except OSError:
            pass
    comp = f"{lang}_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{tool}_{n}"
    t0 = time.time()
    subprocess.run([AER, "-project", aep_path(lang), "-comp", comp,
                    "-RStemplate", "Best Settings",
                    "-OMtemplate", "H.264 - Match Render Settings - 15 Mbps",
                    "-output", p],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    dt = time.time() - t0
    if not os.path.exists(p):
        say(f"  FAIL {lang} {comp} ({dt/60:.1f} min)")
        return False
    ok, why = brightness_ok(p)
    mb = os.path.getsize(p) / 1e6
    say(f"  {'DONE' if ok else 'BLACK'} {lang} {tool}_{n} "
        f"({mb:.0f}MB, {dt/60:.1f} min){'' if ok else ' - ' + why}")
    return ok


def main():
    langs = [a.upper() for a in sys.argv[1:]] or ["IT", "DE", "NL", "RU"]
    say(f"===== finish_connect: {' '.join(langs)} =====")
    while aerender_running():
        say("another aerender is active - waiting (never over-subscribe)")
        time.sleep(120)

    for rnd in range(1, MAX_ROUNDS + 1):
        remaining = 0
        for lang in langs:
            todo = work_list(lang)
            if not todo:
                say(f"{lang}: clean (31 of 31 current)")
                continue
            say(f"{lang}: round {rnd} - {len(todo)} comp(s) to render "
                f"({', '.join(sorted({s for _t, _n, s in todo}))})")
            for tool, n, why in todo:
                watchdog_ok()
                fg = free_gb()
                if fg < 8:
                    say(f"  free disk {fg} GB - pausing 5 min for the watchdog")
                    time.sleep(300)
                render(lang, tool, n)
            remaining += len(todo)
        if remaining == 0:
            say("ALL LANGUAGES CLEAN")
            return 0
        say(f"round {rnd} finished; re-checking")
    say("MAX ROUNDS reached - some comps still failing, see log")
    return 1


if __name__ == "__main__":
    sys.exit(main())
