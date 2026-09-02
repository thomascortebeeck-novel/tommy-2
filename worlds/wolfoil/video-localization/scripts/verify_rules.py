#!/usr/bin/env python3
"""Check generated apply files against LOCALIZATION-RULES.md.

A rule that is only written down is a rule that drifts.  This reads the apply
files actually produced for a language and asserts the ones that are decidable
without rendering:

    R2  no product name contains a breakable space or a line break
    R3  every run carrying Cyrillic is a Noto Sans face, and every run that
        does NOT carry Cyrillic is still a brand face
    R5  no line break can strand a dash at the start of a line (RU)
    R6  every FIT line asks for factor 1.00

and two invariants about the run mapping itself, both added after a defect that
every other check passed:

    LEADING  a run's (size, leading) is a pair the master actually uses --
             mixing them let a 224 pt phrase inherit a 125 pt line height and
             overlap the line above
    WORDCUT  a cut that changes size falls between words -- master run
             boundaries are offsets into the ENGLISH, so scaling them into a
             translation of another length lands mid-word

Those two were invisible to per-video QC because they were wrong identically in
every language, which is exactly the class of bug this file exists to catch.

R1 is covered by scripts/lang_name.py's own tests; R4 and the overflow half of
R6 need measurement and are reported by ae_apply_workbook.jsx at apply time.

Usage:  python scripts/verify_rules.py [LANG ...]
"""
import glob
import io
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPLY = os.path.join(BASE, "ae-work", "apply")
TITLE_MIN_FIT = float(os.environ.get("AE_TITLE_MIN_FIT", "0.80"))
NBSP = " "
CYRILLIC = re.compile(r"[Ѐ-ӿ]")
ESC = re.compile(r"\\u([0-9a-fA-F]{4})")


def unesc(s):
    return ESC.sub(lambda m: chr(int(m.group(1), 16)), s)


def products():
    p = os.path.join(BASE, "client", "product-names.txt")
    out = []
    if os.path.exists(p):
        for line in io.open(p, encoding="utf-8"):
            n = line.strip()
            if n and not n.startswith("#"):
                out.append(n)
    return out


def master_runs(slug):
    """{layer key: [(size, leading), ...]} straight from the master."""
    import json
    p = os.path.join(BASE, "inventory", slug + ".json")
    if not os.path.exists(p):
        return {}
    out = {}
    for l in json.load(io.open(p, encoding="utf-8"))["layers"]:
        out[l["key"]] = set(
            (r.get("size"), None if r.get("auto_leading", True) else r.get("leading"))
            for r in l.get("runs", []))
    return out


def word_edges(s):
    out = {0, len(s)}
    for m in re.finditer(r"[^\s\x03]+", s):
        out.add(m.start())
        out.add(m.end())
    return out


