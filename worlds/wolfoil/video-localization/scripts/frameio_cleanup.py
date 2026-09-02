#!/usr/bin/env python3
"""Delete frame.io assets older than a cutoff -- keep the fresh delivery.

Thomas, 13 Aug: "remove any old assets, only keep the ones created
yesterday and last night/morning".  Cutoff therefore 2026-08-12T00:00Z:
anything created before it goes, anything on/after it stays.

    python scripts/frameio_cleanup.py            # list what WOULD go
    python scripts/frameio_cleanup.py --delete   # actually delete
"""
import argparse
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frameio_upload import api, paged, find_targets      # noqa: E402

CUTOFF = "2026-08-12T00:00:00"


def walk(account, folder_id, path=""):
    out = []
    for c in paged("/accounts/%s/folders/%s/children" % (account, folder_id)):
        p = path + "/" + c.get("name", "?")
        if c.get("type") == "folder":
            out += walk(account, c["id"], p)
        else:
            out.append({"id": c["id"], "path": p,
                        "created": c.get("inserted_at")
                        or c.get("created_at") or "?"})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--delete", action="store_true")
    a = ap.parse_args()
    account, _proj, root, _folders = find_targets()
    files = walk(account, root)
    old = [f for f in files if f["created"] != "?" and f["created"] < CUTOFF]
    fresh = len(files) - len(old)
    unknown = [f for f in files if f["created"] == "?"]
    print("frame.io files: %d total | keep (>= %s): %d | old: %d | no-date: %d"
          % (len(files), CUTOFF[:10], fresh, len(old), len(unknown)))
    for f in sorted(old, key=lambda x: x["path"]):
        print("  OLD %s  %s" % (f["created"][:10], f["path"]))
    if not a.delete:
        print("\n(listing only -- rerun with --delete to remove the OLD set)")
        return 0
    gone = 0
    for f in old:
        try:
            api("DELETE", "/accounts/%s/files/%s" % (account, f["id"]))
            gone += 1
        except Exception as e:
            print("  FAILED delete %s: %s" % (f["path"], str(e)[:80]))
    print("deleted %d/%d old file(s)" % (gone, len(old)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
