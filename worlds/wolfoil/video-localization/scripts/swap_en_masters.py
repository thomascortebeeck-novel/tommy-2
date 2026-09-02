"""Compare the freshly fetched EN export set against the one on disk, then swap.

The set in packages/EN-masters was pulled 12 Aug, two days before Julissa's
corrections, so it still shows the superseded artwork -- EN_CH_OEM SPECIFIC
5W-30 UHPD_0 reads "5W-30 HYDRO HD / MIXED HD FLEETS / DAIMLER TRUCK" where our
render correctly reads "5W-30 UHPD / GEMISCHTE FLEETS / DTFR".  QC judges every
render against these files, so a stale master is a false failure that no amount
of zone work can fix.

Swapping client-approved reference material is not a thing to do blind, so this
reports first: what changed, what is new (those fill the NO-MASTER verdicts),
and what the new set no longer has.  A master that DISAPPEARS is the dangerous
case -- it silently turns a judged video into NO-MASTER -- so it is listed
loudly and the old file is kept.

    python scripts/swap_en_masters.py                # report only
    python scripts/swap_en_masters.py --apply        # swap, keeping a backup
"""
import datetime
import hashlib
import os
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
OLD = os.path.join(BASE, "packages", "EN-masters")
NEW = os.path.join(BASE, "packages", "EN-masters-16aug")


def index(root):
    """{basename: (path, size)} -- Archive/ copies lose to the live one."""
    out = {}
    for dirpath, _dirs, files in os.walk(root):
        archived = os.sep + "Archive" + os.sep in dirpath + os.sep
        for f in files:
            if not f.lower().endswith(".mp4"):
                continue
            p = os.path.join(dirpath, f)
            if f in out and archived:
                continue
            out[f] = (p, os.path.getsize(p))
    return out


def head_hash(path, n=1 << 20):
    h = hashlib.sha1()
    with open(path, "rb") as fh:
        h.update(fh.read(n))
    return h.hexdigest()[:12]


def main():
    write = "--apply" in sys.argv
    if not os.path.isdir(NEW):
        sys.exit("no fetched set at %s" % NEW)
    old, new = index(OLD), index(NEW)
    print("old set: %d mp4   new set: %d mp4" % (len(old), len(new)))

    changed, added, gone, same = [], [], [], []
    for name, (np_, ns) in sorted(new.items()):
        if name not in old:
            added.append(name)
            continue
        op, os_ = old[name]
        if os_ != ns or head_hash(op) != head_hash(np_):
            changed.append((name, os_, ns))
        else:
            same.append(name)
    for name in sorted(old):
        if name not in new:
            gone.append(name)

    print("\nCHANGED (%d) -- these were being judged against superseded artwork:"
          % len(changed))
    for name, a, b in changed[:60]:
        print("    %-56s %8.1f MB -> %8.1f MB" % (name[:56], a / 1e6, b / 1e6))
    if len(changed) > 60:
        print("    ... and %d more" % (len(changed) - 60))

    print("\nNEW (%d) -- these fill NO-MASTER verdicts:" % len(added))
    for name in added[:40]:
        print("   ", name)
    if len(added) > 40:
        print("    ... and %d more" % (len(added) - 40))

    print("\nONLY IN THE OLD SET (%d) -- kept, dropping them would create "
          "NO-MASTER:" % len(gone))
    for name in gone[:40]:
        print("   ", name)
    if len(gone) > 40:
        print("    ... and %d more" % (len(gone) - 40))
    print("\nidentical: %d" % len(same))

    if not write:
        print("\nDRY RUN -- re-run with --apply to swap")
        return 0

    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    backup = os.path.join(BASE, "packages", "_EN-masters-pre%s" % stamp)
    os.makedirs(backup, exist_ok=True)
    n = 0
    for name, _a, _b in changed:
        op = old[name][0]
        shutil.copy2(op, os.path.join(backup, name))
        shutil.copy2(new[name][0], op)          # keep the old tree's layout
        n += 1
    # New files go beside the tree they belong to, mirroring the fetched layout.
    for name in added:
        rel = os.path.relpath(new[name][0], NEW)
        dst = os.path.join(OLD, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(new[name][0], dst)
        n += 1
    print("\nreplaced %d, added %d (%d files written); previous copies in %s"
          % (len(changed), len(added), n, backup))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
