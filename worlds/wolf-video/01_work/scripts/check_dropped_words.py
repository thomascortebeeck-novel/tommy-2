#!/usr/bin/env python3
"""Find round-1 text edits that DROPPED words while re-typing a paragraph.

Julissa's round-2 feedback says "You removed words and should never do that"
13 times across FR/NL/IT/DE. The cause is mechanical, not editorial: a comment
like "add a line break between 'technische en' and 'commerciele expertise'" was
implemented by REPLACING the whole layer text, and tokens were lost in the
retype. NL Co-Visits_2 L7 is the clean example -

    current: ...ondersteunen je salesteam ter plaatse\\rmet technische en commerciele expertise.
    new:     ...ondersteunen je salesteam ter plaatse\\rmet \\rcommerciele expertise.

"technische en" is simply gone, and no comment asked for it.

So: for every recorded `op: text` edit, diff the WORD MULTISET of current vs new.
A line-break edit must be word-preserving. A genuine replacement ("replace X by
Y") is not, so this REPORTS rather than judges - but a drop with no
corresponding addition is the signature, and the reviewer flagged exactly those.

    python 01_work/scripts/check_dropped_words.py
    python 01_work/scripts/check_dropped_words.py --lang NL

Exit 1 if any word-dropping edit is found. This is the CLASS check the playbook
asks for: the reviewer stops writing once they have made the point, so the
comps nobody flagged are found here, not on Frame.io.
"""
import collections
import glob
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def words(s):
    """Word multiset, punctuation- and case-insensitive, break chars ignored."""
    s = (s or "").replace("\r", " ").replace("\x03", " ").replace("\n", " ")
    s = s.replace("’", "'").replace("‘", "'")
    return collections.Counter(w for w in re.findall(r"[^\W_]+(?:'[^\W_]+)?", s, re.U))


def comp_of(name):
    p = name.rsplit(".", 1)[0].split("_")
    return "_".join(p[-2:])


def main():
    want = None
    if "--lang" in sys.argv:
        want = sys.argv[sys.argv.index("--lang") + 1].upper()

    bad = 0
    for path in sorted(glob.glob(os.path.join(WORK, "enable_edits*.json"))):
        d = json.load(open(path, encoding="utf-8"))
        lang = d.get("lang")
        if want and lang != want:
            continue
        edits = d.get("edits") or d.get("items") or []
        n_text = 0
        for e in edits:
            if e.get("op") != "text":
                continue
            n_text += 1
            cur, new = words(e.get("current")), words(e.get("new"))
            lost = cur - new
            gained = new - cur
            if not lost:
                continue
            reason = " ".join((e.get("reason") or "").split())
            # A "replace X by Y" note legitimately loses words. A line-break or
            # redistribute note never does - and that is the whole defect.
            intentional = re.search(r"\breplace|\bremove|\bdelete|\bchange .* to\b",
                                    reason, re.I)
            tag = "LOST" if not intentional else "lost (replace-note)"
            if not intentional:
                bad += 1
            print(f"{tag:22s} {lang} {comp_of(e.get('comp',''))} {e.get('layer','')}")
            print(f"    dropped: {', '.join(sorted(lost.elements()))}")
            if gained:
                print(f"    added:   {', '.join(sorted(gained.elements()))}")
            print(f"    note:    {reason[:120]}")
        print(f"-- {os.path.basename(path)}: {n_text} text edit(s)\n")

    print(f"{bad} word-dropping edit(s) with no replace/remove instruction behind them")
    if bad:
        print("Each one is a paragraph the reviewer will read as mutilated, whether "
              "or not they flagged it. Restore the missing words from the "
              "*_frozen_0827.aep baseline, then re-break the line WITHOUT retyping.")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
