#!/usr/bin/env python3
"""Merge the Wolf CONNECT (WL brand) translations into translations_master.json.

WL xlsx layout ({LANG}_Service totems - Wolf Connect_rev.xlsx, one sheet):
  col A = section marker  — either a family header ("CONNECT_CAT+DATA_API Feed")
          or a segment/video name ("WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_1")
  col B = EN copy, col C = translation. Rows without col A belong to the last
  segment seen.

Output: adds one product key per family (e.g. "WL_CONNECT_CAT+DATA_API Feed")
with sections keyed by segment name, blocks [{en, ES..RU}], preserving the
existing CH_* entries in translations_master.json.

Prints the same QA panels as the CH builder: missing translations, EN drift,
expansion ratios, longest words.
"""
import json
import os
import sys
import re

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TRANS_DIR = os.path.join(ROOT, "00_source", "translations_wolf_connect")
OUT_PATH = os.path.join(ROOT, "01_work", "translations_master.json")
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]


def clean(s):
    if s is None:
        return None
    s = str(s).replace("\r\n", "\n").replace("\r", "\n").replace(" ", " ")
    s = "\n".join(line.rstrip() for line in s.split("\n"))
    return s.strip("\n").strip() or None


def norm_for_diff(s):
    return re.sub(r"\s+", " ", s or "").strip().lower()


def load_language(path):
    """{family: {segment: [ {en, tr, row}, ... ]}} preserving order."""
    wb = openpyxl.load_workbook(path, data_only=True)
    ws = wb.active
    fams, fam_order = {}, []
    fam = seg = None
    for r in range(2, ws.max_row + 1):
        a = clean(ws.cell(row=r, column=1).value)
        en = clean(ws.cell(row=r, column=2).value)
        tr = clean(ws.cell(row=r, column=3).value)
        if a and a.startswith("CONNECT_"):
            fam = f"WL_{a}"
            if fam not in fams:
                fams[fam] = {}
                fam_order.append(fam)
            seg = None
            continue
        if a:  # segment marker (WL_AMF26_...)
            seg = a
            fams[fam].setdefault(seg, [])
            # a segment-marker row can itself carry copy
        if not en and not tr:
            continue
        if fam is None or seg is None:
            raise SystemExit(f"row {r}: copy before any family/segment marker")
        fams[fam][seg].append({"en": en, "tr": tr, "row": r})
    return fams, fam_order


def main():
    # Windows defaults stdout to cp1252: any accented or Cyrillic string in a
    # progress line kills the run *after* the real work is done.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    per_lang = {}
    for lang in LANGS:
        # The client re-broke every line for layout on 2026-08-19 and shipped
        # *_rev_layout.xlsx. Those breaks are DELIBERATE, so prefer them over the
        # older *_rev.xlsx - the CONNECT videos delivered on 2026-08-19 were built
        # from the superseded file and that is one reason they must be redone.
        base = f"{lang}_Service totems - Wolf Connect"
        path = os.path.join(TRANS_DIR, f"{base}_rev_layout.xlsx")
        if not os.path.exists(path):
            path = os.path.join(TRANS_DIR, f"{base}_rev.xlsx")
        print(f"{lang}: {os.path.basename(path)}")
        per_lang[lang] = load_language(path)

    master = {}
    if os.path.exists(OUT_PATH):
        master = json.load(open(OUT_PATH, encoding="utf-8"))

    ref_fams, ref_order = per_lang["ES"]
    problems, endrift = [], []

    merged = {}  # all 5 tools under one master key (segment names are unique)
    for fam in ref_order:
        out_sections = {}
        for seg in ref_fams[fam]:
            n_blocks = max(len(per_lang[lang][0].get(fam, {}).get(seg, []))
                           for lang in LANGS)
            blocks = []
            for bi in range(n_blocks):
                block = {"en": None}
                for lang in LANGS:
                    rows = per_lang[lang][0].get(fam, {}).get(seg, [])
                    if bi >= len(rows):
                        block[lang] = None
                        problems.append(f"{fam}/{seg}[{bi}]: no row in {lang} file")
                        continue
                    row = rows[bi]
                    block[lang] = row["tr"]
                    if not row["tr"]:
                        problems.append(f"{fam}/{seg}[{bi}]: MISSING {lang} translation")
                    if row["en"]:
                        if block["en"] is None:
                            block["en"] = row["en"]
                        elif norm_for_diff(row["en"]) != norm_for_diff(block["en"]):
                            endrift.append((fam, seg, bi, lang, block["en"], row["en"]))
                blocks.append(block)
            out_sections[seg] = {"blocks": blocks}
        master[fam] = out_sections
        merged.update(out_sections)
    master["WL_CONNECT"] = merged

    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(master, f, ensure_ascii=False, indent=1)

    print("=== STRUCTURE (WL families) ===")
    for fam in ref_order:
        nb = sum(len(s["blocks"]) for s in master[fam].values())
        print(f" {fam}: {len(master[fam])} sections, {nb} text blocks")

    print("\n=== PROBLEMS ===")
    for p in problems or ["none"]:
        print(" !", p) if problems else print(" none")

    print(f"\n=== SUBSTANTIVE EN-COPY DRIFT : {len(endrift)} ===")
    for fam, seg, bi, lang, a, b in endrift[:10]:
        print(f" {fam}/{seg}[{bi}] {lang}:")
        print(f"   ES-file EN: {a[:90]!r}")
        print(f"   {lang}-file EN: {b[:90]!r}")

    print("\n=== LENGTH EXPANSION vs EN ===")
    for lang in LANGS:
        ratios = []
        for fam in ref_order:
            for seg, data in master[fam].items():
                for bi, block in enumerate(data["blocks"]):
                    en, tr = block["en"], block.get(lang)
                    if en and tr:
                        ratios.append((len(tr) / max(len(en), 1), f"{seg.split('_')[-2:] and seg[-30:]}[{bi}]"))
        ratios.sort(reverse=True)
        avg = sum(r for r, _ in ratios) / len(ratios)
        over = sum(1 for r, _ in ratios if r > 1.35)
        print(f" {lang}: avg x{avg:.2f} | max x{ratios[0][0]:.2f} ({ratios[0][1]}) | blocks >135%: {over}")

    print("\n=== LONGEST WORDS (width risk) ===")
    for lang in LANGS:
        words = []
        for fam in ref_order:
            for seg, data in master[fam].items():
                for block in data["blocks"]:
                    t = block.get(lang)
                    if t:
                        for w in re.split(r"[\s/]+", t):
                            words.append((len(w), w, seg))
        words.sort(reverse=True)
        print(f" {lang}: " + " | ".join(f"'{w}' ({l}ch, …{s[-25:]})" for l, w, s in words[:3]))

    print(f"\nWrote {OUT_PATH}")


if __name__ == "__main__":
    main()
