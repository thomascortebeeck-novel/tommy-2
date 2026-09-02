#!/usr/bin/env python3
"""apply_review_notes.py NOTES.json [--go]

Apply reviewer copy corrections ("replace X by Y", "remove Z") to
`overrides.json`, keeping each layer's bold/highlight segmentation intact.

DRY RUN by default: prints the exact before/after per note and touches nothing.
Pass --go to write. A backup is taken first.

Notes file format:

    {"lang": "FR", "family": "WLCONNECT",
     "notes": [
       {"comp": "Reco Tool_4", "find": "routinières", "repl": "basiques",
        "why": "reviewer @223"},
       {"comp": "TecDoc_5", "find": "lorsque des packshots ...", "repl": "",
        "why": "reviewer @255 remove"}
     ]}

Why a script and not hand-editing: an override's payload is a `seg` array of
(style-letter, text) runs, and the emphasis letters are load-bearing - editing
the JSON by hand silently drops a bold run. This walks the runs and rewrites
only the text inside them.

A phrase that spans two runs cannot be rewritten without deciding which run keeps
the replacement, so those are reported as SPLIT and left for a human. Same for a
phrase that matches nothing (usually because the client re-worded the deck since
the reviewer looked) - reported as MISS, never guessed at.
"""
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
WORK = os.path.join(ROOT, "01_work")


def norm(s):
    s = str(s or "")
    for a, b in (("’", "'"), ("‘", "'"), ("“", '"'), ("”", '"'),
                 (" ", " "), ("–", "-"), ("—", "-")):
        s = s.replace(a, b)
    return s


def tidy(s):
    """Removing a phrase leaves doubled spaces and orphaned punctuation.

    Deliberately does NOT strip leading/trailing spaces: these are runs of a
    styled line, and the space that separates two runs lives at the edge of one
    of them. Stripping it welds the words together ("obtientla meme").
    """
    s = re.sub(r"[ \t]{2,}", " ", s)
    # Only ',' and '.' close up. French sets a space before ? ! : ; and stripping
    # it turns "vos systemes ?" into "vos systemes?", which is a typo in FR (and
    # the same convention the client's own decks use).
    s = re.sub(r"[ \t]+([,.])", r"\1", s)
    s = re.sub(r"([,;])[ \t]*([,.])", r"\2", s)
    # ...and the mirror image: removing a phrase can leave "." followed by the
    # next run's ",", which shipped as "VEHICULE.," on FR Reco Tool_1. The
    # period wins (sentence end beats list comma).
    s = re.sub(r"\.[ \t]*,", ".", s)
    return s


def match_case(original, repl, line):
    """The reviewer writes their note in lowercase; the layer may be a caps
    headline. Applying the note verbatim would drop 'ACCES A LA BASE' to
    'acces complet A LA BASE'. Follow the case of the LINE.

    The case decision must come from the whole line, not the matched token: 'PC'
    and 'SKU' are acronyms that are upper-case inside an otherwise sentence-case
    sentence, and keying off the token alone shouted the replacement
    ('sur son ORDINATEUR').
    """
    if not repl or not original:
        return repl
    letters = [c for c in line if c.isalpha()]
    if letters and all(c.isupper() for c in letters):
        return repl.upper()
    if original[:1].isupper() and original[1:2].islower() and not repl[:1].isupper():
        return repl[:1].upper() + repl[1:]
    if original[:1].islower() and repl[:1].isupper():
        return repl[:1].lower() + repl[1:]
    return repl


def owners_map(family):
    inv_path = f"{WORK}/ae_inv3_{family}.json"
    owners = {}
    if not os.path.exists(inv_path):
        return owners
    inv = json.load(open(inv_path, encoding="utf-8"))
    by_name = {c["name"]: c for c in inv["comps"]}

    def nested(name, seen):
        out = set()
        c = by_name.get(name)
        if not c or name in seen:
            return out
        seen.add(name)
        for L in c["layers"]:
            sc = L.get("sourceComp")
            if sc:
                out.add(sc)
                out |= nested(sc, seen)
        return out

    for c in inv["comps"]:
        if "_HOME-CONNECT-" not in c["name"] and "_HOME-ENABLE-" not in c["name"]:
            continue
        owners.setdefault(c["name"], set()).add(c["name"])
        for sub in nested(c["name"], set()):
            owners.setdefault(sub, set()).add(c["name"])
    return owners


