"""What is actually ON frame.io, measured against the 882-video target.

The uploader's own summary counts what IT considered this run -- "18 file(s)
considered, 511 recorded as uploaded" reads like success and can be produced by
a run that moved nothing.  This walks the six language folders on frame.io
instead and compares the filenames it finds against CH_VIDEO_TRACKER.csv, so
the number is the client's view, not the tool's bookkeeping.

Reuses frameio_upload.py's auth and paging so there is one token path, not two.

    python scripts/frameio_census.py            # summary per language
    python scripts/frameio_census.py --missing  # also name what is absent
"""
import csv
import os
import sys
import collections
import importlib.util

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]

spec = importlib.util.spec_from_file_location(
    "frameio_upload", os.path.join(BASE, "scripts", "frameio_upload.py"))
fio = importlib.util.module_from_spec(spec)
sys.argv = [sys.argv[0]]          # the module parses argv at import in some paths
spec.loader.exec_module(fio)


def delivery_name(comp, lang):
    """EN_CH_COOLANT_0 + NL -> NL_CH_COOLANT_0.mp4, the name Wolf sees."""
    stem = comp[3:] if comp.startswith("EN_") else comp
    return "%s_%s.mp4" % (lang, stem)


def main():
    show_missing = "--missing" in sys.argv or True
    account, project, root, folders = fio.find_targets()

    rows = list(csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                                    encoding="utf-8-sig")))
    comps = [r["Frame (EN comp)"].strip() for r in rows
             if r.get("Frame (EN comp)", "").strip()]

    print("frame.io project %s" % project)
    print("%-4s %8s %8s %8s   %s" % ("lang", "remote", "of 147", "missing", "extra"))
    total_have = 0
    missing_by_comp = collections.defaultdict(list)
    for lang in LANGS:
        fid = folders.get(lang)
        if not fid:
            print("%-4s  NO FOLDER" % lang)
            continue
        # walk_files yields (parent_folder_id, child), NOT (path, id) -- the
        # name lives in child["name"].  Reading the first element as a path
        # gives a set of folder ids, which matches nothing and reports a clean,
        # confident "0 of 882 on frame.io" no matter what is up there.
        names = set()
        for _parent, child in fio.walk_files(account, fid):
            n = child.get("name")
            if n:
                names.add(os.path.basename(n))
        # THE CLIENT NAME IS NOT THE RENDER NAME.  output/batch holds
        # EN_CH_COOLANT_0_NL.mp4; make_delivery renames it NL_CH_COOLANT_0.mp4
        # -- EN_ prefix dropped, language moved to the front.  Comparing render
        # names against the remote tree scores every file as absent and reads
        # as "0 of 882 delivered" no matter what is actually up there.
        want = {delivery_name(c, lang) for c in comps}
        have = want & names
        total_have += len(have)
        for c in comps:
            if delivery_name(c, lang) not in names:
                missing_by_comp[c].append(lang)
        extra = len(names) - len(have)
        print("%-4s %8d %8d %8d   %d" %
              (lang, len(names), len(have), len(want) - len(have), extra))

    print("\nCHAMPION ON FRAME.IO: %d of %d" % (total_have, len(comps) * len(LANGS)))
    if show_missing and missing_by_comp:
        print("\nnot on frame.io (%d comps):" % len(missing_by_comp))
        for c in sorted(missing_by_comp):
            print("    %-52s %s" % (c, ",".join(sorted(missing_by_comp[c]))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
