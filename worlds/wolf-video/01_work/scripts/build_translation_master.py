#!/usr/bin/env python3
"""Build the master translation JSON for the COOLANT products.

Aligns rows across the 6 language files BY SECTION NAME (not row order —
the DE file is missing a row). Produces 01_work/translations_master.json:

{
  "CH_COOLANT": {
    "EN_CH_COOLANT_0": {
      "blocks": [ {"en": "...", "ES": "...", "FR": ..., ...}, ... ]
    }, ...
  },
  "CH_E-PULSE LC COOLANT": { ... }
}

Prints QA: missing translations, substantive EN-copy drift, expansion
ratios, leading bullet markers, longest words.
"""
import json
import os
import re

import openpyxl

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))  # repo root
TRANS_DIR = os.path.join(ROOT, "00_source", "translations")
OUT_PATH = os.path.join(ROOT, "01_work", "translations_master.json")
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]

BULLET_RE = re.compile(r"^\s*([-–—•·*]|\d+[.)])\s+")

# Rows missing from a rev_final file, recovered from Archive revisions.
# Flagged in the output JSON under "_fallbacks" — confirm with client.
FALLBACKS = {
    ("CH_COOLANT", "EN_CH_COOLANT_0", 0, "DE"): {
        "text": ("EIN KÜHLMITTEL FÜR MAXIMALE FAHRZEUGABDECKUNG.\n"
                 "- G12 EVO PSi-OAT-Technologie\n- Mehrsegment\n- Extrem breite Abdeckung"),
        "note": "row absent in DE rev_final; recovered from Archive/DE_CH_AMF 2026_Product display_rev_ter.xlsx",
    },
}


def clean(s):
    if s is None:
        return None
    s = str(s).replace("\r\n", "\n").replace("\r", "\n").replace(" ", " ")
    s = "\n".join(line.rstrip() for line in s.split("\n"))
    return s.strip("\n").strip() or None


def norm_for_diff(s):
    """Collapse all whitespace to single spaces for substantive comparison."""
    return re.sub(r"\s+", " ", s or "").strip().lower()


def read_sheet_table(ws, col_section, col_en, col_tr, start_row=3):
    """Read rows grouped by section name: {section: [ {en, tr}, ... ]}."""
    sections = {}
    order = []
    for r in range(start_row, ws.max_row + 1):
        sec = clean(ws.cell(row=r, column=col_section).value)
        en = clean(ws.cell(row=r, column=col_en).value)
        tr = clean(ws.cell(row=r, column=col_tr).value)
        if not sec and not en and not tr:
            continue
        if not sec:
            # continuation row without section label: append to last section
            sec = order[-1] if order else "_UNKNOWN"
        if sec not in sections:
            sections[sec] = []
            order.append(sec)
        sections[sec].append({"en": en, "tr": tr, "row": r})
    return sections, order


def load_language(path):
    wb = openpyxl.load_workbook(path, data_only=True)
    out = {}
    out["CH_COOLANT"] = read_sheet_table(wb["Coolants"], 1, 2, 3)
    out["CH_E-PULSE LC COOLANT"] = read_sheet_table(wb["E-Pulse"], 1, 2, 3)
    return out


