#!/usr/bin/env python3
"""Everything that has to be TRUE after a client deck re-issue, in one run.

Wolf Oil have now re-issued the decks twice in two days, in two different
shapes, and will do it again the moment Toni finishes the bold pass.  Each
time, the same five questions have to be answered before the render wave may
move, and answering them by hand is how a lost unit slips through:

  deck-diff   what actually changed in the client's files, per package and
              per language -- lines added, removed, and translations changed
  unit-proof  no workbook unit may disappear; every key that does must have a
              named heir carrying the same English
  apply-diff  the same proof one stage later, on the files the renderer eats,
              with the two sides built by the SAME code so the comparison
              measures the deck and not our own drift
  fixwave     merge every comp x language whose COPY changed into the
              re-render list (styling-only changes are reported, not merged)
  asks        the client-facing list: English with no translation anywhere in
              the files they sent, each row carrying the evidence that the
              string is absent from all twelve decks

Usage (all sections, the defaults the shell driver passes):
    python scripts/reingest_check.py --baseline-suffix pre_14aug
    python scripts/reingest_check.py --only asks
"""
import argparse
import collections
import csv
import io
import json
import os
import re
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RUNLOGS = os.path.join(BASE, "run-logs")
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
PACKAGES = ["CH_product_display", "WL_connect_pillar"]

DASHES = {c: "-" for c in "‐‑‒–—―−"}
QUOTES = {c: "'" for c in "‘’‛′"}


def norm(s):
    if s is None:
        return ""
    s = unicodedata.normalize("NFKC", str(s))
    s = "".join(DASHES.get(c, QUOTES.get(c, c)) for c in s)
    s = s.replace(" ", " ").replace("⏎", " ")
    return re.sub(r"\s+", " ", s).strip()


def key(s):
    return norm(s).casefold()


def cell_lines(v):
    if v is None:
        return []
    s = str(v).replace("\r\n", "\n").replace("\r", "\n")
    return [ln.strip() for ln in s.split("\n") if ln.strip()]


# --------------------------------------------------------------------------
# reading a deck, whichever of the three shapes it is written in
# --------------------------------------------------------------------------
PROD_RE = re.compile(r"^(.*?)\s*\(\s*(\d{4,6})\s*\)\s*$")


def _blocks(ws, label_set):
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 8)):
        cols = [c.column for c in row
                if c.value is not None
                and str(c.value).strip().lower() in label_set]
        if cols:
            return row[0].row, cols
    return None, []


def _read_blocked(ws, header, blocks, comp_from_col):
    bounds = sorted(blocks) + [ws.max_column + 1]
    out = []
    for col in blocks:
        nxt = bounds[bounds.index(col) + 1]
        en_col, tr_col = col + 1, col + 2
        for c in range(col + 1, min(nxt, ws.max_column + 1)):
            v = ws.cell(row=header, column=c).value
            lab = str(v).strip().lower() if v else ""
            if lab.startswith("new copy") or lab == "en":
                en_col = c
            elif lab.startswith("translation"):
                tr_col = c
        label = ""
        if not comp_from_col:
            for r in range(1, header):
                v = ws.cell(row=r, column=col).value
                if v and str(v).strip():
                    m = PROD_RE.match(str(v).strip())
                    label = (m.group(1) if m else str(v).strip()).strip()
                    break
        for r in range(header + 1, ws.max_row + 1):
            a = ws.cell(row=r, column=col).value
            if comp_from_col and a and str(a).strip():
                label = str(a).strip()
            en = ws.cell(row=r, column=en_col).value
            tr = ws.cell(row=r, column=tr_col).value
            if comp_from_col:
                if en is None or not str(en).strip():
                    continue
            elif a is None or not str(a).strip().isdigit():
                continue
            out.append((label, en, tr))
    return out


def read_deck(path):
    import openpyxl
    wb = openpyxl.load_workbook(path, data_only=True)
    rows = []
    for ws in wb.worksheets:
        hdr, blocks = _blocks(ws, {"frame #"})
        if blocks:
            rows += _read_blocked(ws, hdr, blocks, comp_from_col=False)
            continue
        hdr, blocks = _blocks(ws, {"section"})
        if blocks:
            rows += _read_blocked(ws, hdr, blocks, comp_from_col=True)
            continue
        comp = ""
        for row in ws.iter_rows(min_row=1):
            a = row[0].value if len(row) > 0 else None
            en = row[1].value if len(row) > 1 else None
            tr = row[2].value if len(row) > 2 else None
            if a and str(a).strip():
                comp = str(a).strip()
            if en is None or not str(en).strip():
                continue
            if str(en).strip().lower() in ("en", "new copy 2026"):
                continue
            rows.append((comp, en, tr))
    wb.close()
    return rows


