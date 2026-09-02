#!/usr/bin/env python3
"""Word-multiset gate for a ROUND-2 (or later) ENABLE feedback spec.

check_dropped_words.py handles round-1 files only: it globs enable_edits*.json
and understands one op, `text` (current -> new). Round 2 introduced `rebreak`,
which is word-preserving BY CONSTRUCTION - it carries no `new` field at all,
just a `lines` array. Reading `new` on a rebreak therefore yields an empty
string and EVERY word of the paragraph reports as dropped: pointed at the round-2
specs, the old checker manufactured 37 false losses, 29 of them whole paragraphs.

That is the checker bug, not an edit bug, and it is the failure mode this repo
keeps hitting - a check that grades the wrong thing and is believed because it
is alarming. So this reads the op's OWN result field:

    rebreak -> '\\r'.join(lines)
    text    -> new

and reports any edit whose word multiset changed, in either direction.

It REPORTS rather than judges, because a multiset change is not automatically a
defect: an instructed replacement ("replace Zersetzung by Oelalterung"), an
instructed removal ("Remove en in the last bulletpoint") and a RESTORE of a word
round 1 dropped all change it legitimately. What must be zero is the count of
changes with no instruction behind them - read the `reason` on each hit.

A rebreak that shows ANY word loss is always a bug: re-breaking a line may never
change the words. That is round 1's dominant complaint class ("You removed words
and should never do that", 13 times), and it is what the apply-time REFUSE guard
now blocks.

    python 01_work/scripts/check_words_r2.py
    python 01_work/scripts/check_words_r2.py --glob '01_work/enable_r2_spec_NL.json'

Exit 1 if any REBREAK lost words (always a defect). Text-op changes are listed
for review and do not fail the gate on their own.
"""
import argparse
import collections
import glob as globmod
import json
import os
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

WORK = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
DEFAULT = [
    os.path.join(WORK, "enable_r2_spec_*.json"),
    os.path.join(WORK, "enable_r2_edits_*.json"),
]


def words(s):
    """Word multiset, ignoring AE's paragraph (\\r) and soft-break (\\x03) marks."""
    s = (s or "").replace("\r", " ").replace("\x03", " ").lower()
    return collections.Counter(re.findall(r"[\w'’-]+", s))


def result_text(edit):
    """The text this op PRODUCES -- each op keeps it in a different field."""
    op = edit.get("op")
    if op == "rebreak":
        return "\r".join(edit.get("lines") or [])
    if op == "text":
        return edit.get("new")
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--glob", action="append", help="spec file glob (repeatable)")
    args = ap.parse_args()

    patterns = args.glob or DEFAULT
    paths = sorted({p for pat in patterns for p in globmod.glob(pat)})
    if not paths:
        # a checker handed nothing to check must not report success
        print("ABORT - no spec files matched", patterns)
        return 2

    checked = 0
    changed = 0
    rebreak_loss = 0
    len_drift = 0

    for path in paths:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        edits = data if isinstance(data, list) else data.get("edits", [])
        for e in edits:
            after = result_text(e)
            if after is None:
                continue
            checked += 1

            # A rebreak must move the break character, never add or remove one.
            # Runs are (font, size, colour) over CHARACTER OFFSETS, so a rebreak
            # one character longer pushes every later run off by one and the last
            # character falls outside the final run entirely - it then renders in
            # the fallback style. IT P&O Training_5 shipped
            # "non in un raccoglitor" + a BOLD "e" that way, because the rebreak
            # wrote "...del tuo team,\r non in..." (space before "team," AND the
            # space kept in front of "non") where the original had only the break.
            # The word-multiset test cannot see this: no word changed.
            if e.get("op") == "rebreak":
                cur_s = e.get("current") or ""
                if len(cur_s) != len(after):
                    len_drift += 1
                    print("%-13s %-8s %s %s %s" % (
                        "LENGTH-DRIFT", e.get("op"), os.path.basename(path),
                        (e.get("comp") or "")[-28:], e.get("layer")))
                    print("   %+d char(s): run offsets after the break shift, "
                          "the tail renders in the wrong style" % (len(after) - len(cur_s)))
                    print("   before: %r" % cur_s)
                    print("   after : %r" % after)

            before = words(e.get("current"))
            now = words(after)
            lost = before - now
            added = now - before
            if not lost and not added:
                continue
            changed += 1
            tag = "LOST" if lost else "ADDED"
            if lost and e.get("op") == "rebreak":
                tag = "REBREAK-LOSS"
                rebreak_loss += 1
            print("%-13s %-8s %s %s %s" % (
                tag, e.get("op"), os.path.basename(path),
                (e.get("comp") or "")[-28:], e.get("layer")))
            if lost:
                print("   dropped:", ", ".join(sorted(lost.elements())))
            if added:
                print("   added:  ", ", ".join(sorted(added.elements())))
            print("   reason: ", (e.get("reason") or "")[:120])

    print()
    print("checked %d text/rebreak edit(s) in %d file(s)" % (checked, len(paths)))
    print("%d changed the word multiset; %d of them are REBREAK losses" % (changed, rebreak_loss))
    print("%d rebreak(s) changed the character COUNT" % len_drift)
    if rebreak_loss or len_drift:
        if rebreak_loss:
            print("REBREAK must be word-preserving -- these are defects.")
        if len_drift:
            print("REBREAK must be length-preserving too -- move the break, "
                  "never add or drop a space.")
        return 1
    print("no rebreak lost a word or changed length; review the text-op reasons above.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
