#!/usr/bin/env python3
"""check_comments_coverage.py [LANG]   (default FR)

Assert every replace/remove comment is reflected in the aep's ACTUAL text.

Reads the {LANG} section of WL_CONNECT_COMMENTS_0826.md plus the project text
dump written by probe_ra1_and_dump_0826.jsx ({lang}_text_dump_0826.json:
{comp: {layerKey: {t: text, on: bool}}}), then for each
  'replace X by Y'  asserts X is gone and Y is present
  'remove Z'        asserts Z is gone
...against VISIBLE layers only.

Why this exists: the RA_1 subtitle comment was never applied. The apply script
reported MISS, the note was deleted rather than escalated, and the frame audit
rubber-stamped it because the old text was absent (the localize had repurposed
the layer) while the new text was never added. Absence of the old text is NOT
proof of the new text - that is precisely what this checks.

Two lessons are baked in:
  * DISABLED layers don't render, so their text must not count as "still
    present" (MA_1's REPRÉSENTANT layer is disabled, not deleted).
  * Matching one global blob per comp cannot tell two layers apart, so a word
    removed on one frame and legitimately re-introduced on another reads as a
    FAIL. Matches are therefore reported PER LAYER, and a remove is only a FAIL
    when the text survives on a layer that is not the one the replacement
    landed on.

Exit 1 on any FAIL. WARN = needs human eyes (usually the designer corrected the
client's own typo, e.g. "au données" -> "aux données"); each WARN prints the
closest layer so the frame check knows where to look.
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
INV = os.path.join(WORK, "WL_CONNECT_COMMENTS_0826.md")

# Documented, reviewed deviations from the comment's literal wording.
# Each entry must say WHY - an exceptions list without reasons is a mute button.
ACCEPTED = {
    ("API Feed_2", "accès complet au données de produit et à l'outil de correspondance véhicule."):
        "client typo in the comment: FR needs 'aux données'; applied as "
        "'Accès complet aux données de produit…' (verified on frame f104)",
    ("Range Analyzer_6", "revues de gammes qui s'appuyent sur les données du parc roulant"):
        "client typo in the comment: correct FR is 's'appuient'; applied as "
        "'Revues de gammes qui s'appuient…' (verified on frame f181)",
    ("Reco Tool_2", "por número vin"):
        "applied as 'número VIN' without the preposition: the four pill labels "
        "in this comp are bare nouns (matrícula / selección manual / menú "
        "desplegable) and EN's pill reads 'VIN NUMBER', with the 'BY' living at "
        "the end of the headline. Julissa quoted the whole phrase, not the "
        "layer. Verified on frame f201 - the pill hugs the text as EN's does.",
}


# Reviewers do not share a phrasing. Frederic writes 'replace X by Y', Julissa
# writes 'Change X to Y' (sometimes with a stray leading '|'). A checker that
# only knows one of them reports a clean sweep having examined almost nothing —
# ES first ran at "1 ok" out of 49 comments. Add a form here rather than
# trusting a low count.
REPLACE_RE = (r'(?i)^\|?\s*(?:replace|change)\s+["“]?(.+?)["”]?\s+'
              r'(?:by|with|to)\s+["“]?(.+?)["”]?\s*$')
REMOVE_RE = r'(?i)^\|?\s*remove\s+["“]?(.+?)["”]?\s*$'
# 'Please remove. Sentence ends in "X."' names the END of the run to delete,
# not the text itself — it cannot be asserted mechanically, so it is listed
# for the frame audit instead of being silently counted as passed.
UNPARSEABLE = ("not supposed to be here", "sentence ends in")


def norm(s):
    s = str(s or "")
    for a, b in (("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"'),
                 (" ", " "), ("–", "-"), ("—", "-"), ("…", "...")):
        s = s.replace(a, b)
    s = re.sub(r"[\r\n\x03]+", " ", s)
    s = re.sub(r"\s{2,}", " ", s)
    return s.strip().lower()


def fuzzy(needle, hay):
    """Tolerate the one-word differences a designer legitimately makes."""
    if needle in hay:
        return True
    words = [w for w in re.split(r"\W+", needle) if len(w) > 3]
    if len(words) < 3:
        return False
    hit = sum(1 for w in words if w in hay)
    return hit >= max(3, int(len(words) * 0.8))


def main():
    lang = (sys.argv[1] if len(sys.argv) > 1 else "FR").upper()
    dump_path = os.path.join(WORK, f"{lang.lower()}_text_dump_0826.json")
    if not os.path.exists(dump_path):
        print(f"no dump at {dump_path} - run the dump jsx first")
        return 2
    dump = json.load(open(dump_path, encoding="utf-8"))
    body = open(INV, encoding="utf-8").read()
    m = re.search(rf"^## {lang}\b(.*?)(?=^## |\Z)", body, re.M | re.S)
    if not m:
        print(f"no {lang} section found")
        return 2

    # First pass: collect each comp's replacement TEXTS. A word removed by one
    # comment is often legitimately re-introduced by another comment's
    # replacement on a different layer/frame (MA_4: "remove potentiel" @f155 on
    # the paragraph, then "-> du potentiel de croissance" @f200 on the benefit).
    # Without this, the second comment's success reads as the first one's
    # failure.
    repls = {}
    cur = None
    for raw in m.group(1).splitlines():
        h = re.match(rf"^### {lang} (.+)$", raw)
        if h:
            cur = h.group(1).strip()
            continue
        c = re.match(r"^- \[.\] `?\w*`? ?\[f\d+\] (.+)$", raw)
        if c and cur:
            t = re.split(r"\s+[—-]{1,2}\s+\*\*", c.group(1))[0].strip()
            r = re.match(r'(?i)replace\s+["“]?(.+?)["”]?\s+(?:by|with)\s+["”“]?(.+?)["”]?\s*$', t)
            if r:
                repls.setdefault(cur, []).append(norm(r.group(2)))

    comp = None
    n_ok = n_fail = n_warn = n_acc = n_eyes = n_seen = 0
    visual = []
    for raw in m.group(1).splitlines():
        h = re.match(rf"^### {lang} (.+)$", raw)
        if h:
            comp = h.group(1).strip()
            continue
        c = re.match(r"^- \[.\] `?\w*`? ?\[f\d+\] (.+)$", raw)
        if not c or comp is None:
            continue
        text = c.group(1)
        # our own annotations are not part of the reviewer's wording
        text = re.split(r"\s+[—-]{1,2}\s+\*\*", text)[0].strip()

        layers = dump.get(comp, {})
        visible = {k: norm(v["t"]) for k, v in layers.items() if v.get("on")}
        hidden = {k: norm(v["t"]) for k, v in layers.items() if not v.get("on")}

        n_seen += 1
        r = re.match(REPLACE_RE, text)
        rm = re.match(REMOVE_RE, text)
        if not r and not rm and not any(u in text.lower() for u in UNPARSEABLE):
            # A layout note ("increase the font size", "align to the middle of
            # the icon", "expand the cyan shape") asserts nothing about the
            # project's TEXT, so this checker cannot speak to it at all. Say so
            # out loud and count it: ES ran at "1 ok" over 49 comments and the
            # summary line read like a clean sweep. A checker that stays silent
            # about what it skipped is worse than no checker.
            visual.append((comp, text))
            continue
        if not r and any(u in text.lower() for u in UNPARSEABLE):
            print(f"EYES  {comp}: not mechanically checkable, needs the frame audit: {text[:80]}")
            n_eyes += 1
            continue

        if r:
            find, repl = norm(r.group(1)), norm(r.group(2))
            # Match an exception only against the comment it was written for:
            # a loose substring test let the AF_2 entry swallow the unrelated
            # 'accès' -> 'accès complet' comment as well. Require near-equal
            # length so a short replacement can never inherit a long one's pass.
            acc = next((v for (ac, at), v in ACCEPTED.items()
                        if ac == comp and (at in repl or repl in at)
                        and min(len(at), len(repl)) >= 0.8 * max(len(at), len(repl))), None)
            if acc:
                print(f"ACCPT {comp}: {acc}")
                n_acc += 1
                continue
            old_on = [k for k, v in visible.items() if find in v and find not in repl]
            new_on = [k for k, v in visible.items() if repl in v]
            if old_on:
                print(f"FAIL  {comp}: old text still VISIBLE on {old_on}: '{find[:55]}'")
                n_fail += 1
            elif new_on:
                print(f"OK    {comp}: '{find[:38]}' -> '{repl[:38]}' [{new_on[0]}]")
                n_ok += 1
            else:
                near = [k for k, v in visible.items() if fuzzy(repl, v)]
                where = f" closest: {near[0]} = '{visible[near[0]][:70]}'" if near else " (no near match)"
                print(f"WARN  {comp}: replacement not verbatim: '{repl[:55]}'.{where}")
                n_warn += 1
        elif rm:
            find = norm(rm.group(1))
            if not find:
                continue
            on = [k for k, v in visible.items() if find in v]
            # a layer carrying another comment's approved replacement is not
            # evidence this removal failed
            by_other = [k for k in on
                        if any(rp in visible[k] and find in rp for rp in repls.get(comp, []))]
            on = [k for k in on if k not in by_other]
            if on:
                print(f"FAIL  {comp}: removed text still VISIBLE on {on}: '{find[:55]}'")
                n_fail += 1
            elif by_other:
                print(f"OK    {comp}: removed '{find[:38]}' (survives only on {by_other[0]}, "
                      f"where another comment's replacement re-introduced it)")
                n_ok += 1
            else:
                off = [k for k, v in hidden.items() if find in v]
                note = f" (layer {off[0]} disabled - not rendered)" if off else ""
                print(f"OK    {comp}: removed '{find[:38]}'{note}")
                n_ok += 1

    checked = n_ok + n_acc + n_warn + n_fail
    print(f"\nsummary: {n_ok} ok, {n_acc} accepted-deviation, {n_warn} warn, {n_fail} fail")
    print(f"COVERAGE: this checker examined {checked} of {n_seen} {lang} comments.")
    if n_eyes:
        print(f"  {n_eyes} name the END of a run to delete - frame audit, not text.")
    if visual:
        print(f"  {len(visual)} are LAYOUT/VISUAL notes this checker cannot judge; "
              f"each needs a signed-off frame in WL_CONNECT_COMMENTS_0826.md:")
        for c, t in visual:
            print(f"      {c}: {t[:88]}")
    if checked < n_seen * 0.5:
        print("NB a low examined-count is NOT a clean sweep - most of this "
              "language's feedback is decided on frames, not in the text dump.")
    if n_warn:
        print("WARNs are not failures but MUST be eyeballed on the rendered frame.")
    return 1 if n_fail else 0


if __name__ == "__main__":
    sys.exit(main())
