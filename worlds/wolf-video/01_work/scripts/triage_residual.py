#!/usr/bin/env python3
"""triage_residual.py {LANG..} - is each 'replace X with Y' comment ALREADY satisfied?

    python 01_work/scripts/triage_residual.py IT DE NL RU

Why this exists. The 08-26 re-localize pulled the client's newer deck, which had
already re-worded a lot of what the reviewers complained about. IT proved the
point twice: 'replace "lacune" with "carenze"' lands on a layer that ALREADY
reads "carenze", and Market Analyzer_2's pill overflow was gone before anyone
touched it. Editing either would have been a pure regression against a render
the client has not seen.

So before any AE work: for every comment that quotes a replacement, look at what
the layer says TODAY.

  DONE     the new wording is already present and the old one is gone
  TODO     the old wording is still there  -> a real edit
  UNCLEAR  neither matched - the quote is a paraphrase, or the target is art
"""
import argparse
import json
import os
import re
import sys
import unicodedata

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SWEEP = os.path.join(WORK, "frameio_comments_0826_drawings.json")

# Curly quotes and dashes produce false misses - CLAUDE.md records this exact trap
TRANS = {0x2018: "'", 0x2019: "'", 0x201c: '"', 0x201d: '"',
         0x2013: "-", 0x2014: "-", 0x00a0: " "}


def norm(s):
    s = unicodedata.normalize("NFKC", str(s or "")).translate(TRANS)
    s = s.replace("\r", " ").replace("\x03", " ").replace("\n", " ")
    return re.sub(r"\s+", " ", s).strip().lower()


# 'REPLACE "a" WITH "b"' / 'replace a with b' / 'Replace X with: Y'
PATS = [
    re.compile(r'replace\s+["“‘]([^"”’]{2,120})["”’]\s+with\s*:?\s*["“‘]([^"”’]{2,200})["”’]', re.I),
    re.compile(r'replace\s+["“‘]([^"”’]{2,120})["”’]\s+with\s*:?\s+([^\n]{2,200})', re.I),
    re.compile(r'replace\s+([^"\n]{2,120}?)\s+with\s*:?\s*["“‘]([^"”’]{2,200})["”’]', re.I),
    re.compile(r'replace\s+([^"\n]{2,120}?)\s+with\s*:?\s+([^\n]{2,200})', re.I),
]


def pairs(text):
    for p in PATS:
        m = p.search(text or "")
        if m:
            old, new = m.group(1).strip(), m.group(2).strip()
            if old and new and norm(old) != norm(new):
                return old, new
    return None


def word_in(needle, hay):
    """Whole-word containment. Plain `in` reports 'per' inside 'superiore'."""
    n = norm(needle)
    if not n:
        return False
    return re.search(r"(?<!\w)" + re.escape(n) + r"(?!\w)", hay) is not None


def comp_of(fname):
    m = re.search(r"CAT\+DATA_(.+?)\.mp4$", fname or "")
    return m.group(1) if m else None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("langs", nargs="+")
    a = ap.parse_args()
    sweep = json.load(open(SWEEP, encoding="utf-8"))

    for lang in [x.upper() for x in a.langs]:
        bp = os.path.join(WORK, f"{lang.lower()}_layer_bounds.json")
        if not os.path.exists(bp):
            print(f"\n### {lang}: no {os.path.basename(bp)} - cannot triage")
            continue
        bounds = json.load(open(bp, encoding="utf-8"))
        # all text ever seen in a comp, across every sampled frame
        corpus = {}
        for comp, frames in bounds.items():
            buf = []
            for _f, layers in frames.items():
                for ly in layers:
                    if ly.get("text"):
                        buf.append(norm(ly["text"]))
            corpus[comp] = " || ".join(buf)

        rows = []
        for r in sweep:
            p = r.get("path") or []
            if not (len(p) >= 3 and p[0] == lang and p[1] == "WOLF service"
                    and p[2] == "CONNECT"):
                continue
            pr = pairs(r.get("text") or "")
            if not pr:
                continue
            old, new = pr
            comp = comp_of(r.get("file") or "")
            hay = corpus.get(comp)
            if hay is None:
                st = "NOBOUNDS"
            elif norm(old) in norm(new):
                # 'park' -> 'wagenpark', 'Gesamtbestand' -> 'Gesamtbestand: ...'
                # The old string survives INSIDE the new one, so presence of the
                # old proves nothing. This produced two false TODOs on the first
                # run; a substring test cannot answer these.
                st = "SUBSTR"
            else:
                has_new = word_in(new, hay)
                has_old = word_in(old, hay)
                st = ("DONE" if has_new and not has_old else
                      "TODO" if has_old and not has_new else
                      "BOTH" if has_new and has_old else "UNCLEAR")
            rows.append((st, comp, r.get("timestamp"), old, new,
                         bool(r.get("annotation_raw"))))

        order = {"TODO": 0, "BOTH": 1, "SUBSTR": 2, "UNCLEAR": 3, "DONE": 4, "NOBOUNDS": 5}
        rows.sort(key=lambda x: (order[x[0]], x[1] or "", x[2] or 0))
        n = {}
        for st, *_ in rows:
            n[st] = n.get(st, 0) + 1
        print(f"\n### {lang} — {len(rows)} quoted replacement(s): "
              + ", ".join(f"{k} {v}" for k, v in sorted(n.items())))
        for st, comp, ts, old, new, drawn in rows:
            d = "drawn" if drawn else "  -  "
            print(f"  {st:8s} {d} {str(comp):20s} f{str(ts):5s} "
                  f"{old[:44]!r} -> {new[:44]!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
