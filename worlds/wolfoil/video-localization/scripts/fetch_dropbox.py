#!/usr/bin/env python3
r"""Fetch selected folders out of a Dropbox share, without taking the whole thing.

Wolf Oil sends Collect Files packages as one shared folder.  The 10 Aug drop is
50 GB, and 46 GB of that is source video footage the localisation never touches
-- we replace text, we never re-grade a background clip.  The artwork that
actually blocks our renders (logos, icons, navigation, infographics) is under a
gigabyte.  Dropbox has no way to exclude a subtree from a download, so this
walks in and takes the parts named in a manifest instead.

A `dl=1` link to a folder returns a zip of its CONTENTS (no wrapping directory),
so each entry unpacks into a destination folder we name ourselves; that is what
keeps the (Footage)/Assets/... layout the .aep expects.

MANIFEST: tab-separated, blank lines and # comments ignored.

    kind  dest-relative-path                     url
    dir   (Footage)/Assets/Logos                 https://www.dropbox.com/scl/fo/...
    file  CH_AMF_2026_360 Tree.aep               https://www.dropbox.com/scl/fi/...

USAGE
    python scripts/fetch_dropbox.py <manifest> --root packages/<package name>
    python scripts/fetch_dropbox.py <manifest> --root ... --dry-run   # sizes only

Re-running is safe: an entry whose destination already holds files is skipped,
so a part-finished fetch resumes by simply running the command again.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
import zipfile

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/139.0.0.0 Safari/537.36")


def say(msg):
    """Print through a cp1252 console without dying on a non-Latin filename."""
    enc = getattr(sys.stdout, "encoding", None) or "utf-8"
    print(msg.encode(enc, "replace").decode(enc, "replace"), flush=True)


def read_manifest(path):
    out = []
    with open(path, encoding="utf-8") as fh:
        for n, line in enumerate(fh, 1):
            line = line.rstrip("\n")
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            parts = line.split("\t")
            if len(parts) != 3:
                sys.exit("%s:%d expected 3 tab-separated fields, got %d"
                         % (path, n, len(parts)))
            kind, dest, url = (p.strip() for p in parts)
            if kind not in ("dir", "file"):
                sys.exit("%s:%d kind must be dir or file, got %r" % (path, n, kind))
            out.append((kind, dest, url))
    return out


def dl_url(url):
    """The same link, asking for the bytes rather than the preview page."""
    base = url.split("&dl=")[0].split("?dl=")[0]
    sep = "&" if "?" in base else "?"
    return base + sep + "dl=1"


def head_size(url):
    """Bytes the download will be, from the Content-Length of the last hop."""
    try:
        out = subprocess.run(["curl", "-sIL", "--max-time", "180", "-A", UA,
                              dl_url(url)],
                             capture_output=True, text=True, timeout=200).stdout
    except (subprocess.TimeoutExpired, OSError):
        return 0
    size = 0
    for line in out.splitlines():
        if line.lower().startswith("content-length:"):
            try:
                size = int(line.split(":", 1)[1].strip())
            except ValueError:
                pass
    return size


def already_there(kind, dest):
    if kind == "file":
        return os.path.isfile(dest) and os.path.getsize(dest) > 0
    return os.path.isdir(dest) and any(os.scandir(dest))


def fetch(kind, dest, url, tmpdir):
    os.makedirs(os.path.dirname(dest) or ".", exist_ok=True)
    if kind == "file":
        rc = subprocess.call(["curl", "-sL", "--fail", "--max-time", "3600",
                              "-A", UA, "-o", dest, dl_url(url)])
        if rc or not os.path.exists(dest):
            raise RuntimeError("curl exited %s" % rc)
        return os.path.getsize(dest)

    zp = os.path.join(tmpdir, "part.zip")
    rc = subprocess.call(["curl", "-sL", "--fail", "--max-time", "7200",
                          "-A", UA, "-o", zp, dl_url(url)])
    if rc or not os.path.exists(zp):
        raise RuntimeError("curl exited %s" % rc)
    n = os.path.getsize(zp)
    os.makedirs(dest, exist_ok=True)
    with zipfile.ZipFile(zp) as z:
        for info in z.infolist():
            # Dropbox puts a bare "/" entry at the head of every folder zip
            if not info.filename.strip("/"):
                continue
            z.extract(info, dest)
    os.remove(zp)
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("manifest")
    ap.add_argument("--root", required=True,
                    help="directory the dest paths are relative to")
    ap.add_argument("--dry-run", action="store_true",
                    help="report what each entry weighs, download nothing")
    a = ap.parse_args()

    entries = read_manifest(a.manifest)
    if a.dry_run:
        total = 0
        for kind, dest, url in entries:
            n = head_size(url)
            total += n
            say("%9.2f GB  %s" % (n / 1073741824.0, dest))
        say("%9.2f GB  TOTAL (%d entries)" % (total / 1073741824.0, len(entries)))
        return 0

    free = shutil.disk_usage(os.path.abspath(a.root) if os.path.isdir(a.root)
                             else ".").free
    got = skipped = failed = 0
    total = 0
    tmpdir = tempfile.mkdtemp(prefix="dbfetch_")
    try:
        for kind, dest, url in entries:
            full = os.path.join(a.root, dest)
            if already_there(kind, full):
                skipped += 1
                continue
            try:
                n = fetch(kind, full, url, tmpdir)
            except Exception as e:                       # noqa: BLE001
                failed += 1
                say("FAILED %s: %s" % (dest, e))
                continue
            got += 1
            total += n
            say("ok %6.2f GB  %s" % (n / 1073741824.0, dest))
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)

    say("fetched=%d skipped=%d failed=%d  %.2f GB  (%.0f GB free before)"
        % (got, skipped, failed, total / 1073741824.0, free / 1073741824.0))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
