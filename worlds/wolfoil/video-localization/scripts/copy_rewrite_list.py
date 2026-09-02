"""The copy that cannot be made to fit -- one row per (video, language).

Under the revised R6 the fitter shrinks a run as little as it can and takes the
largest size that fits.  A line that STILL does not fit after that search has
run out of typographic room: the only remaining lever is shorter copy.  This
builds the list Wolf needs in order to rewrite it, with the numbers that make
the ask concrete -- what it measures, what it is allowed, and how many
characters that works out to.

Two severities, both sourced from the apply reports:

  OFF SCREEN   FRAMECLIP -- the text crosses the comp frame edge.  BLOCKING
               under R9.3 ("should never be the case", Wolf, 13 Aug); these
               videos are held out of the render queue entirely.
  OVERRUNS BOX BOXCLIP -- the text stays on screen but runs past the box the
               English design gives it.  Ugly, not fatal; the video renders.

Two things the report cannot be trusted for, both learned the hard way:

  * The 7th field of a FRAMECLIP line is the AE LAYER NAME, not the copy.
    Layers were named after whatever they said when the deck was first built,
    and the deck has reflowed since.  The layer named "Low carbon footprint
    without compromising performance" actually carries the BlueHDi sentence.
    Brief a writer from the layer name and they rewrite the wrong line, so
    every row quotes SRC|/TEXT| from the apply input instead.
  * The clipped comp is usually a precomp ("page 0 list_0W30"), which is not a
    video anyone can watch.  Rows resolve to the deliverable that embeds it
    through usages[].root, named the way the CLIENT sees it in the delivery
    folder (NL_CH_..., not EN_CH_..._NL).

    python scripts/copy_rewrite_list.py [--out run-logs/copy_rewrite_list]

Writes .xlsx and .csv side by side.  Reads only what the apply already wrote,
so it is safe to run against a wave in progress -- it reports the state of the
reports on disk at that moment.
"""
import csv
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

APPLY = os.path.join(BASE, "ae-work", "apply")
REPORT_RE = re.compile(r"^(?P<project>.+)_(?P<lang>NL|FR|ES|IT|DE|RU)_report\.txt$")
LANGS = ("NL", "FR", "ES", "IT", "DE", "RU")

SEVERITY = {"FRAMECLIP": "OFF SCREEN (R9.3, blocked)",
            "BOXCLIP": "overruns its box"}

ESC_RE = re.compile(r"\\u([0-9a-fA-F]{4})")
# Carriage return and the 0x03 After Effects writes between the lines of a text
# layer.  Both are real line breaks, and where a line breaks is half of whether
# it fits, so the writer needs to see them.
BREAKS_RE = re.compile(r"[\r\n\x03\x0b\x0c]+")


def readable(s):
    """Turn a stored TEXT|/SRC| value into something a copywriter can read.

    The apply files escape non-ASCII and control characters, so a stored value
    arrives full of backslash-u sequences.  They are decoded here, the break
    characters become real newlines in the cell (the column wraps), and the
    leading and trailing runs of them -- which carry no copy -- are dropped.
    """
    if not s:
        return ""
    s = ESC_RE.sub(lambda m: chr(int(m.group(1), 16)), s)
    s = BREAKS_RE.sub("\n", s)
    return "\n".join(ln.strip() for ln in s.split("\n") if ln.strip())


def visible_len(s):
    """Characters of actual copy -- line breaks are not a budget the writer has."""
    return len(re.sub(r"\s+", " ", s).strip())


def delivery_name(comp, lang):
    """What the client calls it.  EN_CH_COOLANT_0 + NL -> NL_CH_COOLANT_0."""
    stem = comp[3:] if comp.startswith("EN_") else comp
    return "%s_%s" % (lang, stem)


def inventory(project, _cache={}):
    """(roots, layer_comp -> {deliverables}) for one project.

    doc["comps"] lists every comp including precomps, so it cannot say what a
    render target is; usages[].root can, by definition.  `usages` is a list of
    dicts -- treating it as a string drops every precomp layer silently.
    """
    if project in _cache:
        return _cache[project]
    path = os.path.join(BASE, "inventory", project + ".json")
    roots, byc = set(), {}
    if os.path.exists(path):
        doc = json.load(open(path, encoding="utf-8"))
        for lay in doc.get("layers", []):
            for u in (lay.get("usages") or []):
                if isinstance(u, dict) and u.get("root"):
                    byc.setdefault(lay.get("comp"), set()).add(u["root"])
                    roots.add(u["root"])
    _cache[project] = (roots, byc)
    return _cache[project]


def deliverables_for(project, layer_comp):
    roots, byc = inventory(project)
    out = set(byc.get(layer_comp, ()))
    if layer_comp in roots:
        out.add(layer_comp)
    return out


def texts_for(project, lang, _cache={}):
    """{(comp, index): (english, translation)} from the apply INPUT file.

    The report says which layer clipped; only the input file carries what the
    layer actually says, and the whole point of the list is to hand a
    copywriter the sentence.
    """
    key = (project, lang)
    if key in _cache:
        return _cache[key]
    out = {}
    path = os.path.join(APPLY, "%s_%s.txt" % (project, lang))
    if os.path.exists(path):
        comp = idx = None
        tr = src = ""
        with open(path, encoding="utf-8", errors="replace") as fh:
            for line in fh:
                line = line.rstrip("\n")
                if line.startswith("LAYER|"):
                    p = line.split("|")
                    comp, idx = (p[1], p[2]) if len(p) > 2 else (None, None)
                    tr = src = ""
                elif line.startswith("TEXT|"):
                    tr = line[5:]
                elif line.startswith("SRC|"):
                    src = line[4:]
                elif line.startswith("ENDLAYER") and comp is not None:
                    out[(comp, idx)] = (readable(src), readable(tr))
                    comp = idx = None
    _cache[key] = out
    return out


