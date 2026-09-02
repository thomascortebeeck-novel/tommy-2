"""Would adding the ENGLISH zones change the verdict?  Measure, do not assume.

The gate diffs each render against the EN master, so pixels differ both where
the translation now sits and where the English used to sit.  Only the six
translated positions were ever measured, so the English headline is outside
every zone and stays flagged on a video that is correct.

This merges the EN zones into one comp's unioned file, re-measures, and puts
the original back -- so it can run while a QC pass is in flight without
leaving the ledger judged against two different zone sets.

    python scripts/_probe_en_zone.py "<comp>" <LANG>
"""
import json
import os
import shutil
import subprocess
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)


def flagged_pct(comp, lang):
    r = subprocess.run([sys.executable, os.path.join(BASE, "scripts", "qc_eyeball.py"),
                        comp, lang, "257"], capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    for line in (r.stdout or "").splitlines():
        if "flagged" in line:
            return line.strip()
    return (r.stderr or "no output").strip()[:200]


def main():
    comp, lang = sys.argv[1], sys.argv[2]
    union = os.path.join(BASE, "qc_zones", comp + ".json")
    en = os.path.join(BASE, "run-logs", "_zones_by_lang", "EN", comp + ".json")
    if not os.path.exists(union) or not os.path.exists(en):
        sys.exit("need both %s and %s" % (union, en))

    backup = union + ".probe-backup"
    shutil.copy2(union, backup)
    try:
        u = json.load(open(union, encoding="utf-8"))
        e = json.load(open(en, encoding="utf-8"))
        before = len(u.get("zones", []))
        print("before: %d zone(s)   %s" % (before, flagged_pct(comp, lang)))

        seen = {json.dumps(z, sort_keys=True) for z in u.get("zones", [])}
        for z in e.get("zones", []):
            k = json.dumps(z, sort_keys=True)
            if k not in seen:
                seen.add(k)
                u["zones"].append(z)
        json.dump(u, open(union, "w", encoding="utf-8"), ensure_ascii=False)
        print("after : %d zone(s)   %s" % (len(u["zones"]), flagged_pct(comp, lang)))
    finally:
        shutil.move(backup, union)
        print("original zone file restored")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
