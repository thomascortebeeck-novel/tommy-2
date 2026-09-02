#!/usr/bin/env python3
"""Review status on frame.io videos -- set it, read it back, in bulk.

Julissa asked for statuses on the videos ("In Review, Feedback, Approved") so a
reviewer can tell at a glance which files still need their eyes, especially
after we re-upload a correction.  Frame.io V4 has this natively and we were not
using it.

WHAT THE API ACTUALLY OFFERS (probed on our own account, 13 Aug 2026 -- not
from memory, and not what the V2 API had):

  * The file object has NO review-status field.  Its `status` is the transcode
    state (`uploaded` / `transcoded`) and `PATCH /files/{id}` accepts only
    `name`.  Anyone reaching for `asset.status = "approved"` is remembering V2.
  * Review status lives in **metadata**.  Every account is seeded with a
    built-in, editable field definition called **Status**, of type `select`,
    with exactly three options:

        Needs Review (#f99fa1)   In Progress (#009cff)   Approved (#00b564)

    It is `mutable: true`, unlike the 36 read-only technical fields (codec,
    duration, ...) that sit beside it.  This is the same field the web UI
    exposes as the Status column, so anything we set here is what a reviewer
    sees and can change back.
  * Read:   GET  /accounts/{a}/files/{f}/metadata
            ...or in bulk, GET /accounts/{a}/folders/{f}/children?include=metadata
            (one call per folder instead of one per file).
  * Write:  PATCH /accounts/{a}/projects/{p}/metadata/values
            {"data": {"file_ids": [...],
                      "values": [{"field_definition_id": <Status>,
                                  "value": ["<option uuid>"]}]}}
            Select values go as a LIST of option UUIDs, never the display name.

So our three-state vocabulary maps onto Frame.io's three built-ins:

    IN REVIEW  -> Needs Review    we have delivered it, it is the client's move
    FEEDBACK   -> In Progress     comments received, we are fixing it
    APPROVED   -> Approved        signed off

USAGE

    python scripts/frameio_status.py --probe            # field + option ids
    python scripts/frameio_status.py --list --langs NL  # what is set now
    python scripts/frameio_status.py --list --unset     # only the blanks
    python scripts/frameio_status.py --set "in review" --file NL_CH_COOLANT_8.mp4
    python scripts/frameio_status.py --set "in review" --langs NL --match COOLANT
    python scripts/frameio_status.py --set "in review" --unset      # new files only
    python scripts/frameio_status.py --set approved --folder <folder_id>

Every selecting run prints what it matched and `--dry-run` changes nothing.
A `--set` verifies by reading the metadata back afterwards, because a 200 on a
PATCH is not evidence that the value stuck -- the same rule the uploader learned
about transcodes.
"""
import argparse
import json
import os
import re
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frameio_upload import api, paged, find_targets, LANGS   # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(BASE, "delivery", "_reports", "frameio_status.json")
FIELD_NAME = "Status"
BATCH = 50                     # file ids per bulk PATCH
RATE_SLEEP = 0.25

# Our words -> the display name Frame.io actually stores.  Aliases exist
# because the client says "In Review" and the API says "Needs Review", and
# nobody should have to remember which.
ALIASES = {
    "in review": "Needs Review",
    "needs review": "Needs Review",
    "review": "Needs Review",
    "delivered": "Needs Review",
    "feedback": "In Progress",
    "in progress": "In Progress",
    "fixing": "In Progress",
    "wip": "In Progress",
    "approved": "Approved",
    "approve": "Approved",
    "ok": "Approved",
}
CLEAR = ("none", "clear", "unset", "")