def main():
    per_lang = {}
    for lang in LANGS:
        path = os.path.join(TRANS_DIR, f"{lang}_CH_AMF 2026_Product display_rev_final.xlsx")
        per_lang[lang] = load_language(path)

    master = {}
    problems = []
    endrift = []

    for product in ["CH_COOLANT", "CH_E-PULSE LC COOLANT"]:
        # canonical section list: union preserving ES order, then extras
        ref_sections, ref_order = per_lang["ES"][product]
        all_order = list(ref_order)
        for lang in LANGS[1:]:
            _, order = per_lang[lang][product]
            for sec in order:
                if sec not in all_order:
                    all_order.append(sec)
                    problems.append(f"{product}: section {sec} only in {lang}")

        out_sections = {}
        for sec in all_order:
            n_blocks = max(
                len(per_lang[lang][product][0].get(sec, [])) for lang in LANGS)
            blocks = []
            for bi in range(n_blocks):
                block = {"en": None}
                for lang in LANGS:
                    rows = per_lang[lang][product][0].get(sec, [])
                    if bi >= len(rows):
                        block[lang] = None
                        problems.append(f"{product}/{sec}[{bi}]: no row in {lang} file")
                        continue
                    row = rows[bi]
                    block[lang] = row["tr"]
                    if not row["tr"]:
                        problems.append(f"{product}/{sec}[{bi}]: MISSING {lang} translation")
                    if row["en"]:
                        if block["en"] is None:
                            block["en"] = row["en"]
                        elif norm_for_diff(row["en"]) != norm_for_diff(block["en"]):
                            endrift.append((product, sec, bi, lang, block["en"], row["en"]))
                blocks.append(block)
            out_sections[sec] = {"blocks": blocks}
        master[product] = out_sections

    applied_fallbacks = []
    for (product, sec, bi, lang), fb in FALLBACKS.items():
        block = master[product][sec]["blocks"][bi]
        if not block.get(lang):
            block[lang] = fb["text"]
            applied_fallbacks.append({"product": product, "section": sec,
                                      "block": bi, "lang": lang, "note": fb["note"]})
    master["_fallbacks"] = applied_fallbacks

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(master, f, ensure_ascii=False, indent=1)

    products = {k: v for k, v in master.items() if not k.startswith("_")}

    print("=== STRUCTURE ===")
    for product, sections in products.items():
        nb = sum(len(s["blocks"]) for s in sections.values())
        print(f" {product}: {len(sections)} sections, {nb} text blocks")

    print("\n=== PROBLEMS ===")
    if problems:
        for p in problems:
            print(" !", p)
    else:
        print(" none")

    print(f"\n=== SUBSTANTIVE EN-COPY DRIFT (normalized) : {len(endrift)} ===")
    for product, sec, bi, lang, a, b in endrift[:8]:
        print(f" {product}/{sec}[{bi}] {lang}:")
        print(f"   ES-file EN: {a[:90]!r}")
        print(f"   {lang}-file EN: {b[:90]!r}")

    print("\n=== LENGTH EXPANSION vs EN ===")
    for lang in LANGS:
        ratios = []
        for product, sections in products.items():
            for sec, data in sections.items():
                for bi, block in enumerate(data["blocks"]):
                    en, tr = block["en"], block.get(lang)
                    if en and tr:
                        ratios.append((len(tr) / max(len(en), 1), f"{sec}[{bi}]"))
        ratios.sort(reverse=True)
        avg = sum(r for r, _ in ratios) / len(ratios)
        over = sum(1 for r, _ in ratios if r > 1.35)
        print(f" {lang}: avg x{avg:.2f} | max x{ratios[0][0]:.2f} ({ratios[0][1]}) | blocks >135%: {over}")

    print("\n=== LEADING BULLET MARKERS (candidate strips) ===")
    for product, sections in products.items():
        for sec, data in sections.items():
            for bi, block in enumerate(data["blocks"]):
                marks = []
                for lang in ["en"] + LANGS:
                    t = block.get(lang)
                    if t:
                        n = sum(1 for ln in t.split("\n") if BULLET_RE.match(ln))
                        if n:
                            marks.append(f"{lang}:{n}")
                if marks:
                    print(f" {sec}[{bi}]: {' '.join(marks)}")

    print("\n=== LONGEST WORDS (width risk) ===")
    for lang in LANGS:
        words = []
        for product, sections in products.items():
            for sec, data in sections.items():
                for block in data["blocks"]:
                    t = block.get(lang)
                    if t:
                        for w in re.split(r"[\s/]+", t):
                            words.append((len(w), w, sec))
        words.sort(reverse=True)
        print(f" {lang}: " + " | ".join(f"'{w}' ({l}ch, {s.split('_')[-1]})" for l, w, s in words[:3]))

    print(f"\nWrote {OUT_PATH}")


if __name__ == "__main__":
    main()
