#!/usr/bin/env python3
"""Refresh CH_VIDEO_TRACKER.csv from what is actually on frame.io.

The tracker is what Thomas reads to know where each of the 882 videos stands,
so it has to say three different things accurately and never guess:

  ON FRAME.IO (…, not QC'd)          the byte-identical file is in the ledger
  ON FRAME.IO (…) PRE-FIX …          up there, but a re-render will replace it
  uploading to frame.io              in the push, not confirmed landed yet
  not rendered yet                   no file on disk

Two inputs, both facts rather than intentions:

  run-logs/push_all_status.csv       build_push_manifest's CURRENT / PRE-FIX /
                                     MISSING call per frame-language
  delivery/_reports/frameio_uploaded.json
                                     frameio_upload's own ledger

Uploaded means a ledger entry with THIS filename AND THIS size.  Name alone
would call a superseded pre-fix upload "on frame.io" while the corrected file
is still queued -- which is the exact confusion this run exists to avoid.

Re-runnable: run it again as the push progresses and the cells firm up.

    python scripts/tracker_mark_uploaded.py
    python scripts/tracker_mark_uploaded.py --note "17 Aug"

NOT "cleared".  The existing vocabulary has ON FRAME.IO (cleared), meaning the
QC gate passed it.  These went up with --no-qc so Wolf could start reviewing
today, and a later reader needs that distinction more than a tidy status.
"""
import argparse
import csv
import datetime
import json
import os
import re
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
TRACKER = os.path.join(BASE, "CH_VIDEO_TRACKER.csv")
STATUS = os.path.join(BASE, "run-logs", "push_all_status.csv")
LEDGER = os.path.join(BASE, "delivery", "_reports", "frameio_uploaded.json")
LANGS = ("NL", "FR", "ES", "IT", "DE", "RU")
# The notes that mean a GATE is holding the frame, as build_push_manifest
# writes them.  Everything else in that column is context, not a blocker.
GATE_HOLDS = ("copy lost at import", "text past frame edge (R9.3)",
              "heading paint failed")
SAN = lambda s: re.sub(r'[\\/:*?"<>|]', "_", s)


def delivery_name(comp, lang):
    """EN_CH_COOLANT_0 + NL -> NL_CH_COOLANT_0.mp4 (R1: swap the token)."""
    stem = comp[3:] if comp.startswith("EN_") else comp
    return "%s_%s.mp4" % (lang, SAN(stem))


def uploaded_set():
    """{(name, size)} the ledger can vouch for."""
    if not os.path.exists(LEDGER):
        return set()
    doc = json.load(open(LEDGER, encoding="utf-8"))
    return {(v.get("name"), v.get("size")) for v in doc.values()
            if isinstance(v, dict)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--note", default=datetime.date.today().isoformat())
    ap.add_argument("--manifest", default="",
                    help="the push manifest: EXACTLY what is being uploaded. "
                         "Frames outside it are reported as on disk but not "
                         "sent, never as 'uploading'.")
    args = ap.parse_args()

    # Without this, every frame on disk looks like part of the push.  That is
    # how 776 cells came to read "uploading to frame.io" for a push that was
    # then narrowed to two folders -- a tracker saying something is on its way
    # to the client when nothing is sending it.
    inpush = None
    if args.manifest:
        mp = args.manifest if os.path.isabs(args.manifest) \
            else os.path.join(BASE, args.manifest)
        inpush = {(SAN(r["comp"]), r["lang"])
                  for r in json.load(open(mp, encoding="utf-8")).values()}

    if not os.path.exists(STATUS):
        sys.exit("no %s -- run scripts/build_push_manifest.py first" % STATUS)
    status = {}
    for r in csv.DictReader(open(STATUS, encoding="utf-8-sig")):
        status[(SAN(r["comp"]), r["lang"])] = r
    up = uploaded_set()

    with open(TRACKER, encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))
    cols = list(rows[0].keys())

    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    bdir = os.path.join(BASE, "run-logs", "_tracker_backups")
    os.makedirs(bdir, exist_ok=True)
    shutil.copy2(TRACKER, os.path.join(bdir, "CH_VIDEO_TRACKER_%s.csv" % stamp))

    tally = {}
    touched = 0
    for r in rows:
        comp = r.get("Frame (EN comp)", "").strip()
        key = SAN(comp)
        if not any((key, l) in status for l in LANGS):
            continue
        touched += 1
        notes = []
        for lang in LANGS:
            st = status.get((key, lang))
            if st is None:
                continue
            state, why = st["state"], st["note"]
            if state == "MISSING":
                cell = "not rendered yet"
            else:
                src = os.path.join(BASE, "output", "batch", lang,
                                   "%s_%s.mp4" % (key, lang))
                size = os.path.getsize(src) if os.path.exists(src) else -1
                landed = (delivery_name(comp, lang), size) in up
                sending = inpush is None or (key, lang) in inpush
                if not landed and not sending:
                    # HELD means a GATE stopped it, not merely "not in this
                    # push".  The status note is filled in for every state --
                    # "unchanged by the copy fix" is a reason to be relaxed,
                    # not a hold -- so match the gate reasons explicitly or
                    # 500 untouched frames read as blocked.
                    cell = ("HELD: %s - not uploaded" % why) if why in GATE_HOLDS \
                        else "rendered - not uploaded yet"
                elif not landed:
                    cell = "uploading to frame.io (%s)" % args.note
                elif not sending:
                    # Already up there from an earlier delivery.  Stamping it
                    # with today's date would tell Thomas it is part of the
                    # set he is asking Wolf to approve, which it is not.
                    cell = "ON FRAME.IO (earlier upload)" + \
                        (" - PRE-FIX, will be replaced" if state == "PRE-FIX" else "")
                elif state == "PRE-FIX":
                    cell = "ON FRAME.IO (%s) - PRE-FIX, will be replaced" % args.note
                else:
                    cell = "ON FRAME.IO (%s, not QC'd)" % args.note
            if state == "PRE-FIX":
                notes.append("%s: %s" % (lang, why))
            r[lang] = cell
            tally[cell.split(" -")[0].split(" (")[0]] = \
                tally.get(cell.split(" -")[0].split(" (")[0], 0) + 1
        if notes:
            r["Issues / notes"] = " | ".join(notes)

    with open(TRACKER, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)

    print("%d frame(s) refreshed" % touched)
    for k in sorted(tally):
        print("  %-28s %4d" % (k, tally[k]))
    print("backup: run-logs/_tracker_backups/CH_VIDEO_TRACKER_%s.csv" % stamp)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
