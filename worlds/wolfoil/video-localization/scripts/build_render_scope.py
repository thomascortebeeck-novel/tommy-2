"""The render scope for one project: changed copy + new fit + headings + gaps.

Four independent reasons a comp needs rendering, and taking any one alone
ships a hole:

  changed   its bound text differs from the previous apply input
  refit     the fit RULE changed, so the same text now renders at a different
            size
  rebuilt   the outline rebuild repaired its heading, so the old file is
            still showing English
  missing   there is no file on disk for it at all

`refit` exists because of a near miss on 16 Aug.  diff_apply_inputs compares
TEXT| lines -- the bound translation -- and the R6 change moved the fit floor,
not the copy.  Every project therefore reported "0 comp(s) changed" while
CH_e_pulse's overflow had just gone from 192 layers to 60.  The wave would have
rendered the handful of missing comps, left all 364 too-wide videos exactly as
they were, and reported success.  A scope built only from text diff cannot see
a rule change; it has to be told.

Prints one make_jobs --include regex covering the union, or exits 1 when the
project has nothing to do -- which the caller must read as "render nothing",
never as "render everything".

    python scripts/build_render_scope.py <wave-dir> <project>
"""
import csv
import glob
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]


def read_text(path):
    """PowerShell's `*>` redirection writes UTF-16LE with a BOM.

    changed.txt is produced that way, so reading it as UTF-8 yields lines full
    of NULs -- no line starts with "<project>\\t", every project reports zero
    changed comps, and the render scope silently collapses to rebuilt-plus-
    missing.  Nothing errors; the wave just quietly renders a fraction of what
    the copy drop changed.  Sniff the BOM instead of assuming.
    """
    with open(path, "rb") as fh:
        raw = fh.read()
    for bom, enc in ((b"\xff\xfe", "utf-16-le"), (b"\xfe\xff", "utf-16-be"),
                     (b"\xef\xbb\xbf", "utf-8-sig")):
        if raw.startswith(bom):
            return raw.decode(enc, "replace")
    # no BOM: UTF-16LE ASCII still shows a NUL in the second byte
    if len(raw) > 1 and raw[1] == 0:
        return raw.decode("utf-16-le", "replace")
    return raw.decode("utf-8", "replace")


def changed_from(wave_dir, proj):
    """The regex line diff_apply_inputs.py wrote for this project."""
    out = set()
    p = os.path.join(wave_dir, "changed.txt")
    if not os.path.exists(p):
        return out
    for line in read_text(p).splitlines():
        if not line.startswith(proj + "\t"):
            continue
        pat = line.split("\t", 1)[1].strip()
        m = re.match(r"^\^\((.*)\)\$$", pat)
        if m:
            for c in m.group(1).split("|"):
                out.add(re.sub(r"\\(.)", r"\1", c))
    return out


FIT_WARN_RE = re.compile(r"^(?:OVERFLOW|ROWWARN|BOXCLIP|SHAPEWIDE|FRAMECLIP|"
                         r"WORDBREAK|ROWGAP|CHAPTER)\|([^|]+)\|")


def refit_from(wave_dir, proj):
    """Comps whose type size can move under the new fit rule.

    A layer that already fitted at 1.00 still chooses 1.00 -- the search takes
    the first factor that fits and never goes looking below it -- so its render
    is byte-identical and re-rendering it is pure cost.  The layers that CAN
    change are exactly the ones the previous run complained about: they are
    what "did not fit at the old floor" means.  So the scope is read from the
    OLD reports, snapshotted into <wave-dir>/apply_before before the re-apply.

    CHAPTER is in the list because R9.2 harmonises one size across a whole
    chapter card: when one part shrinks, every part of that card moves with it.

    The warning names the comp the LAYER lives in, which is usually a precomp,
    so each is resolved to the deliverables that embed it.
    """
    old = os.path.join(wave_dir, "apply_before")
    if not os.path.isdir(old):
        sys.stderr.write("  no apply_before snapshot -- cannot tell which "
                         "comps refit; scope falls back to changed+rebuilt+"
                         "missing\n")
        return set()
    layer_comps = set()
    for lang in LANGS:
        rp = os.path.join(old, "%s_%s_report.txt" % (proj, lang))
        if not os.path.exists(rp):
            continue
        for line in open(rp, encoding="utf-8", errors="replace"):
            m = FIT_WARN_RE.match(line)
            if m:
                layer_comps.add(m.group(1).strip())
    return resolve_roots(proj, layer_comps)


