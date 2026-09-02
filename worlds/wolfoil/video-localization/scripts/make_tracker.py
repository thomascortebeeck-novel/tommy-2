#!/usr/bin/env python3
"""CH_VIDEO_TRACKER.xlsx -- the one overview of every Champion video.

One row per frame (comp), one status cell per language, built ENTIRELY from
the pipeline's own state so it can be regenerated at any moment:

    python scripts/make_tracker.py

Sources: packages/EN-masters (Wolf's export set = the deliverable list),
render manifests (jobs_*manifest.json), gate reports, qc_en_diff.csv,
qc_reviewed_ok.csv, run-logs/review_problems.txt, the delivery/ tree,
frameio_uploaded.json (per-file asset ids -> links), and
run-logs/ch_masters_reconciliation.json (blocked / not-in-aep classes).
"""
import csv
import glob
import json
import os
import re
import sys

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
FRAMEIO_PROJECT = "9998b530-ee03-40f0-ae9b-780aadc929b1"
SAN = lambda s: re.sub(r'[\\/:*?"<>|]', "_", s)

# Dropbox: only the MULTI E-ATF FLUID folder has been shared with us so far
# (Peter Van den Neucker's share).  Per-file links captured 12 Aug.
DB_RLKEY = "cnnh45tb8wc6tr7mfonbq0awi"
DB_FLUID_FOLDER = ("https://www.dropbox.com/scl/fo/yw0r2yk53y3qf9xzifu2q/"
                   "AOlD8K0QPe-ed7WVjTOTQ2U/EN_CH_E-PULSE%20MULTI%20E-ATF%20FLUID"
                   "?rlkey=" + DB_RLKEY + "&dl=0")
DB_FILE_TOKENS = {  # comp -> per-file token in the share
    "EN_CH_E-PULSE MULTI E-ATF FLUID_0": "AIckATvKffllfyQALVX0fw8",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_1-PURPOSE": "AF3vxQ3o9IlHRrC4LpXobvE",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_2": "AFyHTrw79VKLjo_jAMHWk0Q",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_3": "AGAJtGZSngPy3zRPz7hLBx0",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_4": "AOybHPTTUs--6SiAEn75oIY",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_5": "ALoU3Hz9sQXZwZIW_9UW4sA",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_6": "AJvuJKmE7MoWRMcn_QJZj0I",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_7": "AK2yXiPib0xZkspI5IHBJU0",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_8": "AICAuQJYdwD3ti_agkhBHtM",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_9": "AJg2QCdCWZxSMisOfylU33M",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_10-KEYBENEFITS": "ACZRzH-04pxb97zu-SGkZYQ",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_11": "AJsvu0nchiOMbv131IWIgrI",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_12": "AJwUxK5RwF4q9N7znBnvIec",
    "EN_CH_E-PULSE MULTI E-ATF FLUID_13": "AJoV44pv803b2vZ28TFZ26s",
}


# Product folder links from the share ROOT ("EN_CH_AMF 2026_Product
# display", Peter Van den Neucker) -- captured 13 Aug via Thomas's link.
DB_FOLDER_TOKENS = {
    "EN_CH_COOLANT": "AOtM9RJFgzQvqOxtdsTqyZ0/EN_CH_COOLANT",
    "EN_CH_E-PULSE LC COOLANT": "ADSvzMJxs6S5GhF3D_vRuOU/EN_CH_E-PULSE%20LC%20COOLANT",
    "EN_CH_E-PULSE MULTI E-ATF FLUID": "AOlD8K0QPe-ed7WVjTOTQ2U/EN_CH_E-PULSE%20MULTI%20E-ATF%20FLUID",
    "EN_CH_OEM SPECIFIC 0W-30": "AN71RdDSxEn5hlPwFSqPdU0/EN_CH_OEM%20SPECIFIC%200W-30",
    "EN_CH_OEM SPECIFIC 5W-30 HYDRO HD": "ANwUpGAf8LkgNgHpSpELtsc/EN_CH_OEM%20SPECIFIC%205W-30%20HYDRO%20HD",
    "EN_CH_OEM SPECIFIC 5W-30 UHPD": "AGP6oAp-35GMzBC-t8V-N24/EN_CH_OEM%20SPECIFIC%205W-30%20UHPD%20EXTRA",
    "EN_CH_OEM SPECIFIC 5W30  C2_C3": "AH6eugYwjet1dd9BmL_nqsA/EN_CH_OEM%20SPECIFIC%205W30%20C2%3AC3",
    "EN_CH_PRO MTF 80W90": "AKa8A35eQFt71nEXTtpWF5M/EN_CH_PRO%20MTF%2080W-90%20LS%20GL%205%20ZF-N",
    "EN_CH_PRO RACING ESTER 0W-40 MS": "AE_2WZCe9HuLqekmzEwjihc/EN_CH_PRO%20RACING%200W-40%20MS",
    "EN_CH_PRO RACING ESTER 10W-60 FS": "AB_NBXMzgJL43KZl5V1cpQk/EN_CH_PRO%20RACING%2010W-60%20FS",
}


