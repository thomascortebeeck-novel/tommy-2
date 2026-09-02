#!/usr/bin/env python3
"""build_fr_wording_edits.py - turn Frederic's explicit replace/remove FR
comments into text edits, by finding which probed layer's text actually
contains the target phrase (never guessed from a comp-name heuristic).

Reads 01_work/enable_probe_out.json (probe_enable.jsx output for FR, all
text layers) and 01_work/enable_worklist.json, writes
01_work/enable_edits.json for apply_enable_edits.jsx.
"""
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def norm(s):
    return re.sub(r"\s+", " ", (s or "").replace("\r", " ").replace("’", "'")).strip()


WORDING_RE = re.compile(
    r'^\s*(?:replace\s+["‘’](.+?)["‘’]\s+by\s+["‘’](.+?)["‘’]'
    r'|remove\s+["‘’](.+?)["‘’])\s*$', re.I)


def main():
    probe = json.load(open(os.path.join(WORK, "enable_probe_out.json"), encoding="utf-8"))
    worklist = json.load(open(os.path.join(WORK, "enable_worklist.json"), encoding="utf-8"))
    fr = [r for r in worklist if r.get("lang") == "FR"]

    by_comp = {}
    for p in probe:
        by_comp.setdefault(p["comp"], []).append(p)

    edits = []
    notes = []
    for r in fr:
        comp = "FR_" + r["comp"]
        layers = by_comp.get(comp, [])
        for c in r["comments"]:
            text = c["text"].strip()
            # handle "Replace 'X" by Y"" mixed-quote typo (PTA_3) leniently
            text = text.replace('"', "'").replace('‘', "'").replace('’', "'")
            m = re.match(
                r"^replace\s+'(.+?)'\s+by\s+'(.+?)'\s*$|^remove\s+'(.+?)'\s*$", text, re.I)
            if not m:
                continue
            if m.group(1) is not None:
                find, repl = m.group(1), m.group(2)
            else:
                find, repl = m.group(3), ""

            find_n = norm(find)
            hit = None
            for p in layers:
                t = p.get("text") or ""
                if find_n and find_n.lower() in norm(t).lower():
                    hit = p
                    break
            if not hit:
                notes.append(f"NO MATCH {r['short']} @f{c['t']}: {c['text']!r}")
                continue

            orig = hit["text"]
            # locate the actual substring in ORIGINAL (non-normalized) text via
            # a whitespace-insensitive regex so \r/space differences don't matter
            pat = re.compile(re.escape(find).replace(r"\ ", r"[\s\r]+"), re.I)
            new_text, n = pat.subn(lambda mm: repl, orig, count=1)
            if n == 0:
                notes.append(f"REGEX MISS {r['short']} @f{c['t']} layer {hit['key']}: {find!r}")
                continue
            # collapse a double space left behind by a "remove" (typically
            # deleting an internal phrase leaves "word  word")
            if not repl:
                new_text = re.sub(r"[ \t]{2,}", " ", new_text)
                new_text = re.sub(r"[ \t]+([,.;:])", r"\1", new_text)

            edits.append({
                "comp": comp, "layer": hit["key"], "op": "text",
                "current": orig, "new": new_text,
                "reason": f"Frederic @f{c['t']}: {c['text']}",
            })
            print(f"OK  {r['short']:<26} {hit['key']:<8} {find!r} -> {repl!r}")

    for n in notes:
        print("  !", n)

    out = {"lang": "FR", "dryRun": False, "edits": edits}
    json.dump(out, open(os.path.join(WORK, "enable_edits.json"), "w", encoding="utf-8"),
              indent=1, ensure_ascii=False)
    print(f"\n{len(edits)} text edit(s) -> enable_edits.json ({len(notes)} unmatched)")


if __name__ == "__main__":
    main()