def collect():
    rows = []
    if not os.path.isdir(APPLY):
        return rows
    for fn in sorted(os.listdir(APPLY)):
        m = REPORT_RE.match(fn)
        if not m:
            continue
        project, lang = m.group("project"), m.group("lang")
        with open(os.path.join(APPLY, fn), encoding="utf-8",
                  errors="replace") as fh:
            for line in fh:
                kind = line.split("|", 1)[0]
                if kind not in SEVERITY:
                    continue
                p = [x.strip() for x in line.rstrip("\n").split("|")]
                # FRAMECLIP|comp|index|measured|allowed|chosen|layer-name|note
                comp = p[1] if len(p) > 1 else ""
                idx = p[2] if len(p) > 2 else ""
                measured = p[3] if len(p) > 3 else "-"
                allowed = p[4] if len(p) > 4 else "-"
                chosen = p[5] if len(p) > 5 else "-"
                layer_name = p[6] if len(p) > 6 else ""
                note = p[7] if len(p) > 7 else ""
                english, translation = texts_for(project, lang).get(
                    (comp, idx), ("", ""))

                over = budget = ""
                now = visible_len(translation)
                try:
                    mm, aa = float(measured), float(allowed)
                    over = "%d" % round(mm - aa)
                    if now and mm > 0:
                        # Width scales closely enough with character count to
                        # brief a writer: same sentence, this many fewer
                        # letters.  One character of margin, not zero.
                        budget = "%d" % max(1, int(now * aa / mm) - 1)
                except ValueError:
                    pass

                for root in sorted(deliverables_for(project, comp)) or [comp]:
                    rows.append({
                        "Video (as delivered)": delivery_name(root, lang),
                        "Language": lang,
                        "Issue": SEVERITY[kind],
                        "English source": english,
                        "Current translation": translation,
                        "Chars now": now or "",
                        "Max chars that fit": budget,
                        "Measured px": measured,
                        "Allowed px": allowed,
                        "Over by px": over,
                        "Shrunk to": chosen,
                        "Where": "%s (layer %s)" % (comp, idx),
                        "AE layer name": layer_name,
                        "Deliverable comp": root,
                        "Project": project,
                        "Note": note,
                    })
    # Blocked first, then widest overshoot: that is the order Wolf should work.
    def sort_key(r):
        try:
            over = -int(r["Over by px"])
        except ValueError:
            over = 0
        return (0 if r["Issue"].startswith("OFF") else 1, over,
                r["Video (as delivered)"])
    rows.sort(key=sort_key)
    return rows


COLUMNS = ["Video (as delivered)", "Language", "Issue", "English source",
           "Current translation", "Chars now", "Max chars that fit",
           "Measured px", "Allowed px", "Over by px", "Shrunk to", "Where",
           "AE layer name", "Deliverable comp", "Project", "Note"]


def write_xlsx(rows, path):
    try:
        from openpyxl import Workbook
        from openpyxl.styles import Alignment, Font, PatternFill
    except ImportError:
        return None
    wb = Workbook()
    ws = wb.active
    ws.title = "Copy to rewrite"
    ws.append(COLUMNS)
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="404040")
        c.alignment = Alignment(vertical="center", wrap_text=True)
    blocked = PatternFill("solid", fgColor="FFD6D6")
    for r in rows:
        ws.append([r.get(c, "") for c in COLUMNS])
        if r["Issue"].startswith("OFF"):
            for c in ws[ws.max_row]:
                c.fill = blocked
    widths = {"Video (as delivered)": 34, "English source": 50,
              "Current translation": 50, "Where": 30, "AE layer name": 34,
              "Deliverable comp": 34, "Project": 26, "Issue": 20}
    for i, name in enumerate(COLUMNS, start=1):
        ws.column_dimensions[ws.cell(row=1, column=i).column_letter].width = \
            widths.get(name, 13)
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "A2"
    wb.save(path)
    return path


def main():
    out = "run-logs/copy_rewrite_list"
    if "--out" in sys.argv:
        out = sys.argv[sys.argv.index("--out") + 1]
    rows = collect()

    with open(out + ".csv", "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLUMNS)
        w.writeheader()
        for r in rows:
            w.writerow({c: r.get(c, "") for c in COLUMNS})
    xlsx = write_xlsx(rows, out + ".xlsx")

    blocked = [r for r in rows if r["Issue"].startswith("OFF")]
    print("%d row(s): %d blocked off-screen, %d overrun the box"
          % (len(rows), len(blocked), len(rows) - len(blocked)))
    for r in blocked:
        print("  %-34s over by %-5s px   %s chars -> %s   %r"
              % (r["Video (as delivered)"], r["Over by px"], r["Chars now"],
                 r["Max chars that fit"],
                 (r["Current translation"] or "?").replace("\n", " / ")[:52]))
    print("wrote %s.csv%s" % (out, " and " + xlsx if xlsx else
                              "  (no openpyxl -- csv only)"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
