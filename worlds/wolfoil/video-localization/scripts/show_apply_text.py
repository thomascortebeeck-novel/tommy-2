"""Print what the apply bound to a comp's text layers, translation next to source.

Used to tell a real NO-CHANGE defect from a correct one.  qc_batch says
NO-CHANGE when nothing differs inside any text zone, which usually means the
translation never applied -- but not always: EN_CH_OEM SPECIFIC 0W-30_9's only
text layer is the OEM code STELLANTIS FPW9.55535/DH1, which R2 protects and
which must therefore render identically in all six languages.  A verdict of
NO-CHANGE on that comp is the gate working, not failing.

    python scripts/show_apply_text.py <project> <comp> [lang ...]
"""
import io
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
UNI = re.compile(r"\\u([0-9a-fA-F]{4})")


def un(s):
    return UNI.sub(lambda m: chr(int(m.group(1), 16)), s)


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    proj, comp = sys.argv[1], sys.argv[2]
    langs = sys.argv[3:] or ["NL", "DE", "RU"]
    for lang in langs:
        path = os.path.join(BASE, "ae-work", "apply", "%s_%s.txt" % (proj, lang))
        if not os.path.exists(path):
            print("%s: no apply input" % lang)
            continue
        cur, rows, text = None, [], None
        for raw in io.open(path, encoding="utf-8", errors="replace"):
            line = raw.rstrip("\n")
            if line.startswith("LAYER|"):
                cur, text = line.split("|")[1], None
            elif line.startswith("TEXT|"):
                text = un(line[5:])
            elif line.startswith("SRC|") and cur == comp:
                rows.append((un(line[4:]), text))
        print("=== %s : %d text layer(s)" % (lang, len(rows)))
        for src, dst in rows:
            same = "  [UNCHANGED]" if (dst or "").strip() == src.strip() else ""
            print("    EN  %s" % src[:100])
            print("    %s  %s%s" % (lang, (dst or "(none)")[:100], same))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
