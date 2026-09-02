#!/usr/bin/env python3
"""Production batch: apply -> render -> encode -> QC -> record, resumable.

Design notes worth knowing before changing anything:

* Apply runs ONCE per (project, language), not per video.  One pass sets the
  text for every comp in that project, so paying it per video would waste
  ~40 seconds a time.
* Rendering goes through AfterFX in-session, not aerender.  aerender cannot
  open projects with missing footage that we proxy at runtime, and multi-frame
  rendering measured slower on this hardware anyway.
* QC compares each language against the FIRST language rendered for the same
  comp.  Rendering an English reference for every comp would add ~17% to the
  programme for no extra information: if two localized renders differ only
  inside the text zones, the background is untouched in both.
* State lives in the manifest, so an interrupted run resumes where it stopped.
  Sequences are deleted as soon as they are encoded -- one is 8-15 GB and the
  disk is the hard limit.

    python scripts/run_batch.py --jobs jobs.json --workbooks workbooks --limit 5
    python scripts/run_batch.py --jobs jobs.json --resume
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPTS = os.path.join(BASE, "scripts")
AE = r"C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe"
AE_TEMP = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Temp", "Adobe",
                       "After Effects")
MIN_FREE_GB = 25
# GB of AE conform cache to reserve PER MEGAPIXEL of the comp being rendered.
#
# This was a flat 21 GB, and that number is real but it belongs to one comp
# family: it was measured on the 10 Aug 360 Tree run, where a 2160x3840 frame
# is 8.29 Mpx (purges of 20.7 GB are in that log).  Charged to a Champion comp
# at 1920x1707 = 3.28 Mpx it is four times too big, and on the night of 10 Aug
# it refused 61 of 174 Champion jobs at 25 GB free -- jobs whose own log lines,
# sixty of them, show the cache purging at 2.5 to 5.2 GB.
#
# So scale it.  21 / 8.29 = 2.53 GB per megapixel, which reproduces the
# validated 360 Tree reserve exactly and gives Champion 8.3 GB against a
# measured peak of 5.2, a 1.6x margin.  The floor is there for small comps.
#
# If a purge ever comes back larger than what was reserved, the job loop says
# so -- the model has to be able to observe its own failure.
AE_CACHE_GB_PER_MPX = float(os.environ.get("AE_CACHE_GB_PER_MPX", "2.53"))
AE_CACHE_FLOOR_GB = 4.0


def free_gb(path=BASE):
    return shutil.disk_usage(path).free / 1e9


def cache_gb(job):
    """AE conform cache to reserve for this job, from its frame size."""
    w, h = job.get("width", 1920), job.get("height", 1080)
    return max(AE_CACHE_FLOOR_GB, w * h / 1e6 * AE_CACHE_GB_PER_MPX)


def need_gb(job):
    """Disk a single job will want, from its own dimensions.

    A flat MIN_FREE_GB cannot describe this batch.  A Champion comp is
    1920x1707 and its sequence is ~6.5 GB at 500 frames; a 360 Tree totem is
    2160x3840 -- four times the pixels -- so 375 frames of RGBA is ~12.4 GB,
    and on top of that AE writes its conform cache.  On 10 Aug the flat 25 GB
    check waved three 360 Tree jobs through with 39 GB free and each one died
    part-written (288, 260, 214 of 375) after burning 7 to 24 minutes.
    Refusing the job up front costs nothing and says what is actually needed.

    BOTH terms have to scale with the comp, not just the sequence.  Reserving
    a 360 Tree cache for a Champion job is the same mistake in the other
    direction: it refuses work the machine can easily do, and a skipped job
    looks like a missing deliverable to the client.
    """
    frames = job.get("frames", 0)
    w, h = job.get("width", 1920), job.get("height", 1080)
    seq = frames * w * h * 4 / 1e9              # 8-bit RGBA TIFF
    return seq * 1.15 + cache_gb(job)           # sequence, slack, AE cache


def dir_gb(path):
    total = 0
    for root, _dirs, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return total / 1e9


def purge_ae_cache():
    """Drop After Effects' disk cache, and SAY SO if it did not go.

    A single 360 Tree job writes ~17 GB of conform cache here, so this has to
    work between every job or the disk walks down to MIN_FREE_GB and renders
    start truncating -- which is exactly how batch 2 died on 10 Aug (288, then
    260, then 214 of 375 frames as the free space ran out).  It used to be
    `shutil.rmtree(AE_TEMP, ignore_errors=True)`, and ignore_errors meant a
    Windows file lock left the cache in place without a word.
    """
    if not os.path.isdir(AE_TEMP):
        return 0.0
    before = dir_gb(AE_TEMP)
    shutil.rmtree(AE_TEMP, ignore_errors=True)
    after = dir_gb(AE_TEMP) if os.path.isdir(AE_TEMP) else 0.0
    if after > 1.0:
        print("  WARNING: AE cache still holds %.1f GB after purge (was %.1f) "
              "-- a file lock, most likely; disk will keep falling"
              % (after, before))
    elif before > 1.0:
        print("  purged %.1f GB of AE cache" % before)
    return before


_POWER_REQUEST = []                      # kept alive for the life of the batch


def keep_awake(on=True):
    """Hold the machine awake for the length of the batch.

    History, because the first fix did not work and looked like it had.
    On 9 Aug the laptop entered Modern Standby at 23:56 and came back at 08:27,
    mid-job; the job's wall clock read 515.9 min and was mistaken for a 60x
    Russian render anomaly.  `SetThreadExecutionState(ES_CONTINUOUS |
    ES_SYSTEM_REQUIRED | ES_AWAYMODE_REQUIRED)` went in as the fix, returned
    success, and on 10 Aug the machine slept AGAIN at 01:13 and stayed down
    until 07:31 -- six hours inside one job, and 61 jobs skipped afterwards
    because the disk reading was taken in that state.

    The reason is that this laptop uses **Modern Standby** (Kernel-Power 507,
    "exiting Modern Standby", is in the event log).  On S0 low-power-idle
    systems `SetThreadExecutionState` no longer prevents the transition, and
    ES_AWAYMODE_REQUIRED is not supported at all -- so the call succeeds and
    does nothing.  A success return from an API that has been quietly demoted
    is the worst kind of guard.

    `PowerSetRequest(PowerRequestExecutionRequired)` is the replacement Windows
    documents for exactly this case.  Both request types are taken: EXECUTION
    keeps the process running through Modern Standby, SYSTEM covers the S3 path
    on any machine that still uses it.  Still per-process -- it lapses when the
    batch exits and changes nothing about the user's power settings.

    Verification does not live here.  It lives in `unbiased_seconds()`, which
    measures whether the machine actually stayed up.  Do not trust this
    function's return value as evidence again.
    """
    if not sys.platform.startswith("win"):
        return
    import ctypes
    from ctypes import wintypes

    POWER_REQUEST_CONTEXT_SIMPLE_STRING = 0x00000001
    PowerRequestSystemRequired, PowerRequestExecutionRequired = 1, 3

    class ReasonContext(ctypes.Structure):
        _fields_ = [("Version", wintypes.ULONG),
                    ("Flags", wintypes.DWORD),
                    ("SimpleReasonString", wintypes.LPWSTR)]

    k32 = ctypes.windll.kernel32
    try:
        if on:
            k32.PowerCreateRequest.restype = wintypes.HANDLE
            ctx = ReasonContext(0, POWER_REQUEST_CONTEXT_SIMPLE_STRING,
                                "Wolf Oil video render batch")
            h = k32.PowerCreateRequest(ctypes.byref(ctx))
            if not h or h == wintypes.HANDLE(-1).value:
                raise OSError("PowerCreateRequest failed (%d)"
                              % ctypes.get_last_error())
            ok = 0
            for kind in (PowerRequestExecutionRequired,
                         PowerRequestSystemRequired):
                ok += bool(k32.PowerSetRequest(h, kind))
            if not ok:
                raise OSError("PowerSetRequest refused both request types")
            _POWER_REQUEST.append(h)
        else:
            while _POWER_REQUEST:
                h = _POWER_REQUEST.pop()
                for kind in (PowerRequestExecutionRequired,
                             PowerRequestSystemRequired):
                    k32.PowerClearRequest(h, kind)
                k32.CloseHandle(h)
        # the legacy call costs nothing and still helps on pre-Modern-Standby
        ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001
        k32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED
                                    if on else ES_CONTINUOUS)
    except Exception as e:                                # never block a run
        print("  WARNING: wake lock unavailable (%s) -- the machine may sleep "
              "mid-batch; slept-time is still reported per job" % e)


def unbiased_seconds():
    """Seconds of elapsed time EXCLUDING anything the machine spent asleep.

    `QueryUnbiasedInterruptTime` is the one clock on Windows that stops while
    the system is suspended.  Subtracting it from wall clock gives the sleep
    directly, which is the measurement both the 9 Aug and the 10 Aug incidents
    needed and neither had: `rec["seconds"]` is wall clock, so it records the
    machine's absence as if it were render time, and 515.9 min of "Russian
    render" was 510.9 min of sleep.

    A guard has to be able to see its own failure.  This is that instrument.
    """
    if not sys.platform.startswith("win"):
        return time.monotonic()
    try:
        import ctypes
        t = ctypes.c_ulonglong()
        if ctypes.windll.kernel32.QueryUnbiasedInterruptTime(ctypes.byref(t)):
            return t.value / 1e7                  # 100-ns units
    except Exception:
        pass
    return time.monotonic()


def run_ae(script, env_extra, timeout=3600):
    env = dict(os.environ)
    env.update(env_extra)
    return subprocess.run([AE, "-m", "-noui", "-r", os.path.join(SCRIPTS, script)],
                          env=env, capture_output=True, timeout=timeout)


def safe_name(s):
    for ch in '\\/:*?"<>|':
        s = s.replace(ch, "_")
    return s


def load_proxies():
    """Interim stand-ins for artwork the client has not sent (scripts/proxies.txt)."""
    path = os.path.join(SCRIPTS, "proxies.txt")
    out = []
    if not os.path.exists(path):
        return out
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        name, rel = line.split("=", 1)
        full = rel if os.path.isabs(rel) else os.path.join(BASE, rel)
        if os.path.exists(full):
            out.append((name.strip(), full.replace("\\", "/")))
    return out


class Batch:
    def __init__(self, args):
        self.args = args
        self.jobs_path = args.jobs if os.path.isabs(args.jobs) \
            else os.path.join(BASE, args.jobs)
        self.manifest_path = self.jobs_path.replace(".json", "_manifest.json")
        doc = json.load(open(self.jobs_path, encoding="utf-8"))
        self.jobs = doc["jobs"]
        self.state = {}
        if args.resume and os.path.exists(self.manifest_path):
            self.state = json.load(open(self.manifest_path, encoding="utf-8"))
            print("resuming: %d jobs already recorded" % len(self.state))
        self.applied = set()
        self.refs = {}                      # comp -> first rendered mp4
        for k, v in self.state.items():
            if v.get("state") == "done" and v.get("output"):
                self.refs.setdefault(v["comp"], v["output"])

    def key(self, j):
        return "%s|%s|%s" % (j["project"], j["comp"], j["lang"])

    def save(self):
        with open(self.manifest_path, "w", encoding="utf-8") as fh:
            json.dump(self.state, fh, ensure_ascii=False, indent=1)

    # ---- stages ----------------------------------------------------------
    def apply_language(self, project, lang):
        tag = (project, lang)
        if tag in self.applied:
            return True
        dst0 = os.path.join(BASE, "ae-work", "%s_%s.aep" % (project, lang))
        if self.args.skip_apply and os.path.exists(dst0):
            # scripts/apply_all.py built these, checked them, and reported the
            # font substitutions -- re-deriving them costs 40 s a language and
            # would repeat on every resume
            self.applied.add(tag)
            return True
        print("  apply %s %s" % (project, lang))
        r = subprocess.run([sys.executable, os.path.join(SCRIPTS, "make_apply.py"),
                            self.args.workbooks, lang, project],
                           capture_output=True, text=True)
        if r.returncode:
            print("    make_apply failed: %s" % r.stderr.strip()[:200])
            return False
        af = os.path.join(BASE, "ae-work", "apply", "%s_%s.txt" % (project, lang))
        rep = af.replace(".txt", "_report.txt")
        run_ae("ae_apply_workbook.jsx",
               {"AE_APPLY_FILE": af, "AE_APPLY_REPORT": rep})
        fit = os.path.join(BASE, "ae-work", "%s_%s__fit.aep" % (project, lang))
        dst = os.path.join(BASE, "ae-work", "%s_%s.aep" % (project, lang))
        if not os.path.exists(fit):
            print("    no __fit.aep produced")
            return False
        # headless AE never overwrites an existing .aep; swap and verify
        if os.path.exists(dst):
            os.remove(dst)
        os.rename(fit, dst)
        self.applied.add(tag)
        return True

    def zones_for(self, project, comp):
        path = os.path.join(BASE, "qc_zones", safe_name(comp) + ".json")
        if os.path.exists(path):
            return path
        src = os.path.join(BASE, "ae-work", "%s_LINKED.aep" % project)
        if not os.path.exists(src):
            return None
        cfg = os.path.join(BASE, "ae-work", "apply", "_zones_cfg.txt")
        with open(cfg, "w", encoding="utf-8") as fh:
            fh.write("project|%s\n%s\n" % (src.replace("\\", "/"), comp))
        run_ae("ae_qc_zones.jsx", {"AE_QC_CONFIG": cfg})
        return path if os.path.exists(path) else None

    def render(self, job):
        seq_dir = os.path.join(BASE, "renders",
                               "%s_%s_seq" % (safe_name(job["comp"])[:40], job["lang"]))
        shutil.rmtree(seq_dir, ignore_errors=True)
        purge_ae_cache()
        os.makedirs(seq_dir, exist_ok=True)
        cfg = os.path.join(BASE, "ae-work", "apply", "_render_cfg.txt")
        aep = os.path.join(BASE, "ae-work", "%s_%s.aep" % (job["project"], job["lang"]))
        with open(cfg, "w", encoding="utf-8") as fh:
            fh.write("project|%s\ncomp|%s\nseq|%s\nmode|full\n"
                     % (aep.replace("\\", "/"), job["comp"],
                        os.path.join(seq_dir, "f").replace("\\", "/")))
            for name, rel in load_proxies():
                fh.write("proxy|%s=%s\n" % (name, rel))
        rep = os.path.join(BASE, "renders", "_render_report.txt")
        run_ae("ae_render_comp.jsx",
               {"AE_RENDER_CONFIG": cfg, "AE_RENDER_REPORT": rep})
        n = len([f for f in os.listdir(seq_dir) if f.endswith(".tif")])
        return seq_dir, n

    def encode(self, job, seq_dir):
        outdir = os.path.join(BASE, "output", "batch", job["lang"])
        os.makedirs(outdir, exist_ok=True)
        out = os.path.join(outdir, "%s_%s.mp4" % (safe_name(job["comp"]), job["lang"]))
        cmd = ["ffmpeg", "-v", "error", "-framerate", str(int(round(job["fps"]))),
               "-i", os.path.join(seq_dir, "f_%04d.tif"),
               "-c:v", "libx264", "-crf", "14", "-preset", "slow",
               "-x264-params", "aq-mode=3:aq-strength=1.0",
               # H.264 needs even dimensions and several comps are an odd
               # number of pixels tall (1920x1707).  Trim rather than scale,
               # so nothing is resampled.
               "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2,"
                      "scale=out_color_matrix=bt709:out_range=tv",
               "-pix_fmt", "yuv420p", "-color_primaries", "bt709",
               "-color_trc", "bt709", "-colorspace", "bt709",
               "-color_range", "tv", "-movflags", "+faststart", "-y", out]
        r = subprocess.run(cmd, capture_output=True, text=True)
        return (out if r.returncode == 0 else None), r.stderr.strip()[:200]

    def qc(self, job, out):
        ref = self.refs.get(job["comp"])
        if not ref or ref == out or not os.path.exists(ref):
            self.refs.setdefault(job["comp"], out)
            return "reference", ""
        zones = self.zones_for(job["project"], job["comp"])
        cmd = [sys.executable, os.path.join(SCRIPTS, "qc_generic.py"),
               "--ref", ref, "--cand", out, "--samples", "8",
               "--label", "%s %s" % (job["comp"][:28], job["lang"])]
        if zones:
            cmd += ["--zones", zones]
        r = subprocess.run(cmd, capture_output=True, text=True)
        last = [l for l in r.stdout.splitlines() if l.startswith("RESULT:")]
        return (last[0].split(":", 1)[1].strip() if last else "NO RESULT"), r.stdout

    # ---- driver ----------------------------------------------------------
    def run(self):
        todo = [j for j in self.jobs
                if self.state.get(self.key(j), {}).get("state") != "done"]
        if self.args.limit:
            todo = todo[:self.args.limit]
        keep_awake(True)
        print("%d job(s) to run, %.0f GB free, wake lock held\n"
              % (len(todo), free_gb()))
        prev_reserve = None
        for i, job in enumerate(todo, 1):
            k = self.key(job)
            t0, u0 = time.time(), unbiased_seconds()
            print("[%d/%d] %s  %s  @%s"
                  % (i, len(todo), job["comp"][:52], job["lang"],
                     time.strftime("%H:%M:%S")))
            # Reclaim BEFORE measuring.  This check used to run while the
            # previous job's ~17 GB of AE cache was still on disk, so it read
            # space that was about to come back and halted the batch on it.
            purged = purge_ae_cache()
            # What we just swept up IS the previous job's real cache use, so
            # the reserve model is checkable for free.  Reserving too little
            # truncates a render; reserving too much skips a job that would
            # have rendered.  Both have happened, so say when the model is off.
            if prev_reserve and purged > prev_reserve:
                print("  WARNING: last job's cache reached %.1f GB against a "
                      "%.1f GB reserve -- raise AE_CACHE_GB_PER_MPX"
                      % (purged, prev_reserve))
            prev_reserve = cache_gb(job)
            need = need_gb(job)
            have = free_gb()
            if have < need:
                # SKIP, do not break.  The 750-frame Range Analyzer jobs sit at
                # position 13 of 90; stopping there would strand the 77 behind
                # them, most of which fit comfortably.  Record as too_big so a
                # later --resume retries them once there is room (or once the
                # sequence format is compressed).
                print("  SKIPPED: needs ~%.0f GB (%dx%d, %d frames), "
                      "only %.0f GB free"
                      % (need, job.get("width", 0), job.get("height", 0),
                         job.get("frames", 0), have))
                self.state[k] = {"comp": job["comp"], "lang": job["lang"],
                                 "project": job["project"], "state": "too_big",
                                 "error": "needs %.0f GB, had %.0f" % (need, have)}
                self.save()
                continue
            rec = {"comp": job["comp"], "lang": job["lang"],
                   "project": job["project"], "state": "failed"}
            try:
                # Every exit from this block prints.  These three paths used to
                # `continue` in silence, so a failing job was indistinguishable
                # from a running one in the log -- the only tell was a missing
                # "done in" line.  That is how six 360 Tree jobs failed on
                # 10 Aug while the batch looked healthy, and why the log
                # monitor watching for trouble saw none.
                def fail(msg, seq_dir=None):
                    rec["error"] = msg
                    if seq_dir:
                        shutil.rmtree(seq_dir, ignore_errors=True)
                    print("  FAILED: %s, %.0f GB free" % (msg, free_gb()))
                    self.state[k] = rec
                    self.save()

                if not self.apply_language(job["project"], job["lang"]):
                    fail("apply failed"); continue
                seq, n = self.render(job)
                rec["frames"] = n
                if n < job["frames"] * 0.99:
                    fail("incomplete render: %d of %d" % (n, job["frames"]), seq)
                    continue
                out, err = self.encode(job, seq)
                shutil.rmtree(seq, ignore_errors=True)
                if not out:
                    fail("encode failed: %s" % err); continue
                rec["output"] = out
                rec["qc"], _ = self.qc(job, out)
                rec["state"] = "done"
                rec["seconds"] = round(time.time() - t0, 1)
                # awake_seconds is the honest render time; `seconds` is wall
                # clock and includes any sleep, which is how one 5-minute job
                # was recorded as 515.9 minutes.  Keep both: the difference is
                # the only proof the wake lock held.
                rec["awake_seconds"] = round(unbiased_seconds() - u0, 1)
                slept = rec["seconds"] - rec["awake_seconds"]
                print("  done in %.0fs, QC %s, %.0f GB free"
                      % (rec["awake_seconds"], rec["qc"], free_gb()))
                if slept > 60:
                    print("  WARNING: machine slept %.0f min inside this job "
                          "-- the wake lock did not hold" % (slept / 60))
            except Exception as e:                       # keep the batch alive
                rec["error"] = "%s: %s" % (type(e).__name__, e)
                print("  ERROR %s" % rec["error"])
            self.state[k] = rec
            self.save()

        keep_awake(False)
        done = [v for v in self.state.values() if v.get("state") == "done"]
        bad = [v for v in self.state.values() if v.get("state") != "done"]
        print("\n%d done, %d failed" % (len(done), len(bad)))
        if done:
            print("  average %.0fs per video"
                  % (sum(v.get("seconds", 0) for v in done) / len(done)))
            qc = {}
            for v in done:
                qc[v.get("qc", "?")] = qc.get(v.get("qc", "?"), 0) + 1
            print("  QC:", qc)
        for v in bad[:5]:
            print("  FAILED %s %s: %s" % (v["comp"][:40], v["lang"],
                                          v.get("error", "")[:70]))
        print("manifest: %s" % self.manifest_path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", default="jobs.json")
    ap.add_argument("--workbooks", default="workbooks")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--resume", action="store_true")
    ap.add_argument("--skip-apply", action="store_true",
                    help="reuse ae-work/<project>_<LANG>.aep from apply_all.py")
    Batch(ap.parse_args()).run()


if __name__ == "__main__":
    main()
