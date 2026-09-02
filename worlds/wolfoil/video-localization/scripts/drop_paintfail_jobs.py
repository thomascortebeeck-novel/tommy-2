#!/usr/bin/env python3
"""Drop jobs that must not render: English headings (PAINTFAIL) and text that
still runs off the frame after the fit search bottoms out (FRAMECLIP).  Both
filters are per comp AND language.

`ae_apply_workbook.jsx` can accept a translation into a layer that cannot reach
the screen -- the visible heading is OUTLINEART, glyph masks rather than live
text, so the text layer underneath takes the Dutch and the frame still shows
the English artwork.  The apply report says so in as many words:

    PAINTWARN ... The render would show ENGLISH.  Do not ship this output.

Rendering those comps is worse than not rendering them.  It costs machine time
we then have to spend again after `ae_rebuild_outline_headings.jsx` runs, and
it puts a file carrying the exact defect Wolf already reported into the tree
that feeds `make_delivery` -- a delivery step is not a QC step, and nothing
downstream re-reads this warning.

Filtering is per (comp, LANGUAGE), not per comp: the rebuild has only ever been
run for some project-languages, so the same comp can be clean in Dutch and
broken in Russian, and dropping the whole comp would throw away good work.

    python scripts/drop_paintfail_jobs.py <jobs.json> [--reports ae-work/apply]

Rewrites the jobs file in place and prints what it removed -- never silently,
because a job that vanishes without a line in the log is indistinguishable
from one that was never queued.
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

REPORT_RE = re.compile(r"^(?P<project>.+)_(?P<lang>NL|FR|ES|IT|DE|RU)_report\.txt$")


def paintfail_pairs(reports_dir):
    """{(comp, lang)} every apply report currently says cannot paint."""
    out = set()
    if not os.path.isdir(reports_dir):
        return out
    for fn in os.listdir(reports_dir):
        m = REPORT_RE.match(fn)
        if not m:
            continue
        lang = m.group("lang")
        with open(os.path.join(reports_dir, fn), encoding="utf-8",
                  errors="replace") as fh:
            for line in fh:
                if line.startswith("PAINTFAIL|"):
                    out.add((line.split("|")[1].strip(), lang))
    return out


def _roots_for(project, layer_comps, _cache={}):
    """Deliverables that embed these layer-comps, via inventory usages[].root.

    A FRAMECLIP names the comp the LAYER lives in, which is usually a precomp
    ("page 0 list_0W30"), not something that renders on its own.  `usages` is a
    list of dicts and `root` is the deliverable; reading it as a string returns
    nothing and the clip silently stops being held.
    """
    if project not in _cache:
        inv = os.path.join(BASE, "inventory", project + ".json")
        doc = None
        if os.path.exists(inv):
            try:
                doc = json.load(open(inv, encoding="utf-8"))
            except ValueError:
                doc = None
        # Not every file in inventory/ is a project inventory of the expected
        # shape, and the copy-lost gate walks the whole directory rather than a
        # known list, so one stray file must not take the gate down with it.
        if not isinstance(doc, dict):
            _cache[project] = None
        else:
            # doc["comps"] lists EVERY comp in the project, precomps included,
            # so it cannot answer "is this a render target".  The roots are the
            # deliverables by construction -- that is what usages[].root means.
            byc, names = {}, set()
            for lay in doc.get("layers", []):
                for u in (lay.get("usages") or []):
                    if isinstance(u, dict) and u.get("root"):
                        byc.setdefault(lay.get("comp"), set()).add(u["root"])
                        names.add(u["root"])
            _cache[project] = (names, byc)
    got = _cache[project]
    out = set()
    for c in layer_comps:
        if got is None:
            out.add(c)                      # no inventory: hold the name itself
            continue
        names, byc = got
        if c in names:
            out.add(c)
        out |= byc.get(c, set())
    return out


def frameclip_pairs(reports_dir):
    """{(deliverable, lang)} whose text still crosses the frame edge.

    R9.3 -- Wolf, 13 Aug: text off screen "should never be the case".  Under
    the revised R6 the fitter shrinks as little as it can; a FRAMECLIP survives
    that search, so it means the copy is too long for the box at the smallest
    type we are willing to set.  Those need a rewrite from Wolf, not a render.

    Held per (comp, LANGUAGE).  Holding the whole comp -- what
    build_render_scope used to do -- throws away the five sibling languages
    that fit perfectly well, which is the opposite of the instruction to render
    everything that can be rendered.
    """
    out = set()
    if not os.path.isdir(reports_dir):
        return out
    for fn in os.listdir(reports_dir):
        m = REPORT_RE.match(fn)
        if not m:
            continue
        project, lang = m.group("project"), m.group("lang")
        clipped = set()
        with open(os.path.join(reports_dir, fn), encoding="utf-8",
                  errors="replace") as fh:
            for line in fh:
                if line.startswith("FRAMECLIP|"):
                    clipped.add(line.split("|")[1].strip())
        for root in _roots_for(project, clipped):
            out.add((root, lang))
    return out


def copylost_pairs():
    """{(deliverable, lang)} where the import did not place all the client's words.

    Thomas, 17 Aug: "I don't want any truncates to happen anywhere.  I just want
    to make sure this never happens in any video."  A promise like that cannot
    live in the importer's splitting logic -- copy passes through matching, item
    alignment, proportional splits, reflow to the master's rows and the emphasis
    pass, and can be dropped at any of them.  So it is enforced here instead, on
    the importer's own post-condition: import_client_copy compares the words the
    client wrote against the words it actually placed, per frame, and writes
    run-logs/copy_lost.csv.  A frame on that list does not render, and therefore
    cannot reach delivery/ or frame.io.

    This holds BOTH shapes it reports, deliberately.  A line nobody matched
    (rule R8, which leaves it in English) and a line matched then cut short look
    different in the code and identical on screen: copy the client wrote that
    the viewer never sees.

    Missing file -> no holds.  That is the wrong way to fail for a gate, so
    make_jobs is not where this is decided; the wave runs the import first.
    """
    out = set()
    path = os.path.join(BASE, "run-logs", "copy_lost.csv")
    if not os.path.exists(path):
        return out
    import csv
    by_project = {}
    with open(path, encoding="utf-8-sig") as fh:
        for row in csv.DictReader(fh):
            comp = (row.get("comp") or "").strip()
            lang = (row.get("lang") or "").strip().upper()
            if comp and lang:
                by_project.setdefault(lang, set()).add(comp)
    for lang, comps in by_project.items():
        for project in os.listdir(os.path.join(BASE, "inventory")):
            if not project.endswith(".json"):
                continue
            slug = project[:-5]
            for root in _roots_for(slug, comps):
                out.add((root, lang))
    return out


def refit_pairs_for(project):
    """{(comp, lang)} that can actually render differently under the new rule.

    Thomas, 17 Aug: render 512 jobs, not 630.  A comp is in the wave because
    SOME language had a fit problem, but the other languages of that comp may
    have fitted at 1.00 -- and a layer that fitted at 1.00 still picks 1.00,
    because the search takes the first factor that fits and never looks below
    it.  Re-rendering those reproduces the same file for 2.5 minutes each.

    So the scope narrows from "every language of a warned comp" to "the
    languages that were warned".  Two things are deliberately NOT narrowed:
    a comp whose outline heading was rebuilt renders differently in every
    language, and a missing file has to be made whatever the reports say.

    Fail-safe: if the previous run's snapshot is missing, this returns None
    and nothing is dropped.  Skipping a render by accident is worse than
    spending the time.
    """
    import glob
    dirs = sorted(glob.glob(os.path.join(BASE, "run-logs", "wavefit_*",
                                         "apply_before")))
    if not dirs:
        return None, set()
    old = dirs[-1]
    pairs, rebuilt = set(), set()
    for lang in ("NL", "FR", "ES", "IT", "DE", "RU"):
        rp = os.path.join(old, "%s_%s_report.txt" % (project, lang))
        if not os.path.exists(rp):
            return None, set()          # incomplete evidence -> drop nothing
        layer_comps = set()
        for line in open(rp, encoding="utf-8", errors="replace"):
            if FIT_WARN_RE.match(line):
                layer_comps.add(line.split("|")[1].strip())
        for root in _roots_for(project, layer_comps):
            pairs.add((root, lang))
    wave = os.path.dirname(old)
    for rp in glob.glob(os.path.join(wave, "rebuild_%s_*.txt" % project)):
        for line in open(rp, encoding="utf-8", errors="replace"):
            if line.startswith("REBUILT|"):
                for c in line.rstrip("\n").split("|")[-2].split("+"):
                    if c.strip():
                        rebuilt.add(c.strip())
    return pairs, rebuilt


def _bound_text(path):
    """{(comp, layer index): bound text} for one apply input.

    Same reading as diff_apply_inputs.bound().  Inlined rather than imported
    because that module runs os.chdir(BASE) at import time and this one is
    called from inside a wave, where a silent working-directory change is the
    kind of thing that goes unnoticed for hours.
    """
    out, comp, idx = {}, None, None
    if not os.path.exists(path):
        return None                     # absent is not the same as empty
    for raw in open(path, encoding="utf-8", errors="replace"):
        line = raw.rstrip("\n")
        if line.startswith("LAYER|"):
            f = line.split("|")
            comp, idx = f[1], f[2] if len(f) > 2 else "?"
        elif line.startswith("TEXT|") and comp:
            out[(comp, idx)] = line[5:]
    return out


def copy_changed(jobs_path, project):
    """Did this wave's re-import change any of THIS project's bound text?

    Compares the live apply inputs against the wave's own pre-wave snapshot,
    which sits beside the jobs file.  Not read from changed.txt: a project
    with nothing to report gets NO LINE there, and "no line" cannot be told
    apart from "the diff never ran", which is exactly the confusion that once
    let a wave render 14 comps off a stale list.  The inputs themselves say it
    without ambiguity.

    FAIL SAFE: no snapshot, a missing file on either side, anything unreadable
    -> True, "assume the copy moved", which suppresses the narrowing and
    renders more.  Rendering a file twice costs 2.5 minutes; shipping a stale
    one costs a client review.
    """
    old_dir = os.path.join(os.path.dirname(os.path.abspath(jobs_path)),
                           "apply_before")
    if not os.path.isdir(old_dir):
        return True
    for lang in ("NL", "FR", "ES", "IT", "DE", "RU"):
        name = "%s_%s.txt" % (project, lang)
        try:
            old = _bound_text(os.path.join(old_dir, name))
            new = _bound_text(os.path.join(BASE, "ae-work", "apply", name))
        except OSError:
            return True
        if old is None or new is None or old != new:
            return True
    return False


FIT_WARN_RE = re.compile(r"^(?:OVERFLOW|ROWWARN|BOXCLIP|SHAPEWIDE|FRAMECLIP|"
                         r"WORDBREAK|ROWGAP|CHAPTER)\|")


def main():
    if len(sys.argv) < 2:
        sys.exit("usage: drop_paintfail_jobs.py <jobs.json> [--reports DIR]")
    jobs_path = sys.argv[1]
    reports = "ae-work/apply"
    if "--reports" in sys.argv:
        reports = sys.argv[sys.argv.index("--reports") + 1]

    paint = paintfail_pairs(reports)
    clip = frameclip_pairs(reports)
    lost = copylost_pairs()
    bad = paint | clip | lost
    if not bad:
        print("gate filter: no PAINTFAIL/FRAMECLIP lines in %s -- nothing dropped"
              % reports)
        return 0

    with open(jobs_path, encoding="utf-8") as fh:
        data = json.load(fh)
    jobs = data["jobs"] if isinstance(data, dict) and "jobs" in data else data

    projects = {j.get("project") for j in jobs if j.get("project")}
    refit, rebuilt = (None, set())
    # --no-refit: the "already fitted at 1.00, file on disk" skip is only valid
    # when nothing but the FIT RULE changed.  When the COPY changed -- the
    # 17 Aug deck re-import -- a comp-language can be absent from the previous
    # wave's fit warnings and still need re-rendering, because the words on the
    # screen are different.  refit_pairs_for reads the newest wavefit_*/
    # apply_before by glob, so without this flag a copy-fix wave silently
    # inherits a scope computed for a different question and drops real work.
    #
    # But that danger is per PROJECT, not per wave.  Measured against the
    # pre-fix baseline with the same code on both sides, the deck re-import
    # changed the text reaching AE for 12 comps in two projects; Pro Racing,
    # Coolant/Gear and e-pulse are byte-identical to before.  Suppressing the
    # narrowing there re-renders ~118 files that are provably identical --
    # four hours, on the day the set is due.  So --no-refit is honoured only
    # where this project's copy actually moved.
    if len(projects) == 1:
        proj = next(iter(projects))
        if "--no-refit" not in sys.argv or not copy_changed(jobs_path, proj):
            refit, rebuilt = refit_pairs_for(proj)
            if "--no-refit" in sys.argv:
                print("gate filter: --no-refit ignored for %s -- its copy is "
                      "unchanged vs the wave baseline, so the warned-language "
                      "narrowing is safe" % proj)

    keep, drop, unchanged = [], [], []
    for j in jobs:
        comp = j.get("comp", "")
        lang = (j.get("lang") or "").upper()
        key = (comp, lang)
        if key in bad:
            drop.append(j)
            continue
        if refit is not None and key not in refit and comp not in rebuilt:
            out = os.path.join(BASE, "output", "batch", lang,
                               "%s_%s.mp4" % (comp, lang))
            if os.path.exists(out) and os.path.getsize(out) > 100000:
                unchanged.append(j)     # would re-render an identical file
                continue
        keep.append(j)

    if isinstance(data, dict) and "jobs" in data:
        data["jobs"] = keep
    else:
        data = keep
    with open(jobs_path, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=1)

    print("gate filter: %d job(s) dropped, %d skipped as unchanged, %d kept"
          % (len(drop), len(unchanged), len(keep)))
    if unchanged:
        # Never silently: a job that vanishes without a line in the log is
        # indistinguishable from one that was never queued.
        by_lang = {}
        for j in unchanged:
            by_lang[j.get("lang")] = by_lang.get(j.get("lang"), 0) + 1
        print("  unchanged (fitted at 1.00 already, file on disk): %s"
              % ", ".join("%s=%d" % kv for kv in sorted(by_lang.items())))
    for comp in sorted({j.get("comp", "") for j in drop}):
        for why, pairs, tag in (("PAINTFAIL", paint, "needs outline rebuild"),
                                ("FRAMECLIP", clip, "R9.3: needs shorter copy"),
                                ("COPYLOST", lost, "import dropped client words")):
            langs = sorted({j.get("lang", "") for j in drop
                            if j.get("comp") == comp
                            and (comp, (j.get("lang") or "").upper()) in pairs})
            if langs:
                print("  %-40s %-9s %-14s %s"
                      % (comp[:40], why, " ".join(langs), tag))
    return 0


if __name__ == "__main__":
    sys.exit(main())
