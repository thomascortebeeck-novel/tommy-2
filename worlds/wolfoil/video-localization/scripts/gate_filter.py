"""Comp-level render gate (12 Aug, round 5).

The apply gate is project-language granular, but defects are comp-local:
one warned comp used to either block a whole language or - worse - ship
inside a batch.  This filter reads every apply report behind a jobs file
and splits the jobs three ways:

  CLEAN    - no warning touches the comp: render now.
  HELD     - the comp itself carries a ROWWARN/BOXCLIP: do not render.
  L-HELD   - the report warns on a comp name that is NOT a deliverable of
             that project (a shared precomp like "page 0 list_..."): every
             job of that project-language is held, because which videos
             embed the precomp is unknown at gate level.

Also held: jobs whose project-language has no report (never applied) or
whose SUMMARY shows font-substituted>0 (project-wide font problem).

Usage: gate_filter.py <jobs.json> <out_clean.json> <out_report.txt>
"""
import json
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WARN_RE = re.compile(
    r"^(?:ROWWARN|BOXCLIP|SHAPEWIDE|PAINTFAIL|FRAMECLIP|WORDBREAK|ROWGAP)\|"
    r"([^|]+)\|",
    re.M)
SUM_RE = re.compile(r"^SUMMARY\s+(.*)$", re.M)


def load_report(project, lang):
    p = os.path.join(BASE, "ae-work", "apply", "%s_%s_report.txt" % (project, lang))
    if not os.path.exists(p):
        return None
    txt = open(p, encoding="utf-8", errors="replace").read()
    summary = {}
    m = SUM_RE.search(txt)
    if m:
        for pair in m.group(1).split():
            if "=" in pair:
                k, v = pair.split("=", 1)
                try:
                    summary[k] = int(v)
                except ValueError:
                    pass
    return {"warned": set(WARN_RE.findall(txt)), "summary": summary}


def main(jobs_path, out_jobs, out_report):
    d = json.load(open(jobs_path, encoding="utf-8"))
    comps_by_project = {}
    for j in d["jobs"]:
        comps_by_project.setdefault(j["project"], set()).add(j["comp"])
    reports = {}
    clean, held, lines = [], [], []
    for j in d["jobs"]:
        key = (j["project"], j["lang"])
        if key not in reports:
            reports[key] = load_report(*key)
        rep = reports[key]
        why = None
        if rep is None:
            why = "no apply report - never applied with current rules"
        elif rep["summary"].get("font-substituted", 0) > 0:
            why = "font-substituted>0 - project-wide font problem"
        elif j["comp"] in rep["warned"]:
            why = "comp carries ROWWARN/BOXCLIP/SHAPEWIDE/PAINTFAIL/FRAMECLIP/WORDBREAK"
        else:
            extra = rep["warned"] - comps_by_project[j["project"]]
            # Deliverable comps are named EN_*; a warned EN_* comp that is
            # not part of this jobs file is its own (future) problem and
            # cannot contaminate other comps.  Only non-EN names are shared
            # precomps (e.g. "page 0 list_...") whose embedding comps are
            # unknown at gate level.
            precomp = {w for w in extra if not w.startswith("EN_")}
            if precomp:
                why = "shared-precomp warn(s): " + ", ".join(sorted(precomp))
        if why:
            held.append(j)
            lines.append("HELD  %-4s %-40s %s" % (j["lang"], j["comp"], why))
        else:
            clean.append(j)
    json.dump({"languages": d.get("languages", []), "num_jobs": len(clean),
               "jobs": clean}, open(out_jobs, "w", encoding="utf-8"), indent=1)
    notes = []
    for (project, lang), rep in sorted(reports.items()):
        if not rep:
            continue
        outside = sorted(w for w in rep["warned"] - comps_by_project[project]
                         if w.startswith("EN_"))
        for w in outside:
            notes.append("NOTE  %-4s %-40s warned but not a deliverable of "
                         "this batch" % (lang, w))
    with open(out_report, "w", encoding="utf-8") as fh:
        fh.write("gate_filter: %d clean / %d held (of %d)\n\n"
                 % (len(clean), len(held), len(d["jobs"])))
        fh.write("\n".join(lines) + "\n")
        if notes:
            fh.write("\n" + "\n".join(notes) + "\n")
    print("clean=%d held=%d -> %s" % (len(clean), len(held), out_jobs))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1], sys.argv[2], sys.argv[3]))
