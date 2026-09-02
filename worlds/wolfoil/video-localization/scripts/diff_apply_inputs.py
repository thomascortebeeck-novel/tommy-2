"""Which (comp, language) pairs did a re-apply actually change?

After a new copy drop the honest render scope is neither "the whole deck" (24
hours of machine time to reproduce identical files) nor a hand-typed list from
reading the client's diff (which misses whatever the importer also re-matched).
It is the set of comps whose BOUND TEXT changed between the previous apply
input and the new one.

ae-work/apply/<project>_<LANG>.txt is that input: LAYER| lines naming the comp,
TEXT| the translation, SRC| the English it was matched against.  Comparing the
two versions layer by layer gives the exact scope, and prints a make_jobs
--include regex per project.

    python scripts/diff_apply_inputs.py <old-dir> [--regex]
"""
import collections
import os
import re
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
NEW = os.path.join(BASE, "ae-work", "apply")
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]


def bound(path):
    """{(comp, layer_index): text} for one apply input."""
    out, comp, idx = {}, None, None
    if not os.path.exists(path):
        return out
    for raw in open(path, encoding="utf-8", errors="replace"):
        line = raw.rstrip("\n")
        if line.startswith("LAYER|"):
            f = line.split("|")
            comp, idx = f[1], f[2] if len(f) > 2 else "?"
        elif line.startswith("TEXT|") and comp:
            out[(comp, idx)] = line[5:]
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    old_dir = sys.argv[1]
    want_regex = "--regex" in sys.argv

    changed = collections.defaultdict(set)      # project -> {comp}
    per_lang = collections.Counter()
    for fn in sorted(os.listdir(NEW)):
        m = re.match(r"(?P<proj>.+)_(?P<lang>NL|FR|ES|IT|DE|RU)\.txt$", fn)
        if not m:
            continue
        proj, lang = m.group("proj"), m.group("lang")
        a = bound(os.path.join(old_dir, fn))
        b = bound(os.path.join(NEW, fn))
        if not a:
            print("  %-30s %s  NO PREVIOUS INPUT -- treating every comp as changed"
                  % (proj, lang))
            for comp, _i in b:
                changed[proj].add(comp)
            per_lang[lang] += len({c for c, _i in b})
            continue
        hits = {comp for k, comp in ((k, k[0]) for k in set(a) | set(b))
                if a.get(k) != b.get(k)}
        if hits:
            changed[proj] |= hits
            per_lang[lang] += len(hits)
        print("  %-30s %s  %3d comp(s) changed" % (proj, lang, len(hits)))

    print("\nby language: " + "  ".join("%s=%d" % (l, per_lang[l]) for l in LANGS))
    total = sum(len(v) for v in changed.values())
    print("%d comp(s) changed across %d project(s)" % (total, len(changed)))
    if want_regex:
        print()
        for proj in sorted(changed):
            pat = "^(" + "|".join(re.escape(c) for c in sorted(changed[proj])) + ")$"
            print("%s\t%s" % (proj, pat))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