def dropbox_link(comp):
    tok = DB_FILE_TOKENS.get(comp)
    if tok:
        name = comp.replace(" ", "%20")
        return ("https://www.dropbox.com/scl/fo/yw0r2yk53y3qf9xzifu2q/%s/"
                "EN_CH_E-PULSE%%20MULTI%%20E-ATF%%20FLUID/%s.mp4?rlkey=%s&dl=0"
                % (tok, name, DB_RLKEY))
    # longest-prefix match onto the product folder
    best = ""
    for prefix, ftok in DB_FOLDER_TOKENS.items():
        if comp.startswith(prefix) and len(prefix) > len(best):
            best = prefix
    if best:
        return ("https://www.dropbox.com/scl/fo/yw0r2yk53y3qf9xzifu2q/%s"
                "?rlkey=%s&dl=0" % (DB_FOLDER_TOKENS[best], DB_RLKEY))
    return ""            # e.g. the Coolant Technology infographics


def product_of(comp):
    stem = re.sub(r"_\d+[A-Za-z0-9&+ -]*$", "", comp)
    return re.sub(r"^EN_CH_", "", stem) or comp


def load():
    masters = {}
    for dp, _dn, fn in os.walk("packages/EN-masters"):
        if "archive" in dp.lower():
            continue
        for f in fn:
            if f.lower().endswith(".mp4") and (f.startswith("EN_CH_")
                                               or f.startswith("CH_Coolant Technology")):
                masters[os.path.splitext(f)[0]] = os.path.join(dp, f)

    qc = {}
    p = "delivery/_reports/qc_en_diff.csv"
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding="utf-8")):
            qc[(r["comp"], r["lang"])] = r["verdict"]

    ok = {}
    p = "delivery/_reports/qc_reviewed_ok.csv"
    if os.path.exists(p):
        for r in csv.DictReader(open(p, encoding="utf-8")):
            ok[(SAN(r["comp"]), r["lang"])] = r["why"][:120]

    probs = {}
    p = "run-logs/review_problems.txt"
    if os.path.exists(p):
        for line in open(p, encoding="utf-8"):
            m = re.match(r"PROBLEM\|([^|]+)\|([^|]+)\|(.*)", line.strip())
            if m:
                comp, lang, why = m.groups()
                langs = LANGS if lang == "ALL" else [lang]
                for L in langs:
                    probs[(SAN(comp), L)] = why[:160]

    held = {}
    for rep in glob.glob("delivery/_reports/gate_*.txt"):
        for line in open(rep, encoding="utf-8"):
            m = re.match(r"HELD\s+(\S+)\s+(.*?)(?:\s{2,}|$)", line.strip())
            if m and m.group(2).strip():
                held[(SAN(m.group(2).strip()), m.group(1))] = "held at render gate"

    # run_batch derives its manifest from the JOBS-FILE path, so a joblist
    # written to run-logs/ puts its manifest there too.  Globbing the repo root
    # alone found the 16 stale manifests of earlier runs and MISSED the live
    # one: 241 rendered videos would have been reported as not rendered, which
    # is the same silent-rot failure that once showed 126 deliverables as
    # "need client aep".  Search both, and keep this in step with wherever
    # joblists are written.
    # Seventeen manifests now overlap on the same comp-languages, so MERGE
    # ORDER is the whole answer.  Oldest first, each record overwriting the
    # last, because the newest run is the one that describes the files on disk:
    # a `failed` from an August 10 batch was outranking tonight's success and
    # labelling 69 freshly rendered videos "render blocked".
    rendered, failed, render_mtime = {}, {}, {}
    mans = sorted(glob.glob("jobs_*manifest*.json")
                  + glob.glob("run-logs/jobs_*manifest*.json"),
                  key=lambda p: os.path.getmtime(p))
    for mf in mans:
        try:
            data = json.load(open(mf, encoding="utf-8"))
        except Exception:
            continue
        for rec in data.values():
            if not isinstance(rec, dict) or "comp" not in rec:
                continue
            key = (SAN(rec["comp"]), rec.get("lang", "?"))
            if rec.get("state") == "done":
                rendered[key] = rec.get("output", "")
                failed.pop(key, None)      # a later success retires the failure
                out = rec.get("output") or ""
                if os.path.exists(out):
                    render_mtime[key] = os.path.getmtime(out)
            elif rec.get("state") == "failed":
                failed[key] = rec.get("error", "render failed")
                rendered.pop(key, None)    # and a later failure retires success

    fio = {}
    p = "delivery/_reports/frameio_uploaded.json"
    if os.path.exists(p):
        for entry in json.load(open(p, encoding="utf-8")).values():
            fio[entry["name"]] = entry["id"]

    delivery = {}
    for dp, _dn, fn in os.walk("delivery"):
        if "_reports" in dp or "_old_flat" in dp:
            continue
        for f in fn:
            if f.lower().endswith(".mp4"):
                delivery[f] = os.path.join(dp, f)

    recon = {}
    p = "run-logs/ch_masters_reconciliation.json"
    if os.path.exists(p):
        cats = json.load(open(p, encoding="utf-8"))
        for cat, comps in cats.items():
            for c in comps:
                recon[SAN(c)] = cat
    return (masters, qc, ok, probs, held, rendered, failed, fio, delivery,
            recon, render_mtime)


