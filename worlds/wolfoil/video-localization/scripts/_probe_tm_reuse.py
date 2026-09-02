"""How much English is on screen that we ALREADY have a translation for?

Client deck rows are keyed <comp>::<index>::<english>, so a sentence that the
artwork repeats in five comps is translated in the one comp the deck happens to
name and left English in the other four.  "broad ZF coverage means one approved
fluid satisfies multiple OEM requirements." is translated in all six languages
and reaches EN_CH_PRO MTF 80W90_9 only.

This counts the class -- it changes nothing.  For every inventory layer that is
NOT bound in the apply input, it asks whether that exact English is bound
somewhere else in the same language.

    python scripts/_probe_tm_reuse.py
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
PROJECTS = ["CH_e_pulse", "CH_Product_Pro_Racing", "CH_Product_Coolant_Gear",
            "CH_Product_Engine_oil_HD", "CH_Product_OEM_Specific"]
ESC_RE = re.compile(r"\\u([0-9a-fA-F]{4})")


def norm(s):
    """Compare on words alone: breaks, case and padding are layout, not copy."""
    if not s:
        return ""
    s = ESC_RE.sub(lambda m: chr(int(m.group(1), 16)), s)
    s = re.sub(r"[\r\n\x03\x0b\x0c]+", " ", s)
    s = re.sub(r"\s+", " ", s)
    return s.strip().casefold()


def apply_pairs(project, lang):
    """(bound {(comp,idx)}, english->translation for what DID bind)."""
    bound, memory = set(), {}
    p = os.path.join(BASE, "ae-work", "apply", "%s_%s.txt" % (project, lang))
    if not os.path.exists(p):
        return bound, memory
    comp = idx = None
    tr = src = ""
    for line in open(p, encoding="utf-8", errors="replace"):
        line = line.rstrip("\n")
        if line.startswith("LAYER|"):
            f = line.split("|")
            comp, idx = (f[1], f[2]) if len(f) > 2 else (None, None)
            tr = src = ""
        elif line.startswith("TEXT|"):
            tr = line[5:]
        elif line.startswith("SRC|"):
            src = line[4:]
        elif line.startswith("ENDLAYER") and comp is not None:
            bound.add((comp, idx))
            k = norm(src)
            if k and norm(tr):
                memory.setdefault(k, norm(tr))
            comp = idx = None
    return bound, memory


def tracker_comps():
    """The 147 comps that are actually deliverables.

    Template comps (_KEY BENEFITS, _APPLICATION) and infographic source art
    carry text and show up as gaps, but nobody ships them.
    """
    import csv
    p = os.path.join(BASE, "CH_VIDEO_TRACKER.csv")
    if not os.path.exists(p):
        return None
    return {r["Frame (EN comp)"].strip()
            for r in csv.DictReader(open(p, encoding="utf-8-sig"))
            if r.get("Frame (EN comp)", "").strip()}


def main():
    # The memory has to be GLOBAL per language, not per project: the deck row
    # for the ZF sentence is keyed to EN_CH_PRO MTF 80W90_9, which lives in
    # Coolant_Gear, while the identical line goes untranslated in
    # Engine_oil_HD and OEM_Specific.  A project-scoped memory cannot see
    # across that boundary and reports the gap as unrecoverable.
    memories = {lang: {} for lang in LANGS}
    for project in PROJECTS:
        for lang in LANGS:
            _b, mem = apply_pairs(project, lang)
            for k, v in mem.items():
                memories[lang].setdefault(k, v)

    keep = tracker_comps()
    disabled = [0]
    total_gap = 0
    recoverable = {}
    for project in PROJECTS:
        inv = os.path.join(BASE, "inventory", project + ".json")
        if not os.path.exists(inv):
            continue
        doc = json.load(open(inv, encoding="utf-8"))
        for lang in LANGS:
            bound, _mem = apply_pairs(project, lang)
            memory = memories[lang]
            if not bound:
                continue
            for lay in doc.get("layers", []):
                key = (lay.get("comp"), str(lay.get("index")))
                if key in bound:
                    continue
                en = norm(lay.get("text"))
                if len(en) < 12 or not re.search(r"[a-z]{3}", en):
                    continue          # codes, numbers, product names: R2/R8
                if lay.get("enabled") is False:
                    # Switched off in After Effects: it never reaches a frame,
                    # so it is not English on screen and not a gap.  The
                    # importer is right to leave it alone.
                    disabled[0] += 1
                    continue
                total_gap += 1
                if en in memory:
                    roots = sorted({u.get("root") for u in (lay.get("usages") or [])
                                    if isinstance(u, dict) and u.get("root")})
                    for r in roots:
                        if keep and r not in keep:
                            continue
                        recoverable.setdefault(en, set()).add((r, lang))

    pairs = {p for v in recoverable.values() for p in v}
    print("layers switched OFF in AE (never render): %d" % disabled[0])
    print("unbound text layers with real words : %d (all projects x languages)" % total_gap)
    print("distinct sentences already translated: %d" % len(recoverable))
    print("deliverable-languages they appear in : %d" % len(pairs))
    print("distinct videos affected             : %d"
          % len({r for r, _l in pairs}))
    print()
    for en in sorted(recoverable, key=lambda k: -len(recoverable[k]))[:12]:
        vids = sorted({r for r, _l in recoverable[en]})
        print("  %-58s %d video(s), %d lang"
              % (en[:58], len(vids), len({l for _r, l in recoverable[en]})))
        for v in vids[:6]:
            print("      %s" % v)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