def resolve_roots(proj, layer_comps):
    """Layer-comp names -> the deliverables that embed them.

    usages[].root IS the definition of a render target; inventory doc["comps"]
    lists precomps too and cannot answer the question.  usages is a list of
    dicts -- read it as a string and every precomp layer vanishes silently.
    """
    if not layer_comps:
        return set()
    import json
    inv = os.path.join(BASE, "inventory", proj + ".json")
    if not os.path.exists(inv):
        return set()
    doc = json.load(open(inv, encoding="utf-8"))
    out = set()
    for lay in doc.get("layers", []):
        if lay.get("comp") in layer_comps:
            for u in (lay.get("usages") or []):
                if isinstance(u, dict) and u.get("root"):
                    out.add(u["root"])
    # A warning can also name a deliverable directly.
    roots = {u["root"] for lay in doc.get("layers", [])
             for u in (lay.get("usages") or [])
             if isinstance(u, dict) and u.get("root")}
    out |= (layer_comps & roots)
    return out


def rebuilt_from(wave_dir, proj):
    out = set()
    for rp in glob.glob(os.path.join(wave_dir, "rebuild_%s_*.txt" % proj)):
        for line in open(rp, encoding="utf-8", errors="replace"):
            if line.startswith("REBUILT|"):
                for c in line.rstrip("\n").split("|")[-2].split("+"):
                    if c.strip():
                        out.add(c.strip())
    return out


def missing_for(proj):
    """Tracker comps of this project with no file on disk, any language."""
    out = set()
    rows = list(csv.DictReader(open(os.path.join(BASE, "CH_VIDEO_TRACKER.csv"),
                                    encoding="utf-8-sig")))
    comps = [r["Frame (EN comp)"].strip() for r in rows
             if r.get("Frame (EN comp)", "").strip()]
    inv = os.path.join(BASE, "inventory", proj + ".json")
    if not os.path.exists(inv):
        return out
    import json
    doc = json.load(open(inv, encoding="utf-8"))
    mine = {c.get("name") if isinstance(c, dict) else c for c in doc.get("comps", [])}
    for c in comps:
        if c not in mine:
            continue
        for lang in LANGS:
            p = os.path.join(BASE, "output", "batch", lang, "%s_%s.mp4" % (c, lang))
            if not os.path.exists(p) or os.path.getsize(p) < 100000:
                out.add(c)
                break
    return out


def frame_clipped(proj):
    """Report -- do not hold -- comps whose text still runs past the frame edge.

    FRAMEWARN is BLOCKING under R9.3 (Wolf, 13 Aug: text off screen "should
    never be the case"), but the block belongs to the (comp, LANGUAGE) pair,
    not the comp.  Five comp-languages clipped on 16 Aug; holding their comps
    outright also cancelled seven sibling languages that fit, which is the
    opposite of the instruction to render everything renderable.  The hold now
    happens per language in drop_paintfail_jobs.frameclip_pairs, one step later
    on the jobs file, where the language is known.

    This is kept for the stderr line only: the scope log should still say which
    comps carry a clip and in which languages.

    The clipped layer is usually a precomp (page 0 list_0W30), so the
    deliverable it belongs to is resolved through usages[].root.
    """
    import glob
    clipped, langs = set(), {}
    for rp in glob.glob(os.path.join(BASE, "ae-work", "apply",
                                     "%s_*_report.txt" % proj)):
        lang = re.search(r"_(NL|FR|ES|IT|DE|RU)_report\.txt$", rp)
        for line in open(rp, encoding="utf-8", errors="replace"):
            if line.startswith("FRAMECLIP|"):
                layer_comp = line.split("|")[1].strip()
                clipped.add(layer_comp)
                if lang:
                    langs.setdefault(layer_comp, set()).add(lang.group(1))
    if not clipped:
        return set()

    import json
    hold = set()
    inv = os.path.join(BASE, "inventory", proj + ".json")
    if os.path.exists(inv):
        doc = json.load(open(inv, encoding="utf-8"))
        for lay in doc.get("layers", []):
            if lay.get("comp") in clipped:
                for u in (lay.get("usages") or []):
                    if isinstance(u, dict) and u.get("root"):
                        hold.add(u["root"])
    for c in sorted(clipped):
        sys.stderr.write("  R9.3 CLIP %s (%s) -> %s  [held per-language at the "
                         "jobs step]\n"
                         % (c, ",".join(sorted(langs.get(c, ()))) or "?",
                            ", ".join(sorted(hold)) or "no deliverable resolved"))
    return set()


def main():
    if len(sys.argv) < 3:
        sys.exit(2)
    wave_dir, proj = sys.argv[1], sys.argv[2]
    ch, rb, ms = changed_from(wave_dir, proj), rebuilt_from(wave_dir, proj), missing_for(proj)
    rf = refit_from(wave_dir, proj)
    comps = ch | rf | rb | ms
    frame_clipped(proj)          # logs the R9.3 clips; the hold is per-language
    if not comps:
        return 1
    sys.stderr.write("%s: %d changed, %d refit, %d rebuilt, %d missing "
                     "-> %d comp(s)\n"
                     % (proj, len(ch), len(rf), len(rb), len(ms), len(comps)))
    print("^(" + "|".join(re.escape(c) for c in sorted(comps)) + ")$")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
