#!/usr/bin/env python3
"""Upload delivery/<LANG>/... to the matching frame.io folders, resumably.

The web UI is fine for a handful of files and hopeless for a few hundred: every
video has to land in the right language folder under the right product, and a
dropped browser tab loses the lot.  This mirrors the delivery tree into
frame.io over the V4 API instead, and records what it has done so a second run
uploads only what is new.

Auth comes from `frameio_auth.py` (Adobe IMS OAuth -- V4 dropped the legacy
developer tokens); set that up once, then this script never asks again.

    python scripts/frameio_auth.py                      # once
    python scripts/frameio_upload.py --probe            # what can we see?
    python scripts/frameio_upload.py --langs NL --dry-run
    python scripts/frameio_upload.py                    # everything
    python scripts/frameio_upload.py --verify           # repair unplayable assets
    python scripts/frameio_upload.py --share "First exports"

An upload is not finished when the bytes land; it is finished when the asset
is playable.  See `verify()` -- frame.io strands roughly a third of them at
status `uploaded`, and the only person who notices is the client.

Uploads go **per complete product deck**, not per video: a Champion product x
language whose EN master frames are not all cleared is held back whole, with a
frame-by-frame report of what it is waiting for.  Wolf Oil asked for that on
13 Aug ("a full deck of a product ready when launching for review") after
seeing frames 1, 3, 5 arrive without 2 and 4.  `--allow-partial` overrides;
`scripts/product_completeness.py` owns the rule and writes the report.

Everything this script uploads is stamped **Needs Review** (frame.io's own
review status field) unless `--no-status` says otherwise, so the client can
see at a glance what is waiting for them -- including a correction, which
uploads as a new asset and therefore goes back to Needs Review rather than
inheriting the Approved the old copy had.  `scripts/frameio_status.py` is
where that mechanism lives and how it is changed by hand.

The API is documented at https://next.developer.frame.io/platform/api-reference
(append .md to any page for the markdown version).
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frameio_auth import access_token, client_id                   # noqa: E402

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEL = os.path.join(BASE, "delivery")
API = "https://api.frame.io/v4"
PROJECT_NAME = "Wolf Oil - Video Localization 2026"
# Matching by name breaks the moment someone renames the project in the UI.
# The id is stable and visible in its URL: next.frame.io/project/<id>/...
PROJECT_ID = os.environ.get("FRAMEIO_PROJECT_ID",
                            "9998b530-ee03-40f0-ae9b-780aadc929b1")
STATE = os.path.join(BASE, "delivery", "_reports", "frameio_uploaded.json")
DRY = "(would create "        # marks a placeholder id during --dry-run
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
# 5 calls/second/account_user on the upload endpoint; stay under it
RATE_SLEEP = 0.25
# Frame.io sits behind a WAF that refuses the default `Python-urllib/3.x` with
# a bare nginx 403 -- no JSON, no 401, identical whether or not you send a
# token, which reads exactly like a broken credential.  Send a real one.
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36")


_TOKEN = [None]


def token():
    # cached for the run: refreshing per request would be a round trip each time
    if _TOKEN[0] is None:
        _TOKEN[0] = access_token()
    return _TOKEN[0]


def api(method, path, body=None, tries=4):
    url = path if path.startswith("http") else API + path
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(tries):
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Authorization", "Bearer " + token())
        req.add_header("Content-Type", "application/json")
        req.add_header("x-api-key", client_id())
        req.add_header("User-Agent", UA)
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:300]
            # An IMS access token lasts about an hour, and a full verify sweep
            # outlives that.  Drop the cached one and let frameio_auth spend
            # the refresh token rather than dying two thirds of the way in.
            if e.code == 401 and attempt < tries - 1:
                _TOKEN[0] = None
                continue
            # 429 is expected under the 5/s limit; anything else is real
            if e.code in (429, 500, 502, 503) and attempt < tries - 1:
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError("%s %s -> %s %s" % (method, url, e.code, detail))
        except urllib.error.URLError as e:
            if attempt < tries - 1:
                time.sleep(2 ** attempt)
                continue
            raise RuntimeError("%s %s -> %s" % (method, url, e))


def put_chunk(url, blob, ctype):
    """PUT one chunk to its presigned S3 URL.

    The signature covers `x-amz-acl` AND `Content-Type`, so both must be
    exactly what Frame.io signed with.  It signs the media type it inferred
    from the file name and hands it back on the create call, so echo that:
    sending `application/octet-stream` instead earns SignatureDoesNotMatch,
    a 403 that looks like an auth problem and is not.
    """
    req = urllib.request.Request(url, data=blob, method="PUT")
    req.add_header("x-amz-acl", "private")
    req.add_header("User-Agent", UA)
    req.add_header("Content-Type", ctype)
    with urllib.request.urlopen(req, timeout=900) as r:
        return r.status


def paged(path, key="data"):
    """V4 pagination is cursor-based; follow it until it runs out."""
    out, url = [], path
    while url:
        doc = api("GET", url)
        out.extend(doc.get(key) or [])
        nxt = (doc.get("links") or {}).get("next")
        url = nxt if nxt else None
    return out


# ---- discovery -----------------------------------------------------------
def find_targets():
    """account id, project id, and {LANG: folder id} for the six folders."""
    accounts = paged("/accounts")
    if not accounts:
        raise RuntimeError("this token can see no accounts")
    for acc in accounts:
        aid = acc["id"]
        for proj in paged("/accounts/%s/projects" % aid):
            if (proj["id"] != PROJECT_ID
                    and proj["name"].strip().lower() != PROJECT_NAME.lower()):
                continue
            root = proj.get("root_folder_id") or \
                api("GET", "/accounts/%s/projects/%s" % (aid, proj["id"]))\
                ["data"]["root_folder_id"]
            folders = {}
            for child in paged("/accounts/%s/folders/%s/children" % (aid, root)):
                if child.get("type") == "folder" and child["name"].upper() in LANGS:
                    folders[child["name"].upper()] = child["id"]
            return aid, proj["id"], root, folders
    raise RuntimeError("no project %r / %r under this token"
                       % (PROJECT_ID, PROJECT_NAME))


class Uploader:
    def __init__(self, account, dry, replace=False):
        self.account = account
        self.dry = dry
        self.replace = replace
        self.remote = {}                        # parent_id -> {name: file_id}
        self.folders = {}                       # (parent_id, name) -> id
        # Everything this run actually put on frame.io, so the review status
        # can be stamped on exactly those files and nothing else.  A
        # correction uploaded with --replace is a NEW asset id, so it lands
        # here too and goes back to "Needs Review" -- which is the point:
        # the reviewer must be told a file changed, not have it swapped out
        # underneath an "Approved" they already gave.
        self.new_ids = {}                       # file_id -> name
        os.makedirs(os.path.dirname(STATE), exist_ok=True)
        self.done = {}
        if os.path.exists(STATE):
            self.done = json.load(open(STATE, encoding="utf-8"))

    def save(self):
        with open(STATE, "w", encoding="utf-8") as fh:
            json.dump(self.done, fh, indent=1)

    def folder(self, parent, name):
        # A dry run hands back a placeholder rather than an id.  Nesting one
        # inside another (--subfolder, then the product folder under it) must
        # not try to list children of a string that is not a folder id.
        if self.dry and str(parent).startswith(DRY):
            return "%s%s)" % (DRY, name)
        k = (parent, name)
        if k in self.folders:
            return self.folders[k]
        for child in paged("/accounts/%s/folders/%s/children"
                           % (self.account, parent)):
            if child.get("type") == "folder":
                self.folders[(parent, child["name"])] = child["id"]
        if k in self.folders:
            return self.folders[k]
        if self.dry:
            return "%s%s)" % (DRY, name)
        doc = api("POST", "/accounts/%s/folders/%s/folders" % (self.account, parent),
                  {"data": {"name": name}})
        self.folders[k] = doc["data"]["id"]
        return self.folders[k]

    def remote_files(self, parent):
        if parent not in self.remote:
            m = {}
            for c in paged("/accounts/%s/folders/%s/children"
                           % (self.account, parent)):
                if c.get("type") != "folder":
                    m[c["name"]] = c["id"]
            self.remote[parent] = m
        return self.remote[parent]

    def upload(self, path, parent):
        size = os.path.getsize(path)
        name = os.path.basename(path)
        key = "%s|%s|%d" % (parent, name, size)
        # --replace: a re-render supersedes the copy the client is looking
        # at, so the new file goes up FIRST and only then is the old one
        # deleted -- never the other way round.  A file is skipped only when
        # the remote copy is the very one this state file says we uploaded;
        # the one blind spot is a re-render that lands on the identical byte
        # size, which will read as already-current.
        old = None
        if self.replace and not self.dry and not str(parent).startswith(DRY):
            old = self.remote_files(parent).get(name)
        if key in self.done and (old is None
                                 or self.done[key].get("id") == old):
            return "skipped"
        if self.dry:
            return "would upload %.1f MB" % (size / 1e6)
        doc = api("POST", "/accounts/%s/folders/%s/files/local_upload"
                  % (self.account, parent),
                  # name and file_size ONLY: media_type is a response field,
                  # and sending it earns a 422 "Unexpected field".
                  {"data": {"name": name, "file_size": size}})
        urls = doc["data"].get("upload_urls") or []
        if not urls:
            raise RuntimeError("no upload_urls returned for %s" % name)
        # The chunk sizes come back from the API and must be honoured exactly:
        # each presigned URL is signed for its own byte range.
        ctype = doc["data"].get("media_type") or "application/octet-stream"
        with open(path, "rb") as fh:
            for u in urls:
                put_chunk(u["url"], fh.read(u["size"]), ctype)
        self.done[key] = {"id": doc["data"]["id"], "name": name, "size": size}
        self.new_ids[doc["data"]["id"]] = name
        if old:
            api("DELETE", "/accounts/%s/files/%s" % (self.account, old))
            self.remote[parent][name] = doc["data"]["id"]
        self.save()
        time.sleep(RATE_SLEEP)
        return ("replaced %.1f MB" if old else "uploaded %.1f MB") % (size / 1e6)


def local_paths(root):
    """Every delivered video by file name, so a retry can find its bytes."""
    out = {}
    for dp, dirs, fs in os.walk(root):
        if "_pilots" in dp:
            continue
        for f in fs:
            if f.lower().endswith(".mp4"):
                out[f] = os.path.join(dp, f)
    return out


def walk_files(account, folder_id):
    out = []
    for c in paged("/accounts/%s/folders/%s/children" % (account, folder_id)):
        if c.get("type") == "folder":
            out += walk_files(account, c["id"])
        else:
            out.append((folder_id, c))
    return out


def verify(account, folders, root, tries=3, quiet=False):
    """A 200 on the PUT is not delivery.  Confirm every asset transcoded.

    Frame.io intermittently leaves an asset at `uploaded`: the bytes are all
    there and its own status endpoint says upload_complete, but no proxy is
    ever produced and the reviewer sees "Asset failed to load".  It hit 21 of
    51 files, scattered at random -- same sizes, same codec, same second as
    files that worked.  Deleting and re-uploading clears it every time.

    So the upload is not finished when the transfer is; it is finished when
    the asset is playable.  Anything else is a silent failure that only the
    client discovers, which is the one outcome worth engineering against.
    """
    paths = local_paths(root)
    fixed, lost, checked = [], [], 0
    for lang in LANGS:
        if lang not in folders:
            continue
        for parent, f in walk_files(account, folders[lang]):
            checked += 1
            for attempt in range(tries):
                st = api("GET", "/accounts/%s/files/%s" % (account, f["id"]))["data"]
                if st.get("status") == "transcoded":
                    break
                src = paths.get(f["name"])
                if not src:
                    lost.append(f["name"])       # nothing local to re-send
                    break
                if not quiet:
                    print("  retry %d/%d  %-52s (%s)"
                          % (attempt + 1, tries, f["name"][:52], st.get("status")))
                api("DELETE", "/accounts/%s/files/%s" % (account, f["id"]))
                size = os.path.getsize(src)
                doc = api("POST", "/accounts/%s/folders/%s/files/local_upload"
                          % (account, parent),
                          {"data": {"name": f["name"], "file_size": size}})
                d = doc["data"]
                with open(src, "rb") as fh:
                    for u in d["upload_urls"]:
                        put_chunk(u["url"], fh.read(u["size"]),
                                  d.get("media_type") or "application/octet-stream")
                f = d
                for _ in range(8):           # transcode is seconds, not minutes
                    time.sleep(15)
                    if api("GET", "/accounts/%s/files/%s"
                           % (account, d["id"]))["data"]["status"] == "transcoded":
                        break
                fixed.append(f["name"])
    return checked, fixed, lost


def make_share(account, project, folders, name, download=False):
    """One review link covering all six language folders.

    Sharing the FOLDERS rather than the files matters: everything rendered
    later appears in the same link, so the client is never sent a second URL
    and never sees a stale set.

    Defaults are review defaults -- comments on, downloading off, because
    these are unapproved first exports and a downloaded copy circulates.
    """
    data = {"type": "asset", "name": name, "access": "public",
            "commenting_enabled": True,
            "asset_ids": [folders[k] for k in LANGS if k in folders]}
    # Turning downloads OFF is a paid feature ("disable_share_downloads"), and
    # sending the field at all on a plan without it is a 422.  So we omit it
    # and the plan decides -- which on the current plan means reviewers CAN
    # download.  Say so rather than assume the link is view-only.
    if download:
        data["downloading_enabled"] = True
    doc = api("POST", "/accounts/%s/projects/%s/shares" % (account, project),
              {"data": data})
    return doc["data"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--langs", default=",".join(LANGS))
    ap.add_argument("--root", default=DEL)
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--probe", action="store_true",
                    help="print what the token can see, upload nothing")
    ap.add_argument("--verify", action="store_true",
                    help="re-upload anything that did not reach transcoded")
    ap.add_argument("--no-verify", action="store_true",
                    help="skip the post-upload check (not recommended)")
    ap.add_argument("--share", metavar="NAME",
                    help="create a public review link over the six folders")
    ap.add_argument("--allow-download", action="store_true",
                    help="let reviewers download from the share link")
    ap.add_argument("--with-projects", action="store_true",
                    help="also upload the .aep files under _projects/")
    ap.add_argument("--replace", action="store_true",
                    help="a same-name file already in the target folder is "
                         "superseded: upload the new one, then delete the "
                         "old (new first, so a failed upload deletes "
                         "nothing)")
    ap.add_argument("--allow-partial", action="store_true",
                    help="upload a product's frames even when its deck is "
                         "incomplete for that language.  The gate is ON by "
                         "default because a half-delivered product is what "
                         "the client asked us to stop doing; this is the "
                         "escape hatch for pushing one corrected frame into "
                         "a product that has since regressed.")
    ap.add_argument("--complete-only", action="store_true",
                    help="the completeness gate is ON by default; this only "
                         "re-arms it for a --subfolder run, which is "
                         "otherwise treated as a targeted comparison push")
    ap.add_argument("--status", default="in review", metavar="STATUS",
                    help="review status to stamp on everything this run "
                         "uploads (default 'in review' = frame.io's 'Needs "
                         "Review').  'none' leaves the field blank.  See "
                         "scripts/frameio_status.py.")
    ap.add_argument("--no-status", action="store_true",
                    help="do not touch the review status of uploaded files")
    ap.add_argument("--subfolder", metavar="NAME",
                    help="nest this run under <LANG>/<NAME>/ instead of "
                         "uploading straight into the language folder.  A "
                         "re-render carries the same filenames as the set "
                         "already up there, so this keeps the two side by "
                         "side for comparison rather than relying on how V4 "
                         "treats a same-name upload.")
    args = ap.parse_args()

    account, project, root, lang_folders = find_targets()
    print("account %s\nproject %s (root %s)" % (account, project, root))
    print("language folders:", ", ".join("%s=%s" % (k, v[:8])
                                         for k, v in sorted(lang_folders.items())))
    if args.share:
        sh = make_share(account, project, lang_folders, args.share,
                        args.allow_download)
        print("\nshare created: %s" % sh.get("name"))
        for k in ("access", "commenting_enabled", "downloading_enabled",
                  "expires_at", "id"):
            if k in sh:
                print("  %-20s %s" % (k, sh[k]))
        url = sh.get("short_url") or sh.get("url") or sh.get("view_url")
        print("  URL                  %s" % (url or json.dumps(sh)[:400]))
        return 0

    if args.verify:
        n, fixed, lost = verify(account, lang_folders, args.root)
        print("\nchecked %d asset(s), repaired %d" % (n, len(fixed)))
        for f in fixed:
            print("   fixed %s" % f)
        for f in lost:
            print("   NO LOCAL COPY, left as is: %s" % f)
        return 0

    if args.probe:
        return 0

    up = Uploader(account, args.dry_run, replace=args.replace)
    want = [l.strip().upper() for l in args.langs.split(",") if l.strip()]

    # ---- product-level completeness gate -------------------------------
    # Wolf Oil, 13 Aug: "Let's ensure the decks per product are complete at
    # the moment of launching for review."  Gating per VIDEO is what produced
    # the jumps between frames she is seeing, so the unit of delivery moves up
    # to the product x language.  A product that is already published is by
    # definition complete, so a corrected frame going back into it still
    # passes -- the gate only ever holds a deck that was never whole.
    # `--subfolder` is a side-by-side comparison push, not a launch, so it is
    # exempt.
    held, known = set(), set()
    gate_on = not args.allow_partial and (not args.subfolder
                                          or args.complete_only)
    if gate_on:
        try:
            from product_completeness import (held_products, known_products,
                                              product_of_delivery_name)
            held = held_products(want)
            known = known_products()
            if held:
                print("\ncompleteness gate: holding %d product x language "
                      "deck(s) (see delivery/_reports/product_completeness.csv)"
                      % len(held))
        except Exception as e:
            # Never let the gate be the reason nothing ships.  Say it failed
            # loudly and fall through to the old behaviour.
            print("WARNING: completeness gate unavailable (%s) -- uploading "
                  "everything, as before" % str(e)[:200])
            gate_on = False

    n, gated = 0, {}
    for lang in want:
        target = lang_folders.get(lang)
        if not target:
            print("%s: no folder in frame.io - skipping" % lang)
            continue
        src = os.path.join(args.root, lang)
        if not os.path.isdir(src):
            continue
        if args.subfolder:
            target = up.folder(target, args.subfolder)
        for dirpath, dirs, files in os.walk(src):
            # frame.io is a review surface; a 55 MB .aep cannot be played or
            # commented on there.  They are part of the contracted delivery,
            # so they stay in delivery/, but they are not what a reviewer
            # opens the link for.
            if not args.with_projects and "_projects" in dirs:
                dirs.remove("_projects")
            rel = os.path.relpath(dirpath, src)
            parent = target
            if rel != ".":
                for part in rel.replace("\\", "/").split("/"):
                    parent = up.folder(parent, part)
            for f in sorted(files):
                if gate_on and f.lower().endswith(".mp4"):
                    prod = product_of_delivery_name(f)
                    # Only products we hold an EN master deck for can be
                    # judged complete; a Wolf service video has no export set
                    # here and must not be blocked by a rule about Champion.
                    if prod in known and (prod, lang) in held:
                        gated[(prod, lang)] = gated.get((prod, lang), 0) + 1
                        continue
                res = up.upload(os.path.join(dirpath, f), parent)
                n += 1
                print("  %-4s %-58s %s" % (lang, f[:58], res))
    print("\n%d file(s) considered, %d recorded as uploaded" % (n, len(up.done)))
    if gated:
        total = sum(gated.values())
        print("\ncompleteness gate HELD %d file(s) across %d incomplete "
              "product x language deck(s):" % (total, len(gated)))
        for (prod, lang), c in sorted(gated.items()):
            print("  HELD %-4s %-34s %2d cleared frame(s) waiting on the rest"
                  % (lang, prod[:34], c))
        print("  why, frame by frame: delivery/_reports/product_completeness.csv")
        print("  to push anyway:      --allow-partial")

    # A delivered video with no status is indistinguishable from one the
    # client has already dealt with, which is exactly the complaint.  Stamp
    # what THIS run uploaded -- never the whole tree, because that would
    # reset statuses the client has already set.
    if up.new_ids and not args.dry_run and not args.no_status:
        try:
            from frameio_status import stamp_new           # noqa: E402
            stamp_new(account, project, up.new_ids, args.status)
        except Exception as e:
            # The bytes are delivered; a status that did not stick is a
            # nuisance, not a failed delivery.  Say so and carry on.
            print("WARNING: review status not set (%s).  Re-run: "
                  "python scripts/frameio_status.py --set %r --unset"
                  % (str(e)[:200], args.status))
    return 0


if __name__ == "__main__":
    sys.exit(main())