# ---- the Status field ----------------------------------------------------
class StatusField(object):
    """The account's `Status` select definition, resolved by NAME.

    Ids are per-account and would rot the moment this ran anywhere else, so
    nothing here is hardcoded -- but they are fetched once per run.
    """

    def __init__(self, account):
        self.account = account
        self.field = None
        for d in paged("/accounts/%s/metadata/field_definitions" % account):
            if d.get("name") == FIELD_NAME and d.get("field_type") == "select":
                self.field = d
                break
        if not self.field:
            raise RuntimeError(
                "no mutable '%s' select field on this account -- run --probe "
                "and look at what is there" % FIELD_NAME)
        if not self.field.get("mutable"):
            raise RuntimeError("'%s' is a read-only system field on this "
                               "account; it cannot be set" % FIELD_NAME)
        self.id = self.field["id"]
        self.options = {}                       # display_name -> option id
        for o in (self.field.get("field_configuration") or {}).get("options") or []:
            self.options[o["display_name"]] = o["id"]
        self.by_id = dict((v, k) for k, v in self.options.items())

    def resolve(self, word):
        """'in review' -> the option uuid.  None means 'clear the field'."""
        w = (word or "").strip()
        if w.lower() in CLEAR:
            return None
        want = ALIASES.get(w.lower(), w)
        for name, oid in self.options.items():
            if name.lower() == want.lower():
                return oid
        raise SystemExit(
            "unknown status %r.  This account's Status options are: %s\n"
            "(aliases accepted: %s)"
            % (word, ", ".join(sorted(self.options)),
               ", ".join(sorted(ALIASES))))

    def read(self, meta):
        """Pull the Status display name out of a file's metadata list."""
        for m in meta or []:
            if m.get("field_definition_id") != self.id:
                continue
            v = m.get("value")
            if isinstance(v, list):
                v = v[0] if v else None
            if isinstance(v, dict):
                v = v.get("id") or v.get("display_name")
            if v is None:
                return None
            return self.by_id.get(v, str(v))
        return None


# ---- discovery -----------------------------------------------------------
def walk(account, folder_id, prefix=""):
    """Every file under a folder, with its metadata and its path.

    `include=metadata` is what makes reading ~450 statuses one call per folder
    instead of one per file.
    """
    out = []
    for c in paged("/accounts/%s/folders/%s/children?include=metadata"
                   % (account, folder_id)):
        name = c.get("name", "")
        if c.get("type") == "folder":
            out += walk(account, c["id"], prefix + name + "/")
        else:
            c["_path"] = prefix + name
            out.append(c)
    return out


def collect(account, folders, langs, folder_id=None):
    files = []
    if folder_id:
        files = walk(account, folder_id, "")
        return files
    for lang in langs:
        if lang not in folders:
            print("%s: no folder in frame.io - skipping" % lang)
            continue
        files += walk(account, folders[lang], lang + "/")
    return files


def select(files, field, args):
    """Apply --file / --match / --unset / --is to the collected list."""
    want_names = set(x.lower() for x in (args.file or []))
    out = []
    for f in files:
        if want_names:
            if (f["name"].lower() not in want_names
                    and f["id"].lower() not in want_names
                    and os.path.splitext(f["name"])[0].lower() not in want_names):
                continue
        if args.match and not re.search(args.match, f["_path"], re.I):
            continue
        cur = field.read(f.get("metadata"))
        f["_status"] = cur
        if args.unset and cur is not None:
            continue
        if args.is_ and (cur or "").lower() != ALIASES.get(
                args.is_.lower(), args.is_).lower():
            continue
        out.append(f)
    return out


# ---- writing -------------------------------------------------------------
def set_status(account, project, field, files, option_id, dry=False):
    """Bulk PATCH, then read back.  A 200 is not evidence; the read is."""
    ids = [f["id"] for f in files]
    if dry:
        return 0, []
    value = [option_id] if option_id else []
    done = 0
    for i in range(0, len(ids), BATCH):
        chunk = ids[i:i + BATCH]
        api("PATCH", "/accounts/%s/projects/%s/metadata/values"
            % (account, project),
            {"data": {"file_ids": chunk,
                      "values": [{"field_definition_id": field.id,
                                  "value": value}]}})
        done += len(chunk)
        time.sleep(RATE_SLEEP)
    # verify -- per file, because this is the only proof the value landed
    bad = []
    for f in files:
        doc = api("GET", "/accounts/%s/files/%s/metadata" % (account, f["id"]))
        got = field.read((doc.get("data") or {}).get("metadata"))
        want = field.by_id.get(option_id) if option_id else None
        if got != want:
            bad.append((f["name"], got, want))
    return done, bad


def record(files, status):
    """Remember what we stamped, so a later run can tell new from re-stamped."""
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    doc = {}
    if os.path.exists(STATE):
        try:
            doc = json.load(open(STATE, encoding="utf-8"))
        except ValueError:
            doc = {}
    now = time.strftime("%Y-%m-%dT%H:%M:%S")
    for f in files:
        doc[f["id"]] = {"name": f["name"], "status": status, "at": now}
    with open(STATE, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=1)


