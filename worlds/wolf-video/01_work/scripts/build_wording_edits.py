#!/usr/bin/env python3
"""build_wording_edits.py LANG - generalized version of build_fr_wording_edits.py.
Handles quoted ('X'/"X") AND unquoted Replace/Change comments, since not every
language's reviewers quote their phrases (FR did; NL doesn't).

Patterns handled:
  Replace/replace 'X' by/with 'Y'      (quoted, either quote style)
  Replace/replace X by/with Y          (unquoted - split on first standalone
                                         " by " / " with ", strict verify against
                                         probed text before accepting)
  Remove/remove 'X' | Remove X
  Change X to Y

Known non-phrase prefixes ("the second bullet point", "the word", "the copy
of the Nth bullet point") are stripped before matching. Any comment that still
doesn't verify against the probed text is left for manual/hand authoring -
this deliberately does NOT try to guess paragraph-redistribution instructions.

Reads 01_work/enable_probe_out.json + 01_work/enable_worklist.json,
writes 01_work/enable_edits.json for apply_enable_edits.jsx.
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
LANG = sys.argv[1].upper() if len(sys.argv) > 1 else "FR"

ORDINAL = r"(?:first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|\d+(?:st|nd|rd|th))"

PREFIX_RE = re.compile(
    r"^(?:the\s+" + ORDINAL + r"\s+bullet\s*point\s+"
    r"|the\s+copy\s+of\s+the\s+" + ORDINAL + r"\s+bullet\s*point\s+"
    r"|the\s+word\s+)", re.I)

# "In the Nth bullet(point), " lead-in before the actual verb
LEAD_IN_RE = re.compile(
    r"^in\s+the\s+" + ORDINAL + r"\s+bullet\s*point\s*,?\s+", re.I)

LINEBREAK_RE = re.compile(
    r'^add\s+a\s+line\s*break\s+between\s+["‘’]([^"‘’]+?)["‘’]'
    r'\s+and\s+["‘’]([^"‘’]+?)["‘’]', re.I)

BECOME_RE = re.compile(
    r'^["‘’](.+?)["‘’]\s+should\s+become\s+["‘’](.+?)["‘’]\s*\.?\s*$', re.I)

# "Redistribute the copy ... : <literal target text>"
# The reviewer supplies the exact wording they want on the layer; only the LINE
# BREAKS are at issue, so we set the text and let the reflow/fitter re-wrap.
# Covers: "Redistribute the copy:", "... so it shows as:", "... so it shows the
# following:", "Redistribute the Nth bullet point copy so the text shows as:",
# "Replace and redistribute the first paragraph into 3 lines instead of 2:".
REDIST_RE = re.compile(
    r"^(?:replace\s+and\s+)?redistribut\w*\s+"
    r"(?:the\s+)?(?:" + ORDINAL + r"\s+)?"
    r"(?:bullet\s*point\s+)?"
    r"(?:copy|paragraph|text)"
    r"[^:]*:\s*(.+)$",
    re.I | re.S)


def norm(s):
    return re.sub(r"\s+", " ", (s or "").replace("\r", " ").replace("’", "'")).strip()


def strip_quotes(s):
    s = s.strip()
    if len(s) >= 2 and s[0] in "'‘’\"" and s[-1] in "'‘’\"":
        return s[1:-1].strip()
    return s


def parse_comment(text):
    """Returns (find, repl, kind) or None. kind is 'replace'/'remove'/'linebreak'."""
    t = text.strip()

    m = BECOME_RE.match(t)
    if m:
        return strip_quotes(m.group(1)), strip_quotes(m.group(2)), "replace"

    m = REDIST_RE.match(t)
    if m:
        target = strip_quotes(m.group(1).strip())
        # a trailing sentence of extra instruction is not part of the copy
        if target:
            return None, target, "redistribute"

    m = LINEBREAK_RE.match(t)
    if m:
        # find = the two phrases joined by whatever whitespace/punctuation
        # currently separates them; repl = same two phrases joined by \r.
        # Left as a special marker tuple - resolved against the actual layer
        # text in main(), since the exact separator (space vs ", ") varies.
        return (m.group(1), m.group(2)), None, "linebreak"

    t2 = LEAD_IN_RE.sub("", t)
    m = re.match(r"^(?:replace|remove|change)\b", t2, re.I)
    if not m:
        return None
    t = t2
    verb = m.group(0).lower()
    rest = t[m.end():].strip()
    rest = PREFIX_RE.sub("", rest)

    if verb == "remove":
        return strip_quotes(rest), "", "remove"

    if verb == "change":
        m2 = re.match(r"^(.+?)\s+to\s+(.+)$", rest, re.I)
        if m2:
            return strip_quotes(m2.group(1)), strip_quotes(m2.group(2)), "replace"
        return None

    # replace: try " by " then " with " as separator, first standalone occurrence,
    # tolerating an optional colon right after the separator ("with: X")
    for sep in (r"\s+by\s*:?\s+", r"\s+with\s*:?\s+"):
        parts = re.split(sep, rest, maxsplit=1, flags=re.I)
        if len(parts) == 2:
            find, repl = strip_quotes(parts[0]), strip_quotes(parts[1])
            # strip boilerplate lead-ins reviewers sometimes prepend to the
            # replacement itself ("by new copy so it shows as: ...")
            repl = re.sub(r"^(?:new\s+copy\s+so\s+it\s+shows\s+as|so\s+it\s+reads\s+as(?:\s+follows)?)\s*:?\s*",
                           "", repl, flags=re.I).strip()
            # a replacement that still talks about redistributing/rewrapping is
            # not a clean phrase swap - bail out for manual handling
            if re.search(r"\bredistribut", repl, re.I):
                return None
            if find and repl:
                return find, repl, "replace"
    return None


def main():
    probe = json.load(open(os.path.join(WORK, "enable_probe_out.json"), encoding="utf-8"))
    worklist = json.load(open(os.path.join(WORK, "enable_worklist.json"), encoding="utf-8"))
    rows = [r for r in worklist if r.get("lang") == LANG]

    by_comp = {}
    for p in probe:
        by_comp.setdefault(p["comp"], []).append(p)

    edits = []
    notes = []
    for r in rows:
        comp = f"{LANG}_" + r["comp"]
        layers = by_comp.get(comp, [])
        for c in r["comments"]:
            parsed = parse_comment(c["text"])
            if not parsed:
                continue
            find, repl, kind = parsed

            if kind == "linebreak":
                left, right = find
                left_n, right_n = norm(left), norm(right)
                hit = None
                sep_pat = None
                for p in layers:
                    t = p.get("text") or ""
                    tn = norm(t)
                    # the two phrases, joined by any run of whitespace/punct
                    m2 = re.search(re.escape(left_n) + r"([\s,]*)" + re.escape(right_n),
                                    tn, re.I)
                    if m2:
                        hit = p
                        sep_pat = re.compile(
                            re.escape(left).replace(r"\ ", r"[\s\r]+")
                            + r"([\s,]*)"
                            + r"(" + re.escape(right).replace(r"\ ", r"[\s\r]+") + r")", re.I)
                        break
                if not hit:
                    notes.append(f"NO MATCH(linebreak) {r['short']} @f{c['t']}: {c['text']!r}")
                    continue
                orig = hit["text"]
                # insert \r right before the right phrase, keeping any existing
                # separator text (e.g. a comma) intact just before the break
                m3 = sep_pat.search(orig)
                if not m3:
                    notes.append(f"REGEX MISS(linebreak) {r['short']} @f{c['t']} layer {hit['key']}")
                    continue
                sep = m3.group(1)
                new_text = orig[:m3.start()] + sep.rstrip(" ") + "\r" + m3.group(2) + orig[m3.end():]
                edits.append({
                    "comp": comp, "layer": hit["key"], "op": "text",
                    "current": orig, "new": new_text,
                    "reason": f"{r['short']} @f{c['t']}: {c['text']}",
                })
                print(f"OK  {r['short']:<26} {hit['key']:<8} linebreak between {left!r} / {right!r}")
                continue

            find_n = norm(find)
            hit = None
            for p in layers:
                t = p.get("text") or ""
                if find_n and find_n.lower() in norm(t).lower():
                    hit = p
                    break
            if not hit:
                notes.append(f"NO MATCH {r['short']} @f{c['t']}: {c['text']!r}  (parsed find={find!r})")
                continue

            orig = hit["text"]
            pat = re.compile(re.escape(find).replace(r"\ ", r"[\s\r]+"), re.I)
            new_text, n = pat.subn(lambda mm: repl, orig, count=1)
            if n == 0:
                notes.append(f"REGEX MISS {r['short']} @f{c['t']} layer {hit['key']}: {find!r}")
                continue
            if not repl:
                new_text = re.sub(r"[ \t]{2,}", " ", new_text)
                new_text = re.sub(r"[ \t]+([,.;:])", r"\1", new_text)

            edits.append({
                "comp": comp, "layer": hit["key"], "op": "text",
                "current": orig, "new": new_text,
                "reason": f"{r['short']} @f{c['t']}: {c['text']}",
            })
            print(f"OK  {r['short']:<26} {hit['key']:<8} {find!r} -> {repl!r}")

    for n in notes:
        print("  !", n)

    out = {"lang": LANG, "dryRun": False, "edits": edits}
    json.dump(out, open(os.path.join(WORK, f"enable_edits_{LANG}_wording.json"), "w", encoding="utf-8"),
              indent=1, ensure_ascii=False)
    print(f"\n{len(edits)} text edit(s) -> enable_edits_{LANG}_wording.json ({len(notes)} unmatched)")


if __name__ == "__main__":
    main()