def status_of(comp, lang, ctx):
    (masters, qc, ok, probs, held, rendered, failed, fio, delivery, recon,
     render_mtime) = ctx
    sc = SAN(comp)
    deliv_name = None
    for f, path in delivery.items():
        if f == "%s_%s.mp4" % (lang, sc[3:] if sc.startswith("EN_") else sc):
            deliv_name = f
            break

    # A newer render outranks every older verdict about the older file.  Wolf
    # look at frame.io, so "ON FRAME.IO (cleared)" over a copy that has since
    # been re-rendered is the most expensive thing this sheet can say: it reads
    # as finished work when the delivered video is the superseded one.  Tonight
    # that covered 92 videos re-rendered with the translator's bold.
    stale_deliv = False
    if deliv_name and (sc, lang) in render_mtime:
        try:
            stale_deliv = (os.path.getmtime(delivery[deliv_name])
                           < render_mtime[(sc, lang)] - 60)
        except OSError:
            stale_deliv = False

    verdict = qc.get((sc, lang))
    if (sc, lang) in probs:
        return ("HELD: " + probs[(sc, lang)], "red", None)
    if verdict == "NO-CHANGE":
        return ("HELD: untranslated (no change vs EN)", "red", None)
    if stale_deliv:
        return ("RE-RENDERED - delivered copy superseded, needs re-upload",
                "yellow", None)
    if (sc, lang) in ok or verdict == "PASS":
        if deliv_name and deliv_name in fio:
            url = "https://next.frame.io/project/%s/view/%s" % (
                FRAMEIO_PROJECT, fio[deliv_name])
            return ("ON FRAME.IO (cleared)", "green", url)
        if deliv_name:
            return ("cleared - in delivery, upload pending", "green", None)
        return ("cleared - awaiting delivery run", "green", None)
    if verdict == "NEEDS-REVIEW":
        return ("rendered - awaiting review", "yellow", None)
    if verdict == "NO-MASTER":
        return ("rendered - no EN master match for QC", "yellow", None)
    if (sc, lang) in held:
        return ("HELD at gate (copy/row warns)", "red", None)
    if (sc, lang) in failed:
        # Not every render failure is missing artwork -- tonight's was an AE
        # TimeoutExpired -- and a label that names the wrong cause sends the
        # reader to the client for a file that is already on disk.
        err = str(failed[(sc, lang)]).split("\n")[0][:60]
        return ("render FAILED: " + (err or "unknown"), "red", None)
    if (sc, lang) in rendered:
        return ("rendered - awaiting QC", "yellow", None)
    cat = recon.get(sc)
    if cat == "asset-blocked":
        return ("blocked: missing artwork (not rendered)", "red", None)
    if cat == "not-in-inventory":
        return ("not in our project files - need client aep", "grey", None)
    return ("not rendered yet", "grey", None)