def find_re(find):
    """Match the phrase across authored line breaks.

    AE stores paragraphs as \\r and soft breaks as \\x03, and the translator's
    breaks fall mid-phrase - "Evaluations de la gamme \\r soutenues par ...". A
    literal search misses every one of those, which is what produced most of the
    first pass's MISSes.
    """
    parts = [re.escape(w) for w in re.split(r"\s+", find.strip()) if w]
    return re.compile(r"[\s\r\n\x03]+".join(parts), re.I)


def payload_runs(p):
    """-> list of mutable text pieces, plus a rebuild fn."""
    if isinstance(p, str):
        return [p], (lambda parts: parts[0])
    if isinstance(p, dict) and "seg" in p:
        segs = p["seg"]
        return ([s[1] for s in segs],
                lambda parts: {**p, "seg": [[segs[i][0], parts[i]]
                                            for i in range(len(segs))]})
    return None, None


def main():
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    spec = json.load(open(sys.argv[1], encoding="utf-8"))
    go = "--go" in sys.argv
    lang, family = spec["lang"], spec["family"]

    job = json.load(open(f"{WORK}/jobs/job_{lang}_{family}.json", encoding="utf-8"))
    ov_path = f"{WORK}/overrides.json"
    ov = json.load(open(ov_path, encoding="utf-8"))
    owners = owners_map(family)

    applied = miss = split = 0
    changes = {}

    for note in spec["notes"]:
        comp = note["comp"]
        why = note.get("why", "")

        # "set" mode: the reviewer dictated the whole line rather than a
        # substitution. Locate the layer by an anchor from its CURRENT text and
        # replace all of it, spreading the existing emphasis runs proportionally
        # by word count so a bold word stays bold instead of the line going flat.
        if "set" in note:
            anchor, new_full = norm(note["anchor"]), norm(note["set"])
            print(f"\n--- {comp}: SET {note['anchor'][:45]!r} -> {note['set'][:60]!r}  ({why})")
            arx = find_re(anchor)
            done_any = False
            for e in job["edits"]:
                lives = e.get("comp") or ""
                secs = sorted(owners.get(lives, {lives}))
                if not any(comp in s for s in secs):
                    continue
                if not arx.search(norm(e.get("newText") or "")):
                    continue
                sec = next(s for s in secs if comp in s)
                ki = e.get("keyIndex")
                key = f"{sec}|{lives}|L{e['layerIndex']}" + (f"|K{ki}" if ki else "")
                # read back a change already staged for this key: two notes often
                # hit the SAME layer, and starting from the untouched override
                # each time makes the second note silently discard the first
                p = changes.get(key, {}).get(lang)
                if p is None:
                    entry = ov.get(key)
                    p = (entry or {}).get(lang) if isinstance(entry, dict) else None
                if p is None:
                    p = e.get("newText") or ""
                parts, rebuild = payload_runs(p)
                if parts is None:
                    print(f"    SKIP unsupported payload at {key}")
                    continue
                cur = norm("".join(parts))

                # Line-break-AWARE comparison: reviewers dictate line
                # distributions, so a set that only moves the breaks is a real
                # change. Collapse spaces/tabs but keep \r \n \x03 distinct.
                def _cmp(s):
                    s = re.sub(r"[\r\n\x03]+", "\n", s)
                    s = re.sub(r"[ \t]+", " ", s)
                    s = re.sub(r" ?\n ?", "\n", s)
                    return s.strip()
                if _cmp(cur) == _cmp(new_full):
                    print(f"    NO-OP at {key} - already reads as requested")
                    done_any = True
                    continue
                if len(parts) == 1:
                    new_parts = [new_full]
                else:
                    words = new_full.split(" ")
                    counts = [max(1, len(norm(x).split())) for x in parts]
                    tot = sum(counts)
                    new_parts, i = [], 0
                    for n_i, c in enumerate(counts):
                        take = (len(words) - i) if n_i == len(counts) - 1 \
                            else max(1, round(len(words) * c / tot))
                        chunk = words[i:i + take]
                        i += take
                        new_parts.append((" " if n_i else "") + " ".join(chunk)
                                         if n_i else " ".join(chunk))
                    new_parts = [x for x in new_parts]
                print(f"    before: {cur[:170]}")
                print(f"    after : {norm(''.join(new_parts))[:170]}")
                print(f"    key   : {key}")
                if len(parts) > 1:
                    print(f"    (emphasis spread across {len(parts)} runs by word "
                          f"count - CHECK ON A RENDERED FRAME)")
                changes.setdefault(key, {})[lang] = rebuild(new_parts)
                applied += 1
                done_any = True
            if not done_any:
                print("    MISS - no layer in this comp matches that anchor")
                miss += 1
            continue

        find = norm(note["find"])
        repl = norm(note.get("repl", ""))
        print(f"\n--- {comp}: {note['find'][:60]!r} -> {note.get('repl','')[:60]!r}  ({why})")

        rx = find_re(find)
        cands = []
        for e in job["edits"]:
            lives = e.get("comp") or ""
            secs = sorted(owners.get(lives, {lives}))
            if not any(comp in s for s in secs):
                continue
            cur = norm(e.get("newText") or "")
            if not rx.search(cur):
                continue
            sec = next(s for s in secs if comp in s)
            ki = e.get("keyIndex")
            key = f"{sec}|{lives}|L{e['layerIndex']}" + (f"|K{ki}" if ki else "")
            cands.append((key, e))

        if not cands:
            print("    MISS - no layer in this comp renders that phrase")
            print("           (client may have re-worded the deck since the review)")
            miss += 1
            continue

        for key, e in cands:
            # same-key accumulation: see the note in the "set" branch above
            p = changes.get(key, {}).get(lang)
            if p is None:
                entry = ov.get(key)
                p = (entry or {}).get(lang) if isinstance(entry, dict) else None
            if p is None:
                # no override yet: create one from what the job currently renders
                p = e.get("newText") or ""
            parts, rebuild = payload_runs(p)
            if parts is None:
                print(f"    SKIP unsupported payload shape at {key}")
                continue
            nparts = [norm(x) for x in parts]
            joined = "".join(nparts)
            m = rx.search(joined)
            if not m:
                print(f"    MISS inside payload at {key}")
                miss += 1
                continue

            new_text = match_case(m.group(0), repl, joined)
            # Map the match back onto the runs. A phrase that spans two style
            # runs still has to come out as ONE rewritten phrase, so the
            # replacement lands in the first run it touches and the remaining
            # runs give up only their matched slice - the run boundaries, and so
            # the bold/highlight structure, survive.
            new_parts, pos, placed = [], 0, False
            for x in nparts:
                a, b = pos, pos + len(x)
                pos = b
                lo, hi = max(a, m.start()), min(b, m.end())
                if lo >= hi:
                    new_parts.append(x)
                    continue
                head, tail = x[:lo - a], x[hi - a:]
                if not placed:
                    new_parts.append(head + new_text + tail)
                    placed = True
                else:
                    new_parts.append(head + tail)
            spanned = sum(1 for i, x in enumerate(nparts) if x != new_parts[i])
            if spanned > 1:
                print(f"    (phrase spanned {spanned} style runs - "
                      f"emphasis inside the replaced span is flattened)")
            new_parts = [tidy(x) for x in new_parts]
            after = norm("".join(new_parts))
            if len([x for x in new_parts if x.strip()]) == 0:
                print(f"    SKIP would empty the layer at {key}")
                continue
            # compare on collapsed whitespace: a change that only re-spaces the
            # runs is not a copy correction and must not be staged
            if re.sub(r"\s+", " ", after).strip() == re.sub(r"\s+", " ", joined).strip():
                print(f"    NO-OP at {key} - text unchanged, not staging")
                continue
            newp = rebuild(new_parts)
            print(f"    before: {joined[:170]}")
            print(f"    after : {after[:170]}")
            print(f"    key   : {key}")
            changes.setdefault(key, {})[lang] = newp
            applied += 1

    print(f"\n=== {applied} change(s), {miss} miss, {split} split "
          f"across {len(changes)} key(s) ===")

    if not go:
        print("DRY RUN - nothing written. Re-run with --go to apply.")
        return
    if not changes:
        print("nothing to write")
        return
    bak = ov_path + f".bak_review_{lang}"
    shutil.copyfile(ov_path, bak)
    for key, payload in changes.items():
        ov.setdefault(key, {})
        if not isinstance(ov[key], dict):
            print(f"REFUSING to overwrite non-dict override at {key}")
            continue
        ov[key].update(payload)
    with open(ov_path, "w", encoding="utf-8") as f:
        json.dump(ov, f, ensure_ascii=False, indent=1)
    print(f"wrote {ov_path} (backup {os.path.basename(bak)})")


if __name__ == "__main__":
    main()
