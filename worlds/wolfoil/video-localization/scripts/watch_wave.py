"""Emit the stage transitions of the newest wave, one line per event.

Polls instead of tailing.  A `tail -f` on the wave's SUMMARY.txt holds the file
open, every Add-Content in the driver throws GetContentWriterIOError, and the
summary stops at line 2 while the wave runs on for hours -- the log looks like
a dead wave and the wave looks fine.  This opens, reads, closes.

    python scripts/watch_wave.py [glob] [poll-seconds]
"""
import glob
import os
import re
import sys
import time

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

KEEP = re.compile(
    r"job\(s\) queued|render pass|LANGUAGE GAP|nothing to render|qc exit|"
    r"=== .*(starting|done)|previous wave clear|zones unioned|TOTAL|"
    r"blocked off-screen|PASS|FAIL|still waiting|waiting for")


def read_text(path):
    """PowerShell writes UTF-16LE; read as UTF-8 it is a wall of NULs."""
    with open(path, "rb") as fh:
        raw = fh.read()
    for bom, enc in ((b"\xff\xfe", "utf-16-le"), (b"\xfe\xff", "utf-16-be"),
                     (b"\xef\xbb\xbf", "utf-8-sig")):
        if raw.startswith(bom):
            return raw.decode(enc, "replace")
    if len(raw) > 1 and raw[1] == 0:
        return raw.decode("utf-16-le", "replace")
    return raw.decode("utf-8", "replace")


def main():
    pattern = sys.argv[1] if len(sys.argv) > 1 else "run-logs/wave*_2*/SUMMARY.txt"
    poll = int(sys.argv[2]) if len(sys.argv) > 2 else 60
    seen = set()
    while True:
        files = sorted(glob.glob(pattern), key=os.path.getmtime)
        for path in files[-2:]:            # newest two: the handover overlaps
            try:
                text = read_text(path)
            except (OSError, IOError):
                continue                   # mid-write; next poll gets it
            for line in text.splitlines():
                line = line.strip().lstrip("﻿")
                if not line or line in seen or not KEEP.search(line):
                    continue
                seen.add(line)
                print(line, flush=True)
        time.sleep(poll)


if __name__ == "__main__":
    raise SystemExit(main())
