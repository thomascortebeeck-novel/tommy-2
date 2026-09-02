#!/usr/bin/env python3
"""check_wording_lane.py {LANG} [--sweep FILE]

Close the WORDING lane mechanically, straight from the Frame.io sweep.

    python 01_work/scripts/check_wording_lane.py RU

For every comment that asks for a text change, assert against the project's own
text dump ({lang}_text_dump_0826.json) that the OLD wording is gone from every
VISIBLE layer and the NEW wording is present. Layout notes are listed, never
counted as passed.

Two things this fixes versus the earlier per-language checker:

  * it reads the SWEEP, not a hand-maintained markdown inventory. A checklist
    someone edits by hand drifts from what Frame.io actually holds, and the
    whole point of a coverage check is to be independent of that.
  * reviewers do not share a phrasing. Frederic writes "replace X by Y",
    Julissa "Change X to Y", the NL notes "Replace the 2nd bullet X by Y" -
    sometimes with a leading '|', sometimes with the quote marks, sometimes
    spread over several lines. Knowing one form and reporting a clean sweep
    having examined almost nothing is the exact failure this exists to prevent
    (ES first ran at 1 examined out of 49). The count of what was EXAMINED is
    printed as loudly as the count that passed.

Exit 1 on any FAIL.
"""
import argparse
import glob
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from annotation_geom import shapes  # noqa: E402

# Each pattern must capture (old, new). Order matters - longest/most specific
# first, since "replace X by Y" also matches inside "in the 3rd bullet replace..".
PATTERNS = [
    r'(?is)^\|?\s*(?:please\s+)?(?:replace|change|vervang|remplacer|ersetze)\b'
    r'(?:\s+the\s+\S+(?:\s+\S+)?\s+(?:bullet|line|sentence|word|text|title|headline))?'
    r'[:\s]+["“]?(.+?)["”]?\s+(?:by|with|to|door|voor|par|durch)\s+["“]?(.+?)["”]?\s*$',
]
REMOVE_RE = (r'(?is)^\|?\s*(?:please\s+)?(?:remove|delete|verwijder|supprimer|entferne)'
             r'[:\s]+["“]?(.+?)["”]?\s*$')

# Named but not quotable: the comment says where a run ENDS, or points at a
# drawing. Neither can be asserted from text - they go to the frame audit.
UNPARSEABLE = ("not supposed to be here", "sentence ends in", "indicated with",
               "with pencil", "as indicated", "see drawing", "as marked")


def norm(s):
    s = str(s or "")
    for a, b in (("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"'),
                 (" ", " "), ("–", "-"), ("—", "-"), ("…", "...")):
        s = s.replace(a, b)
    s = re.sub(r"[\r\n\x03]+", " ", s)
    return re.sub(r"\s{2,}", " ", s).strip().lower()


def load_sweep(path=None):
    paths = [path] if path else sorted(glob.glob(os.path.join(WORK, "frameio_comments*.json")))
    seen = {}
    for p in paths:
        if not p or ".ckpt." in p:
            continue
        try:
            d = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        if isinstance(d, list):
            for c in d:
                if isinstance(c, dict) and c.get("id"):
                    seen.setdefault(c["id"], {}).update(c)
    return list(seen.values())


def comp_of(fname):
    """'NL_WL_..._API Feed_3.mp4' -> 'API Feed_3' (the dump's comp key)."""
    b = re.sub(r"\.mp4$", "", fname or "")
    m = re.search(r"CAT\+DATA_(.+)$", b)
    return m.group(1) if m else b


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("lang")
    ap.add_argument("--sweep", default=os.path.join(WORK, "frameio_comments_0826_drawings.json"))
    a = ap.parse_args()
    lang = a.lang.upper()

    dump_path = os.path.join(WORK, f"{lang.lower()}_text_dump_0826.json")
    if not os.path.exists(dump_path):
        print(f"no text dump at {dump_path} - run dump_{lang.lower()}_text_0826.jsx first")
        return 2
    dump = json.load(open(dump_path, encoding="utf-8"))

    rows = [c for c in load_sweep(a.sweep)
            if (c.get("path") or [None])[0] == lang
            and len(c.get("path") or []) > 1 and c["path"][1] == "WOLF service"
            and "CONNECT" in (c.get("path") or [])]
    if not rows:
        print(f"no {lang} CONNECT comments in the sweep")
        return 2

    n_ok = n_fail = n_warn = n_eyes = n_layout = 0
    layout = []
    for c in sorted(rows, key=lambda r: (r.get("file") or "", r.get("timestamp") or 0)):
        text = " ".join((c.get("text") or "").split())
        comp = comp_of(c.get("file"))
        layers = dump.get(comp, {})
        visible = {k: norm(v["t"]) for k, v in layers.items() if v.get("on")}

        pair = None
        for pat in PATTERNS:
            m = re.match(pat, text)
            if m:
                pair = (norm(m.group(1)), norm(m.group(2)))
                break
        rm = re.match(REMOVE_RE, text)
        drawn = bool(shapes(c))

        if not pair and not rm:
            if any(u in text.lower() for u in UNPARSEABLE) or drawn:
                n_eyes += 1
            else:
                n_layout += 1
                layout.append((comp, text))
            continue

        if pair:
            old, new = pair
            # A capture has to be substantial enough to mean something. Without
            # this the regex happily matched a lone '.' or ',' as the "old text"
            # ("Replace , by ;"-shaped notes about punctuation) and then found
            # it on five layers, reporting confident FAILs that say nothing.
            # A checker that cries wolf is one nobody reads.
            if (len(old) < 4 or len(new) < 4
                    or not re.search(r"[^\W\d_]{3}", old, re.UNICODE)):
                print(f"EYES  {comp}: capture too short to assert "
                      f"('{old[:20]}' -> '{new[:20]}') - frame audit: {text[:60]}")
                n_eyes += 1
                continue
            still = [k for k, v in visible.items() if old in v and old not in new]
            got = [k for k, v in visible.items() if new in v]
            if still:
                print(f"FAIL  {comp}: old text still VISIBLE on {still}: '{old[:55]}'")
                n_fail += 1
            elif got:
                print(f"OK    {comp}: '{old[:34]}' -> '{new[:34]}' [{got[0]}]")
                n_ok += 1
            else:
                print(f"WARN  {comp}: replacement not found verbatim: '{new[:60]}'")
                n_warn += 1
        else:
            old = norm(rm.group(1))
            on = [k for k, v in visible.items() if old and old in v]
            if on:
                print(f"FAIL  {comp}: text to remove still VISIBLE on {on}: '{old[:55]}'")
                n_fail += 1
            else:
                print(f"OK    {comp}: removed '{old[:40]}'")
                n_ok += 1

    checked = n_ok + n_warn + n_fail
    print(f"\n{lang}: {n_ok} ok, {n_warn} warn, {n_fail} fail")
    print(f"COVERAGE: examined {checked} of {len(rows)} {lang} CONNECT comments.")
    print(f"  {n_eyes} are drawn or point at a mark - frame audit with show_annotation.py")
    print(f"  {n_layout} are layout notes with no quotable text")
    if checked < len(rows) * 0.5:
        print("NB a low examined-count is NOT a clean sweep - most of this "
              "language's feedback is decided on frames, not in the text dump.")
    if n_warn:
        print("WARNs are not failures but MUST be eyeballed on the rendered frame.")
    return 1 if n_fail else 0


if __name__ == "__main__":
    sys.exit(main())