def deck_dir_rows(d, lang):
    rows = []
    if not os.path.isdir(d):
        return rows
    for f in sorted(os.listdir(d)):
        if f.endswith(".xlsx") and f.upper().startswith(lang + "_") \
                and not f.startswith("~$"):
            rows += read_deck(os.path.join(d, f))
    return rows


def pairs(rows):
    """English line -> (label, english, translation), first non-empty wins."""
    out = collections.OrderedDict()
    for label, en, tr in rows:
        en_lines, tr_lines = cell_lines(en), cell_lines(tr)
        if not en_lines:
            continue
        if tr_lines and len(en_lines) == len(tr_lines):
            z = list(zip(en_lines, tr_lines))
        else:
            blob = " ".join(tr_lines)
            z = [(e, blob) for e in en_lines]
        for e, t in z:
            k = key(e)
            if not k:
                continue
            prev = out.get(k)
            if prev is None or (not prev[2] and t):
                out[k] = (label, norm(e), norm(t))
    return out


def translated(en, tr):
    return bool(tr) and key(tr) != key(en)


# --------------------------------------------------------------------------
# sections
# --------------------------------------------------------------------------
def section_deck_diff(suffix):
    print("\n===== DECK DIFF (baseline: translations_%s) =====" % suffix)
    report = {}
    for pkg in PACKAGES:
        old_d = os.path.join(BASE, "client", pkg, "translations_" + suffix)
        new_d = os.path.join(BASE, "client", pkg, "translations")
        if not os.path.isdir(old_d):
            print("  %s: no baseline, skipped" % pkg)
            continue
        print("  ### " + pkg)
        report[pkg] = {}
        for lang in LANGS:
            o = pairs(deck_dir_rows(old_d, lang))
            n = pairs(deck_dir_rows(new_d, lang))
            add = [k for k in n if k not in o]
            rem = [k for k in o if k not in n]
            chg = [k for k in n if k in o and o[k][2] != n[k][2]]
            ot = sum(1 for k in o if translated(o[k][1], o[k][2]))
            nt = sum(1 for k in n if translated(n[k][1], n[k][2]))
            newly = [k for k in chg + add
                     if translated(n[k][1], n[k][2])
                     and not (k in o and translated(o[k][1], o[k][2]))]
            report[pkg][lang] = {
                "en_lines": [len(o), len(n)], "translated": [ot, nt],
                "added": len(add), "removed": len(rem), "changed": len(chg),
                "newly_translated": len(newly),
                "_added": add[:400], "_removed": rem[:400],
                "_changed": chg[:400],
            }
            print("    %-3s EN lines %4d -> %4d | translated %4d -> %4d | "
                  "+%-4d -%-4d changed %-4d | newly translated %d"
                  % (lang, len(o), len(n), ot, nt, len(add), len(rem),
                     len(chg), len(newly)))
    out = os.path.join(RUNLOGS, "deck_diff_latest.json")
    json.dump(report, io.open(out, "w", encoding="utf-8"), ensure_ascii=False)
    print("  -> " + os.path.relpath(out, BASE))
    return report


def _wb(d, lang):
    p = os.path.join(d, "%s.csv" % lang)
    out = {}
    if not os.path.exists(p):
        return out
    with io.open(p, encoding="utf-8-sig") as fh:
        for i, row in enumerate(csv.reader(fh)):
            if i and len(row) >= 4:
                out[row[0]] = row[3]
    return out


def section_unit_proof(suffix):
    old_d = os.path.join(BASE, "workbooks-client_" + suffix)
    new_d = os.path.join(BASE, "workbooks-client")
    print("\n===== UNIT PROOF (baseline: %s) ====="
          % os.path.basename(old_d))
    if not os.path.isdir(old_d):
        print("  no baseline, skipped")
        return 0
    lost_total = 0
    print("  %-4s %8s %8s %7s %7s %8s"
          % ("lang", "before", "after", "gained", "lost", "changed"))
    lost_keys = collections.Counter()
    for lang in LANGS:
        o, n = _wb(old_d, lang), _wb(new_d, lang)
        lost = [k for k in o if k not in n]
        lost_total += len(lost)
        for k in lost:
            lost_keys[k] += 1
        print("  %-4s %8d %8d %7d %7d %8d"
              % (lang, len(o), len(n), len([k for k in n if k not in o]),
                 len(lost), len([k for k in n if k in o and o[k] != n[k]])))
    if lost_keys:
        print("  KEYS LOST (each needs a named heir):")
        for k, v in sorted(lost_keys.items()):
            print("    x%d  %s" % (v, k))
    else:
        print("  no unit lost in any language")
    return lost_total


