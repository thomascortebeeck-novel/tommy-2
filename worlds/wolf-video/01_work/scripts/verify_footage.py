#!/usr/bin/env python3
"""verify_footage.py [PKGDIR] -- assert the restored footage is real AND complete.

Two failure modes, both seen for real on 2026-08-23:

1. A Dropbox path that does not resolve exactly (a non-breaking space in a
   filename, say) is served as an HTML preview page with HTTP 200, so
   `curl --fail` is happy and you get a 237 KB "mp4" that After Effects treats as
   missing footage. Size alone cannot tell those apart - check the magic bytes.

2. A file the project REFERENCES that the restore never placed is invisible to a
   checker that only grades the files present. "495383_Mechanic Garage Engine Oil
   Broken Car...mp4" came back inside the Navigation subfolder but NOT at the
   path Market Analyzer_2 looks for, and that comp rendered BLACK from 15s to the
   end - on the untouched EN master as well as the localized one. AE said so
   plainly in its own log ("Unable to Render: File Not Found"); nothing in this
   pipeline was reading it.

Exits non-zero if anything is a stub, implausibly small, or referenced-but-absent.
Run it before localizing and before trusting a render.
"""
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PKG = os.path.join(ROOT, "00_source", "aep_sources",
                   "EN_WL_AMF_2026_360 Tree_Connect pillar Package")
DEFAULT = os.path.join(PKG, "(Footage)")
PKG_REPORT = "WL_AMF_2026_360 Tree_Connect pillarReport.txt"

VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mxf"}
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".psd", ".ai", ".eps"}
MIN_VIDEO = 100 * 1024
MIN_IMAGE = 1024
MEDIA_RE = re.compile(r"\.(mov|mp4|mxf|m4v|png|jpg|jpeg|ai|psd|tif|tiff)$", re.I)

TAB = chr(9)
NL = chr(10)


def looks_like_html(head):
    h = head[:512].lstrip().lower()
    return h.startswith(b"<!doctype") or h.startswith(b"<html") or b"<head>" in h


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    base = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    if not os.path.isdir(base):
        print("MISSING footage root: " + base)
        return 1

    bad = n = 0
    present = set()
    for dirpath, _dirs, files in os.walk(base):
        for f in sorted(files):
            present.add(f.lower())
            p = os.path.join(dirpath, f)
            ext = os.path.splitext(f)[1].lower()
            if ext not in VIDEO_EXT and ext not in IMAGE_EXT:
                continue
            n += 1
            size = os.path.getsize(p)
            rel = os.path.relpath(p, base)
            with open(p, "rb") as fh:
                head = fh.read(512)
            if looks_like_html(head):
                print("HTML-STUB  %s  (%d bytes) -- re-download this file" % (rel, size))
                bad += 1
                continue
            floor = MIN_VIDEO if ext in VIDEO_EXT else MIN_IMAGE
            if size < floor:
                print("TOO-SMALL  %s  (%d bytes, expected > %d)" % (rel, size, floor))
                bad += 1

    report = os.path.join(os.path.dirname(os.path.normpath(base)), PKG_REPORT)
    if os.path.exists(report):
        txt = open(report, encoding="utf-8", errors="replace").read()
        refs = set()
        for tok in txt.replace(TAB, NL).split(NL):
            tok = tok.strip()
            if MEDIA_RE.search(tok):
                refs.add(os.path.basename(tok.replace(chr(92), "/")).lower())
        # Windows cannot store " : * ? < > | in a filename, so the collect step
        # writes them as underscores and the _WINFIX master relinks to that name
        # (EP. 3_ The Road Ahead - "Drive Your Progress"...). Accept the
        # sanitised form - otherwise this reports a permanent false MISSING, and
        # a checker that cries wolf is one people learn to ignore.
        illegal = re.compile('[' + re.escape('"*:<>?|') + ']')

        def resolved(name):
            if name in present:
                return True
            return illegal.sub("_", name) in present

        absent = sorted(r for r in refs if not resolved(r))
        if absent:
            print(NL + "REFERENCED BY THE PROJECT BUT NOT IN THE FOOTAGE TREE: %d"
                  % len(absent))
            for a in absent:
                print("  " + a)
            bad += len(absent)
        else:
            print(NL + "all %d referenced media files are present" % len(refs))
    else:
        print(NL + "NOTE: %s not found - cannot check for MISSING references"
              % PKG_REPORT)

    print(NL + "checked %d asset(s), %d bad" % (n, bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
