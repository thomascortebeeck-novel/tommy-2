"""Which NO-CHANGE verdicts are defects and which are correct?

qc_batch says NO-CHANGE when nothing inside any text zone differs from the
English master.  That is a defect when the deck HAS a translation for the copy
on that frame -- the video is shipping English.  It is the right answer when
the frame carries only material that must not be translated: OEM approval
codes (API CK-4, MB 228.51, VOLVO VDS-4.5), viscosity grades, product names.
A "_9-SPECS" frame is that second kind by construction.

So the question is not "did the pixels change" but "does a translation exist
that differs from the English, and did it get bound".

    python scripts/_probe_nochange.py
"""
import csv
import json
import os
import re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

PROJECTS = ["CH_e_pulse", "CH_Product_Pro_Racing", "CH_Product_Coolant_Gear",
            "CH_Product_Engine_oil_HD", "CH_Product_OEM_Specific"]
ESC_RE = re.compile(r"\\u([0-9a-fA-F]{4})")


def norm(s):
    if not s:
        return ""
    s = ESC_RE.sub(lambda m: chr(int(m.group(1), 16)), s)
    return " ".join(re.sub(r"[\r\n\x03\x0b\x0c]", " ", s).split()).casefold()


def blocks(project, lang, _cache={}):
    key = (project, lang)
    if key in _cache:
        return _cache[key]
    out = {}
    p = os.path.join(BASE, "ae-work", "apply", "%s_%s.txt" % (project, lang))
    if os.path.exists(p):
        comp = None
        tr = src = ""
        for line in open(p, encoding="utf-8", errors="replace"):
            line = line.rstrip("\n")
            if line.startswith("LAYER|"):
                f = line.split("|")
                comp = f[1] if len(f) > 1 else None
                tr = src = ""
            elif line.startswith("TEXT|"):
                tr = line[5:]
            elif line.startswith("SRC|"):
                src = line[4:]
            elif line.startswith("ENDLAYER") and comp:
                out.setdefault(comp, []).append((norm(src), norm(tr)))
                comp = None
    _cache[key] = out
    return out


def main():
    inv = {}
    for p in PROJECTS:
        f = os.path.join(BASE, "inventory", p + ".json")
        if os.path.exists(f):
            inv[p] = json.load(open(f, encoding="utf-8"))

    # deliverable -> {(project, layer_comp)}
    owners = {}
    for p, doc in inv.items():
        for lay in doc.get("layers", []):
            for u in (lay.get("usages") or []):
                if isinstance(u, dict) and u.get("root"):
                    owners.setdefault(u["root"], set()).add((p, lay.get("comp")))

    ledger = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")
    rows = [r for r in csv.DictReader(open(ledger, encoding="utf-8-sig"))
            if "NO-CHANGE" in str(r.get("verdict", ""))]

    print("%-44s %-3s %6s %7s  %s" % ("comp", "lg", "bound", "differ", "verdict"))
    defects = 0
    for r in rows:
        comp, lang = r["comp"], r["lang"]
        total = differ = 0
        for project, layer_comp in owners.get(comp, ()):
            for src, tr in blocks(project, lang).get(layer_comp, []):
                total += 1
                if tr and tr != src:
                    differ += 1
        if differ:
            # NOT proof of a defect.  This says a translation exists and
            # differs from the English -- it says nothing about pixels.  On
            # UHPD_9-SPECS NL the frame shows GOEDKEURINGEN correctly; the
            # verdict was NO-CHANGE because no ZONE covered the heading, and
            # the diff put 57,655 changed pixels outside every zone.  Always
            # settle it with qc_eyeball.py before calling anything broken.
            verdict = "%d translated line(s) -- check zones with qc_eyeball" % differ
            defects += 1
        elif total:
            verdict = "correct -- nothing on this frame is translatable"
        else:
            verdict = "no bound layers at all"
        print("%-44s %-3s %6d %7d  %s" % (comp[:44], lang, total, differ, verdict))
    print("\n%d of %d NO-CHANGE rows are real defects" % (defects, len(rows)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