def _apply(d):
    out = {}
    if not os.path.isdir(d):
        return out
    for fn in sorted(os.listdir(d)):
        if not fn.endswith(".txt") or fn.endswith("_report.txt"):
            continue
        stem = fn[:-4]
        if "_" not in stem:
            continue
        slug, lang = stem.rsplit("_", 1)
        if lang not in LANGS:
            continue
        cur, txt, runs, src = None, "", [], ""
        for raw in io.open(os.path.join(d, fn), encoding="utf-8"):
            line = raw.rstrip("\n")
            if line.startswith("LAYER|"):
                _, comp, idx, name = line.split("|", 3)
                cur, txt, runs, src = (lang, comp, idx, name), "", [], ""
            elif cur and line.startswith("TEXT|"):
                txt = line[5:]
            elif cur and line.startswith("SRC|"):
                src = line[4:]
            elif cur and line.startswith("RUN|"):
                runs.append(line)
            elif line == "ENDLAYER" and cur:
                out[cur] = (txt, "\n".join(runs), src)
                cur = None
    return out


def section_apply_diff(a_dir, b_dir, merge_fixwave):
    print("\n===== APPLY DIFF (%s -> %s) ====="
          % (os.path.basename(a_dir), os.path.basename(b_dir)))
    a, b = _apply(a_dir), _apply(b_dir)
    if not a:
        print("  no baseline apply files, skipped")
        return 0
    by_src = collections.defaultdict(list)
    for (lang, comp, idx, name), v in b.items():
        by_src[(lang, v[2])].append((comp, idx, name))
    copy_chg = collections.defaultdict(set)
    style_chg = collections.defaultdict(set)
    orphan = []
    print("  %-4s %8s %8s %7s %7s %8s"
          % ("lang", "before", "after", "gained", "lost", "copy-chg"))
    for lang in LANGS:
        ka = {k for k in a if k[0] == lang}
        kb = {k for k in b if k[0] == lang}
        chg = [k for k in ka & kb if a[k][0] != b[k][0]]
        sty = [k for k in ka & kb if a[k][0] == b[k][0] and a[k][1] != b[k][1]]
        for k in list(kb - ka) + list(ka - kb) + chg:
            copy_chg[k[1]].add(lang)
        for k in sty:
            style_chg[k[1]].add(lang)
        for k in ka - kb:
            if not by_src.get((lang, a[k][2])):
                orphan.append(k)
        print("  %-4s %8d %8d %7d %7d %8d"
              % (lang, len(ka), len(kb), len(kb - ka), len(ka - kb), len(chg)))
    lost = [k for k in a if k not in b]
    print("  layers no longer targeted: %d | WITHOUT an heir carrying the "
          "same English: %d" % (len(lost), len(orphan)))
    for k in orphan:
        print("    *** NO HEIR *** %s" % (k,))
    print("  copy changed        : %d comps, %d comp-languages"
          % (len(copy_chg), sum(len(v) for v in copy_chg.values())))
    print("  styling-only changed: %d comps, %d comp-languages"
          % (len(style_chg), sum(len(v) for v in style_chg.values())))
    if merge_fixwave:
        fix = os.path.join(RUNLOGS, "fixwave_comps.json")
        old = json.load(io.open(fix, encoding="utf-8")) \
            if os.path.exists(fix) else {}
        before = (len(old), sum(len(v) for v in old.values()))
        for comp, langs in copy_chg.items():
            cur = set(old.get(comp, []))
            old[comp] = sorted(cur | langs,
                               key=lambda x: LANGS.index(x)
                               if x in LANGS else 99)
        out = collections.OrderedDict((k, old[k]) for k in sorted(old))
        json.dump(out, io.open(fix, "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        print("  fixwave_comps.json: %d comps / %d comp-languages -> "
              "%d / %d" % (before[0], before[1], len(out),
                           sum(len(v) for v in out.values())))
    return len(orphan)


def section_asks():
    """The client list, each row carrying the evidence for its own claim."""
    print("\n===== CLIENT ASKS =====")
    p = os.path.join(RUNLOGS, "untranslated_census.json")
    if not os.path.exists(p):
        print("  no census yet -- run scripts/census_untranslated.py first")
        return
    d = json.load(io.open(p, encoding="utf-8"))
    per = collections.defaultdict(lambda: [set(), set(), ""])
    for k, rows in d["by_comp_lang"].items():
        comp, lang = k.rsplit("|", 1)
        for r in rows:
            if r["class"] == "ENGLISH-NO-ENTRY" and \
                    r["why"].startswith("client-ask"):
                e = r["english"].strip()
                per[e][0].add(comp)
                per[e][1].add(lang)
                per[e][2] = r["why"]

    # Toni: "if anything is missing, it can be found in the files".  So test
    # exactly that claim: does the English appear ANYWHERE in the twelve decks
    # the client has sent -- any sheet, any column, any language file?
    lines, blob = set(), {}
    for lang in LANGS:
        acc = []
        for pkg in PACKAGES:
            for label, en, tr in deck_dir_rows(
                    os.path.join(BASE, "client", pkg, "translations"), lang):
                for ln in cell_lines(en):
                    lines.add(key(ln))
                acc.append("%s\n%s\n%s" % (label, en, tr))
        blob[lang] = key("\n".join(acc))

    rows = []
    for e, (comps, langs, why) in sorted(per.items()):
        probe = key(e.replace("\n", " "))
        exact = probe in lines
        # Whole-word containment, and only for a phrase: a one-word probe
        # like "country" is a fragment of one of OUR layer splits and matches
        # inside "TOTAL ADDRESSABLE MARKET SIZING BY COUNTRY", which is not
        # evidence that the client supplied the string.
        pat = r"(?<!\w)%s(?!\w)" % re.escape(probe)
        inside = [l for l in LANGS
                  if probe and len(probe.split()) >= 3
                  and re.search(pat, blob[l])]
        rows.append({
            "english": e.replace("\n", " / "),
            "languages_affected": ",".join(sorted(langs)),
            "n_comps": len(comps),
            "confidence": "high" if why == "client-ask" else "low",
            "verdict": ("present as a deck line" if exact else
                        "inside a longer deck line" if inside else
                        "ABSENT from all 12 decks"),
            "one_word_fragment": "yes" if len(probe.split()) < 3 else "",
            "comps": " ; ".join(sorted(comps)),
        })
    out = os.path.join(RUNLOGS, "client_asks_latest.csv")
    with io.open(out, "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, ["english", "languages_affected", "n_comps",
                                "confidence", "verdict", "one_word_fragment",
                                "comps"])
        w.writeheader()
        for r in rows:
            w.writerow(r)
    absent = sum(1 for r in rows if r["verdict"].startswith("ABSENT"))
    print("  %d distinct English strings still need the client" % len(rows))
    print("  %d of them appear in NO deck we hold, in any language "
          "(the evidence line)" % absent)
    for r in rows:
        if not r["verdict"].startswith("ABSENT"):
            print("    found in a deck: %-58s [%s]"
                  % (r["english"][:58], r["verdict"]))
    print("  -> " + os.path.relpath(out, BASE))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--baseline-suffix", default="pre_14aug")
    ap.add_argument("--baseline-apply",
                    default=os.path.join(BASE, "ae-work", "_apply_baseline"))
    ap.add_argument("--apply",
                    default=os.path.join(BASE, "ae-work", "apply"))
    # The re-render list has a DIFFERENT baseline from the loss proof: what
    # must be re-rendered is everything that differs from the apply files the
    # existing videos were actually built from, code drift included.  The loss
    # proof compares like with like.  Using one baseline for both either hides
    # a lost unit or under-scopes the wave.
    ap.add_argument("--shipped-apply", default="")
    ap.add_argument("--no-fixwave", action="store_true")
    ap.add_argument("--only", default="all",
                    choices=["all", "deck-diff", "unit-proof", "apply-diff",
                             "asks"])
    a = ap.parse_args()
    bad = 0
    if a.only in ("all", "deck-diff"):
        section_deck_diff(a.baseline_suffix)
    if a.only in ("all", "unit-proof"):
        section_unit_proof(a.baseline_suffix)
    if a.only in ("all", "apply-diff"):
        bad += section_apply_diff(a.baseline_apply, a.apply, False)
        shipped = a.shipped_apply or os.path.join(
            BASE, "ae-work", "apply_" + a.baseline_suffix)
        if not a.no_fixwave and os.path.isdir(shipped):
            section_apply_diff(shipped, a.apply, True)
    if a.only in ("all", "asks"):
        section_asks()
    if bad:
        print("\nFAIL: %d layer(s) lost with no heir -- do not adopt this "
              "import" % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