# ---- the delivery-flow hook ---------------------------------------------
def stamp_new(account, project, ids, status="Needs Review", quiet=False):
    """Set `status` on freshly uploaded files.  Called by frameio_upload.py.

    Kept here rather than in the uploader so there is exactly one place that
    knows how Frame.io stores a status.  Returns (n_set, problems).
    """
    if not ids:
        return 0, []
    field = StatusField(account)
    oid = field.resolve(status)
    files = [{"id": i, "name": n} for i, n in ids.items()] \
        if isinstance(ids, dict) else [{"id": i, "name": i} for i in ids]
    n, bad = set_status(account, project, field, files, oid)
    record(files, field.by_id.get(oid))
    if not quiet:
        print("status: %d file(s) -> %s%s"
              % (n, field.by_id.get(oid),
                 "" if not bad else "  (%d did NOT take)" % len(bad)))
    return n, bad


def main():
    ap = argparse.ArgumentParser(
        description="read and set the frame.io review Status on delivered videos")
    ap.add_argument("--probe", action="store_true",
                    help="print the account's Status field and its options")
    ap.add_argument("--list", action="store_true",
                    help="print the current status of every matched file")
    ap.add_argument("--set", metavar="STATUS",
                    help="in review | feedback | approved | none")
    ap.add_argument("--langs", default=",".join(LANGS))
    ap.add_argument("--folder", metavar="ID",
                    help="a frame.io folder id; overrides --langs")
    ap.add_argument("--file", action="append", metavar="NAME_OR_ID",
                    help="one file by name or id (repeatable)")
    ap.add_argument("--match", metavar="REGEX",
                    help="regex against '<LANG>/<folders>/<name>'")
    ap.add_argument("--unset", action="store_true",
                    help="only files that have no status yet -- this is what "
                         "makes a re-run cheap and idempotent")
    ap.add_argument("--is", dest="is_", metavar="STATUS",
                    help="only files currently at this status")
    ap.add_argument("--limit", type=int, default=0,
                    help="stop after N files (use 1 to test a write)")
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()

    account, project, root, folders = find_targets()
    field = StatusField(account)

    if args.probe:
        print("account  %s" % account)
        print("project  %s" % project)
        print("field    %-10s id=%s  type=%s  mutable=%s"
              % (field.field["name"], field.id, field.field["field_type"],
                 field.field.get("mutable")))
        print("options:")
        for name, oid in field.options.items():
            alias = sorted(k for k, v in ALIASES.items() if v == name)
            print("  %-14s %s   <- %s" % (name, oid, ", ".join(alias)))
        print("\nwrite endpoint  PATCH /accounts/%s/projects/%s/metadata/values"
              % (account, project))
        return 0

    if not args.list and not args.set:
        print("nothing to do: pass --list, --set or --probe")
        return 2

    langs = [l.strip().upper() for l in args.langs.split(",") if l.strip()]
    files = collect(account, folders, langs, args.folder)
    files = select(files, field, args)
    files.sort(key=lambda f: f["_path"])
    if args.limit:
        files = files[:args.limit]

    if not files:
        print("no files matched")
        return 1

    if args.list or args.dry_run:
        for f in files:
            print("  %-16s %s" % (f.get("_status") or "-", f["_path"]))
        tally = {}
        for f in files:
            k = f.get("_status") or "(none)"
            tally[k] = tally.get(k, 0) + 1
        print("\n%d file(s):" % len(files),
              ", ".join("%s=%d" % (k, tally[k]) for k in sorted(tally)))

    if not args.set:
        return 0

    oid = field.resolve(args.set)
    label = field.by_id.get(oid) or "(cleared)"
    if args.dry_run:
        print("\nDRY RUN: would set %d file(s) to %s" % (len(files), label))
        return 0

    print("\nsetting %d file(s) to %s ..." % (len(files), label))
    n, bad = set_status(account, project, field, files, oid)
    record(files, label)
    print("%d file(s) written, %d verified wrong" % (n, len(bad)))
    for name, got, want in bad[:10]:
        print("  MISMATCH %-52s got %r want %r" % (name[:52], got, want))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