def check(lang, names):
    fails, checked = [], 0
    for path in sorted(glob.glob(os.path.join(APPLY, "*_%s.txt" % lang))):
        proj = os.path.basename(path)
        slug = os.path.basename(path)[:-(len(lang) + 5)]
        masters = master_runs(slug)
        text, runs, key, box_w = None, [], None, None
        for line in io.open(path, encoding="ascii"):
            line = line.rstrip("\n")
            if line.startswith("LAYER|"):
                p = line.split("|")
                key = "%s::%s::%s" % (unesc(p[1]), p[2], unesc(p[3]))
                box_w = None
            elif line.startswith("BOX|"):
                box_w = float(line[4:])
            elif line.startswith("TEXT|"):
                text = unesc(line[5:])
                runs = []
            elif line.startswith("RUN|"):
                runs.append(line.split("|"))
            elif line.startswith("FIT|"):
                f = line.split("|")
                # Body copy must not shrink at all (R6).  A one-line title --
                # the only kind allowed to widen its box -- may use the shallow
                # title floor once it has run out of frame width (R6a).
                widens = len(f) > 4 and float(f[4]) > 1.001
                want = TITLE_MIN_FIT if widens else 1.00
                if abs(float(f[3]) - want) > 1e-6:
                    fails.append("R6 %s: FIT factor %s, expected %.2f"
                                 % (proj, f[3], want))
                # R4a -- every box layer must carry the no-broken-word
                # allowance, in every project and every language.  A four-field
                # FIT line is one built before 10 Aug: it grants the importer
                # neither the width nor the depth to keep a long word whole, so
                # After Effects breaks the word instead.  That is precisely how
                # `BELANGRI / JKSTE` reached the client, and it is invisible in
                # the output unless a human watches that one frame -- so it is
                # checked here rather than hoped for.  A layer with no box is
                # point text, which reflows nowhere and cannot break.
                if box_w is not None and len(f) < 7:
                    fails.append("R4a %s: FIT has %d fields, needs the "
                                 "no-break allowance (nbMinF|nbWiden)"
                                 % (proj, len(f)))
            elif line == "ENDLAYER" and text is not None:
                checked += 1
                # R2 -- a product name may not contain a breakable space or a
                # separator character (\r or \x03 are AE's line breaks).
                up = text.upper()
                for n in names:
                    bound = n.upper().replace(" ", NBSP)
                    if bound in up:
                        continue
                    loose = re.escape(n.upper()).replace(r"\ ", r"[\s\r\x03]")
                    if re.search(loose, up):
                        fails.append("R2 %s: %r can break" % (proj, n))
                # R3 -- font follows the script of the run's own characters
                for r in runs:
                    s, e = int(r[1]), int(r[2])
                    frag, font = text[s:e], r[5].split(";")[0]
                    if CYRILLIC.search(frag):
                        if not font.startswith("NotoSans"):
                            fails.append("R3 %s: Cyrillic run in %r" % (proj, font))
                    elif font.startswith("NotoSans") and frag.strip():
                        fails.append("R3 %s: Latin run pushed to %r (%r)"
                                     % (proj, font, frag[:30]))
                # A run's size and leading must be a pair the MASTER actually
                # uses.  Taking size from one run and leading from another gave
                # a 224 pt phrase a 125 pt line height, so it overlapped the
                # line above -- identically in every language, which is why no
                # other check here saw it.
                pairs = masters.get(key)
                if pairs:
                    for r in runs:
                        got = (float(r[3]),
                               None if r[8] == "-" else float(r[8]))
                        if not any(abs((s or 0) - got[0]) < 0.01 and
                                   (l is None) == (got[1] is None) and
                                   (l is None or abs(l - got[1]) < 0.01)
                                   for s, l in pairs):
                            fails.append(
                                "LEADING %s: size %s with leading %s is not a "
                                "pair the master uses (%s)"
                                % (proj, r[3], r[8], sorted(
                                    ((s, l) for s, l in pairs if s),
                                    key=lambda p: (p[0], p[1] is not None,
                                                   p[1] or 0))[:3]))
                            break
                # A cut that changes SIZE must fall between words.  Emphasis
                # from the translator's markup changes weight, not size, so a
                # size change inside a word can only be a master boundary
                # scaled into a translation of another length -- which is how
                # 224 pt started at "T ASSORTIM".
                edges = word_edges(text)
                for a, b in zip(runs, runs[1:]):
                    if abs(float(a[3]) - float(b[3])) > 0.01 \
                            and int(b[1]) not in edges:
                        fails.append("WORDCUT %s: size changes inside %r"
                                     % (proj, text[max(0, int(b[1]) - 8):
                                                   int(b[1]) + 8]))
                        break
                # R5 -- a dash preceded by a breakable space can be orphaned
                if lang == "RU" and re.search(r"[ \t][–—]", text):
                    fails.append("R5 %s: breakable space before dash in %r"
                                 % (proj, text[:40]))
                text = None
    return fails, checked


def main():
    langs = [a.upper() for a in sys.argv[1:]] or ["NL", "FR", "ES", "IT",
                                                  "DE", "RU"]
    names = products()
    if not names:
        print("! no client/product-names.txt -- run import_client_copy.py first")
    bad = 0
    for lang in langs:
        if not glob.glob(os.path.join(APPLY, "*_%s.txt" % lang)):
            continue
        fails, n = check(lang, names)
        bad += len(fails)
        print("%-3s %4d layers checked  %s" % (
            lang, n, "OK" if not fails else "%d FAILURES" % len(fails)))
        for f in sorted(set(fails))[:12]:
            print("     " + f)
    print("\n%s" % ("all rules hold" if not bad else "%d violations" % bad))
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
