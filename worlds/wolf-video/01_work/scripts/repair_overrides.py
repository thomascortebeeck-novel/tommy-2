#!/usr/bin/env python3
"""repair_overrides.py [LANG ...] [--go] -- re-point stale overrides at the
client's CURRENT wording.

Why this exists: an override WINS over the copy deck. When the client reissues a
workbook (CONNECT went from *_rev.xlsx to *_rev_layout.xlsx on 2026-08-19,
re-breaking every line and quietly editing copy), every hand-authored override
keeps shipping the OLD wording on top of the NEW file, and nothing in the
pipeline notices.

Repair strategy: an override is nearly always a SLICE of one deck block - a
split headline, or one bullet borrowed from another segment's list. So:

  1. take the layer's EN text from the AE inventory
  2. find the deck block whose EN contains it (anywhere in the family - bullets
     on one screen are often only spelled out in another screen's list)
  3. map the matching EN line-range onto the same line-range of the translation

Dry run by default; --go rewrites overrides.json (after a .bak).
"""
import json
import os
import re
import sys
import unicodedata

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]
FAM = "WL_CONNECT"
PREFIX = "WL_AMF26_360Tree_HOME-CONNECT"
PUNCT = {0x2019: "'", 0x2018: "'", 0x201c: '"', 0x201d: '"', 0x00a0: " ",
         0x2013: "-", 0x2014: "-", 0x2011: "-"}


def norm(s):
    s = unicodedata.normalize("NFC", s or "").translate(PUNCT)
    return re.sub(r"\s+", " ", s).strip().casefold()


def payload_text(p):
    if isinstance(p, str):
        return p
    if isinstance(p, dict):
        if "seg" in p:
            return "".join(t for _l, t in p["seg"])
        for k in ("text", "newText"):
            if k in p:
                return p[k]
    return None


def set_payload_text(p, new):
    """Keep the payload's shape.

    A bare string stays a string. A `seg` payload carries EMPHASIS - segment A
    plain, segment B in the highlight colour - so it cannot just be replaced
    wholesale. Re-slice it by WORD POSITION: if the old segments held a and b
    words and the new sentence has exactly a+b, the same split lands the
    emphasis on the same part of the sentence ("tap |here" -> "PULSA |AQUI",
    "Accede a: |Datos de productos..." -> "Accede a |datos de productos...").
    When the word counts do not line up the split is genuinely ambiguous, so
    report it for a human rather than guess.
    """
    if isinstance(p, str):
        return new
    if not (isinstance(p, dict) and "seg" in p and p["seg"]):
        return None
    segs = p["seg"]
    if len(segs) == 1:
        return {"seg": [[segs[0][0], new]]}
    counts = [len(t.split()) for _l, t in segs]
    words = new.split()
    if sum(counts) != len(words):
        return None
    out, i = [], 0
    for (letter, _t), n in zip(segs, counts):
        chunk = " ".join(words[i:i + n])
        i += n
        if i < len(words):
            chunk += " "          # keep the inter-segment space in segment A
        out.append([letter, chunk])
    return {"seg": out}


def lines(s):
    return [x for x in re.split(r"[\r\n\x03]", s or "")]


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    langs = [a for a in sys.argv[1:] if not a.startswith("--")] or LANGS
    go = "--go" in sys.argv

    master = json.load(open(f"{WORK}/translations_master.json", encoding="utf-8"))[FAM]
    ov = json.load(open(f"{WORK}/overrides.json", encoding="utf-8"))
    inv = json.load(open(f"{WORK}/ae_inv3_WLCONNECT.json", encoding="utf-8"))

    # (comp, layerIndex) -> EN text
    en_of = {}
    for c in inv["comps"]:
        for l in c.get("layers", []):
            t = (l.get("text") or {})
            t = t.get("text") if isinstance(t, dict) else l.get("text")
            if isinstance(t, str) and t.strip():
                en_of[(c["name"], l["index"])] = t

    blocks = []
    for seg, data in master.items():
        for b in data["blocks"]:
            if b.get("en"):
                blocks.append(b)

    def propose(en_text, lang):
        """Current translation of the deck block containing en_text, sliced to
        the same line range."""
        ne = norm(en_text)
        if len(ne) < 3:
            return None
        best = None
        for b in blocks:
            nb = norm(b["en"])
            if ne == nb:
                best = (b, None)
                break
            if ne in nb and best is None:
                best = (b, "slice")
        if not best:
            return None
        b, kind = best
        tr = b.get(lang)
        if not tr:
            return None
        if kind is None:
            return tr
        el, tl = lines(b["en"]), lines(tr)
        want = lines(en_text)
        for i in range(len(el)):
            if norm("\n".join(el[i:i + len(want)])) == ne:
                # only safe when the two sides agree on line count
                if len(el) == len(tl):
                    return "\n".join(tl[i:i + len(want)])
                return None
        return None

    family_text = {L: norm(" ".join((b.get(L) or "") for b in blocks)) for L in LANGS}

    fixed = manual = 0
    for key, val in ov.items():
        if key.startswith("_") or "|" not in key:
            continue
        parts = key.split("|")
        seg = parts[0]
        if not seg.startswith(PREFIX) or parts[1].startswith("HEADER_"):
            continue
        if not isinstance(val, dict):
            continue
        try:
            lidx = int(parts[-1].lstrip("L").split(":")[0])
        except ValueError:
            continue
        en_text = en_of.get((seg, lidx))
        for lang in langs:
            if lang not in val:
                continue
            cur = payload_text(val[lang])
            if not cur or len(norm(cur)) < 4:
                continue
            # Scope the staleness test to the whole FAMILY, not the segment.
            # Overrides legitimately borrow wording across screens - a bullet on
            # API Feed_1 is only spelled out in API Feed_5's benefits list - so a
            # per-segment check reports those as stale when they are current.
            if norm(cur) in family_text[lang]:
                continue                       # still current
            new = propose(en_text, lang) if en_text else None
            shaped = set_payload_text(val[lang], new) if new else None
            if shaped is not None and norm(new) != norm(cur):
                print(f"FIX  {seg[-24:]:26s} {parts[-1]:5s} {lang}")
                print(f"     was: {cur!r}")
                print(f"     now: {new!r}")
                if go:
                    val[lang] = shaped
                fixed += 1
            else:
                manual += 1
                print(f"MANUAL {seg[-24:]:24s} {parts[-1]:5s} {lang}  {cur[:56]!r}")
                if en_text:
                    print(f"       EN: {en_text[:70]!r}")

    print(f"\nrepairable automatically: {fixed}   needs a human: {manual}")
    if go and fixed:
        bak = f"{WORK}/overrides.json.bak_repair"
        if not os.path.exists(bak):
            json.dump(json.load(open(f"{WORK}/overrides.json", encoding="utf-8")),
                      open(bak, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
        json.dump(ov, open(f"{WORK}/overrides.json", "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        print(f"wrote overrides.json (backup at {os.path.basename(bak)})")
    elif not go:
        print("DRY RUN - add --go to apply")
    return 0


if __name__ == "__main__":
    sys.exit(main())
