#!/usr/bin/env python3
"""Remove the pre-10-Aug folders from frame.io, once their files are safe.

The first 126 files went up in a flat `<LANG>/<product>/` tree plus a dated
`2026-08-10 R4a re-render` folder.  Wolf Oil then asked for
`<LANG>/CH product/...` and `<LANG>/WOLF service/...`, so both layouts are
now sitting in the same language folder and the client sees each video twice.

Deleting from frame.io cannot be undone from here, so nothing goes until its
file name is confirmed present under the new tree.  Anything not confirmed is
listed and left alone -- an orphan is a much cheaper mistake than a deletion.

    python scripts/frameio_prune_old.py               # report only
    python scripts/frameio_prune_old.py --delete      # do it
"""
import argparse
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(BASE, "scripts"))
from frameio_upload import api, paged, find_targets, LANGS   # noqa: E402

# Imported, never retyped.  This set is what separates a CURRENT folder from a
# superseded one, and this script DELETES from frame.io -- a category missing
# here would be read as the old flat layout and queued for deletion.
from make_delivery import CATEGORIES                        # noqa: E402

KEEP = set(CATEGORIES)


def children(account, folder):
    return list(paged("/accounts/%s/folders/%s/children" % (account, folder)))


def files_under(account, folder):
    out = []
    for c in children(account, folder):
        if c.get("type") == "folder":
            out += files_under(account, c["id"])
        else:
            out.append(c)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--delete", action="store_true")
    args = ap.parse_args()

    account, project, root, lang_folders = find_targets()
    total_old, total_del, unsafe = 0, 0, []

    for lang in LANGS:
        fid = lang_folders.get(lang)
        if not fid:
            continue
        top = children(account, fid)
        keep_names = {c["name"] for c in top
                      if c.get("type") == "folder" and c["name"] in KEEP}
        if not keep_names:
            print("%s: new tree not present, skipping entirely" % lang)
            continue
        # every file name that already lives under the new tree
        safe = set()
        for c in top:
            if c.get("type") == "folder" and c["name"] in KEEP:
                safe |= {f["name"] for f in files_under(account, c["id"])}

        for c in top:
            if c.get("type") != "folder" or c["name"] in KEEP:
                continue
            fs = files_under(account, c["id"])
            total_old += len(fs)
            missing = [f["name"] for f in fs if f["name"] not in safe]
            if missing:
                unsafe.append((lang, c["name"], len(fs), missing[:3]))
                continue
            print("%s  %-34s %3d file(s) all present in the new tree%s"
                  % (lang, c["name"][:34], len(fs),
                     "" if args.delete else "   [would delete]"))
            if args.delete:
                api("DELETE", "/accounts/%s/folders/%s" % (account, c["id"]))
                total_del += len(fs)

    print("\n%d file(s) in old-layout folders" % total_old)
    if args.delete:
        print("%d deleted" % total_del)
    for lang, name, n, sample in unsafe:
        print("KEPT %s/%s (%d files): not found under the new tree, e.g. %s"
              % (lang, name, n, ", ".join(sample)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
