"""One-line answer to "where is the batch?".

Reads renders/_batch.log (progress + timings) and the job manifest (durable
state).  Safe to run while a batch is rendering -- it only reads.

    python scripts/batch_status.py
    python scripts/batch_status.py --watch      # refresh every 30 s
"""
import argparse
import json
import os
import re
import shutil
import sys
import time
from statistics import median

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOG = os.path.join(BASE, "renders", "_batch.log")


def read_log():
    """Return (current_index, total, current_label, [seconds...]) for the run
    that is live now -- i.e. everything after the last batch header."""
    if not os.path.exists(LOG):
        return None
    lines = open(LOG, encoding="utf-8", errors="replace").read().splitlines()
    start = 0
    for i, l in enumerate(lines):
        if re.search(r"job\(s\) to run", l):
            start = i
    cur = tot = None
    label = ""
    secs = []
    qc = {}
    pending = None
    for l in lines[start:]:
        m = re.match(r"^\[(\d+)/(\d+)\]\s+(.*?)\s\s+(\w+)", l)
        if m:
            cur, tot = int(m.group(1)), int(m.group(2))
            label = "%s  %s" % (m.group(3), m.group(4))
            pending = True
            continue
        d = re.match(r"^\s+done in (\d+)s, QC ([^,]+),", l)
        if d:
            secs.append(int(d.group(1)))
            qc[d.group(2)] = qc.get(d.group(2), 0) + 1
            pending = False
    return cur, tot, label, secs, qc, pending


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--watch", action="store_true")
    ap.add_argument("--every", type=int, default=30)
    args = ap.parse_args()
    while True:
        r = read_log()
        if not r:
            print("no batch log yet")
            return 0
        cur, tot, label, secs, qc, pending = r
        free = shutil.disk_usage(BASE).free / 1e9
        if not secs:
            print("[%s] %s/%s starting: %s" % (time.strftime("%H:%M:%S"),
                                               cur, tot, label))
        else:
            med = median(secs)
            left = (tot - len(secs)) * med / 60
            eta = time.strftime("%H:%M", time.localtime(time.time() + left * 60))
            print("[%s] %d/%d done  median %.1f min  "
                  "left %d jobs ~%.0f min (ETA %s)  %.0f GB free"
                  % (time.strftime("%H:%M:%S"), len(secs), tot, med / 60,
                     tot - len(secs), left, eta, free))
            print("        now: %s%s" % (label, "  (rendering)" if pending else ""))
            print("        QC: " + ", ".join("%s %d" % (k, v)
                                             for k, v in sorted(qc.items())))
        if not args.watch:
            return 0
        time.sleep(args.every)


if __name__ == "__main__":
    sys.exit(main())