def main():
    ctx = load()
    masters = ctx[0]
    fio = ctx[7]
    comps = sorted(masters)

    wb = Workbook()
    ws = wb.active
    ws.title = "Videos"
    fills = {"green": PatternFill("solid", fgColor="C6EFCE"),
             "yellow": PatternFill("solid", fgColor="FFEB9C"),
             "red": PatternFill("solid", fgColor="FFC7CE"),
             "grey": PatternFill("solid", fgColor="D9D9D9")}
    head = ["Product", "Frame (EN comp)", "Dropbox (Wolf export)",
            "EN master on PC", "Local render name", "Client delivery name"] + LANGS + ["Issues / notes"]
    ws.append(head)
    for c in ws[1]:
        c.font = Font(bold=True)

    counts = {}
    for comp in comps:
        sc = SAN(comp)
        row = [product_of(comp), comp,
               "link" if dropbox_link(comp) else "(folder link needed)",
               masters[comp],
               "output/batch/<LANG>/%s_<LANG>.mp4" % sc,
               # <CATEGORY> is one of make_delivery.CATEGORIES -- there are
               # four since 14 Aug, so naming one here would be wrong for any
               # tracker that grows past the Champion product set.
               "delivery/<LANG>/<CATEGORY>/.../<LANG>_%s.mp4" % (sc[3:] if sc.startswith("EN_") else sc)]
        notes = set()
        cells = []
        for lang in LANGS:
            txt, color, url = status_of(comp, lang, ctx)
            cells.append((txt, color, url))
            counts[txt.split(":")[0]] = counts.get(txt.split(":")[0], 0) + 1
            if txt.startswith("HELD:"):
                notes.add("%s: %s" % (lang, txt[6:]))
        row += [c[0] for c in cells]
        row.append(" | ".join(sorted(notes))[:500])
        ws.append(row)
        r = ws.max_row
        if dropbox_link(comp):
            ws.cell(row=r, column=3).hyperlink = dropbox_link(comp)
            ws.cell(row=r, column=3).font = Font(color="0563C1", underline="single")
        for i, (txt, color, url) in enumerate(cells):
            cell = ws.cell(row=r, column=7 + i)
            cell.fill = fills[color]
            if url:
                cell.hyperlink = url
                cell.font = Font(color="0563C1", underline="single")

    widths = [26, 44, 22, 50, 44, 48] + [30] * 6 + [70]
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "C2"
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(vertical="top", wrap_text=True)

    s = wb.create_sheet("Summary")
    s.append(["Status", "Count (video-language)"])
    for k in sorted(counts, key=lambda k: -counts[k]):
        s.append([k, counts[k]])
    s.append([])
    s.append(["Total frames (comps)", len(comps)])
    s.append(["Total videos (x6 languages)", len(comps) * 6])
    s.append(["On frame.io (all uploads recorded)", len(fio)])
    for c in s[1]:
        c.font = Font(bold=True)
    s.column_dimensions["A"].width = 45
    s.column_dimensions["B"].width = 24

    lg = wb.create_sheet("How to read + refresh")
    for line in [
        "Regenerate any time:  python scripts/make_tracker.py",
        "",
        "Green  = cleared by QC (pixel gate vs EN master + frame review); link opens frame.io when uploaded.",
        "Yellow = rendered, waiting on QC or review.",
        "Red    = held with a named problem (never reaches frame.io until fixed).",
        "Grey   = cannot render yet (missing artwork or comp not in our project files).",
        "",
        "Dropbox column: only the E-PULSE MULTI E-ATF FLUID folder link has been shared so far",
        "(Peter Van den Neucker's share). Paste the other product folder links and rerun to fill them in.",
        "Sources: packages/EN-masters, jobs_*manifest.json, gate reports, qc_en_diff.csv,",
        "qc_reviewed_ok.csv, review_problems.txt, delivery/ tree, frameio_uploaded.json.",
    ]:
        lg.append([line])
    lg.column_dimensions["A"].width = 110

    out = "CH_VIDEO_TRACKER.xlsx"
    try:
        wb.save(out)
    except PermissionError:
        out = "CH_VIDEO_TRACKER.new.xlsx"
        wb.save(out)
        print("main tracker open in Excel -- fresh copy saved as %s "
              "(close Excel and rerun to refresh in place)" % out)
    try:
        with open("CH_VIDEO_TRACKER.csv", "w", newline="",
                  encoding="utf-8-sig") as fh:
            w = csv.writer(fh)
            w.writerow(head)
            for row in ws.iter_rows(min_row=2, values_only=True):
                w.writerow(row)
    except PermissionError:
        print("CSV twin skipped -- file open in Excel")
    print("%s: %d frames x 6 languages" % (out, len(comps)))


if __name__ == "__main__":
    sys.exit(main())
