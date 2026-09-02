"""Why does each unmatched Champion deck line fail to match the .aep text?

R8 leaves an unmatched line untranslated on purpose: a mismatch means the deck
and the project have drifted, and only the client knows which is right.  But
"drifted" covers two very different things, and they need opposite treatment:

  cosmetic   the two strings are the same words, separated by a non-breaking
             hyphen, a typographic dash, a letter O typed for a zero, or a
             leading bullet dash.  Binding these is safe and is the difference
             between a translated frame and an English one.
  real       the deck says something the artwork does not.  Those must keep
             refusing and go to the client.

This classifies each one against the layer text in inventory/, so the safe set
can be fixed by normalisation and the rest handed over as a short, specific
list instead of "37 unmatched lines".

    python scripts/why_unmatched.py [LANG]
"""
import csv
import json
import os
import re
import sys
import unicodedata

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

DASHES = dict.fromkeys(map(ord, "‐‑‒–—−"), "-")
MIDDOTS = dict.fromkeys(map(ord, "·•‧"), " ")


def base_norm(s):
    s = unicodedata.normalize("NFKC", s or "")
    s = s.translate(DASHES).translate(MIDDOTS)
    s = s.replace(" ", " ").replace("’", "'").replace("‘", "'")
    s = re.sub(r"\s+", " ", s).strip().upper()
    return s


def strip_bullet(s):
    return re.sub(r"^[-–—*•]\s*", "", s).strip()


def zero_o(s):
    # 0W-40 is a viscosity grade; decks sometimes carry the letter O.
    return re.sub(r"\bO(W-?\d+)", r"0\1", s)


RULES = [
    ("exact",            lambda s: base_norm(s)),
    ("dash/space/quote", lambda s: base_norm(s)),
    ("leading bullet",   lambda s: base_norm(strip_bullet(s))),
    ("O typed for 0",    lambda s: zero_o(base_norm(s))),
    ("bullet + O/0",     lambda s: zero_o(base_norm(strip_bullet(s)))),
    ("no punctuation",   lambda s: re.sub(r"[^A-Z0-9 ]", "", base_norm(s))),
    ("no punct + bullet", lambda s: re.sub(r"[^A-Z0-9 ]", "", base_norm(strip_bullet(s)))),
]


ROOT_RE = re.compile(r"'root':\s*'((?:[^'\\]|\\.)*)'")


def layer_text_index():
    """{deliverable comp: [layer texts]} from the inventories.

    A layer's own `comp` is the comp it SITS IN, which for most product copy is
    a precomp, not the deliverable the deck names.  The deliverable is in
    `usages[].root`.  Keying on `comp` alone leaves EN_CH_COOLANT_3-COMPOSITION
    with an empty pool, and every one of its deck lines then reports as
    "genuinely different" -- a clean, confident, wrong answer.

    `usages` is stored as a Python repr string rather than JSON, so the roots
    are pulled out with a regex instead of json.loads.
    """
    idx = {}
    inv = os.path.join(BASE, "inventory")
    for fn in sorted(os.listdir(inv)):
        if not fn.endswith(".json") or fn.startswith("_"):
            continue
        doc = json.load(open(os.path.join(inv, fn), encoding="utf-8"))
        for lay in doc.get("layers", []):
            txt = lay.get("text")
            if not txt:
                continue
            names = set()
            if lay.get("comp"):
                names.add(lay["comp"])
            usages = lay.get("usages")
            if isinstance(usages, str):
                names.update(m.group(1) for m in ROOT_RE.finditer(usages))
            elif isinstance(usages, list):
                names.update(u.get("root") for u in usages if isinstance(u, dict) and u.get("root"))
            for n in names:
                idx.setdefault(n, []).append(txt)
    return idx


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "NL").upper()
    path = os.path.join(BASE, "workbooks-client", "_unmatched_%s.csv" % lang)
    if not os.path.exists(path):
        sys.exit("no %s" % path)
    idx = layer_text_index()
    print("inventory holds text for %d comp(s)" % len(idx))

    rows = [r for r in csv.DictReader(open(path, encoding="utf-8-sig"))
            if str(r.get("comp", "")).startswith("EN_CH")]
    fixable, real = [], []
    for r in rows:
        comp, en = r["comp"], r["deck english (full)"]
        pool = idx.get(comp, [])
        hit = None
        for name, fn in RULES:
            target = fn(en)
            if not target:
                continue
            for t in pool:
                if fn(t) == target:
                    hit = (name, t)
                    break
            if hit:
                break
        if hit and hit[0] != "exact":
            fixable.append((comp, en, hit[0], hit[1]))
        elif not hit:
            real.append((comp, en))

    print("\nMATCHABLE BY NORMALISATION (%d) -- safe to bind:" % len(fixable))
    for comp, en, rule, t in fixable:
        print("    %-42s [%s]" % (comp[:42], rule))
        print("        deck: %s" % en[:96])
        print("        aep : %s" % t[:96])

    print("\nGENUINELY DIFFERENT (%d) -- the deck says something the artwork "
          "does not; these are a client question:" % len(real))
    for comp, en in real:
        print("    %-42s %s" % (comp[:42], en[:80]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
