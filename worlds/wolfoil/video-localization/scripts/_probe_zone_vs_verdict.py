"""Does zone coverage predict the verdict?

The theory after looking at EN_CH_COOLANT_0 RU: NEEDS-REVIEW is mostly about
WHERE the translated text sits, not how wide it is.  Zones are derived from
text-layer bounds; if they were derived from the English only -- or not at all
for that comp -- then a line that wraps differently in Russian falls outside
every zone and the gate objects to text that is perfectly correct.

If the theory holds, PASS should cluster on comps that have a zone file and
NEEDS-REVIEW on comps that do not (or whose zones came from a stale pass).
If PASS and NEEDS-REVIEW are equally likely to have zones, the theory is
wrong and the re-render is the only lever.

    python scripts/_probe_zone_vs_verdict.py
"""
import collections
import csv
import os
import re

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)

ZONES = os.path.join(BASE, "qc_zones")
BYLANG = os.path.join(BASE, "run-logs", "_zones_by_lang")


def safe(name):
    """ae_qc_zones.jsx sanitises these characters when it names its json."""
    return re.sub(r'[\\/:*?"<>|]', "_", name)


def main():
    ledger = os.path.join(BASE, "delivery", "_reports", "qc_en_diff.csv")
    rows = list(csv.DictReader(open(ledger, encoding="utf-8-sig")))

    tally = collections.defaultdict(lambda: [0, 0])   # verdict -> [with, without]
    for r in rows:
        comp, lang = r.get("comp", ""), r.get("lang", "")
        verdict = (r.get("verdict") or "").strip().split()[0] if r.get("verdict") else "?"
        u = os.path.join(ZONES, safe(comp) + ".json")
        l = os.path.join(BYLANG, lang, safe(comp) + ".json")
        has = os.path.exists(u) or os.path.exists(l)
        tally[verdict][0 if has else 1] += 1

    print("%-16s %8s %10s %8s" % ("verdict", "zoned", "no zones", "% zoned"))
    for v in sorted(tally, key=lambda k: -sum(tally[k])):
        with_z, without = tally[v]
        tot = with_z + without
        print("%-16s %8d %10d %7d%%"
              % (v, with_z, without, round(100 * with_z / tot) if tot else 0))

    p = tally.get("PASS", [0, 0])
    n = tally.get("NEEDS-REVIEW", [0, 0])
    print("\nPASS with zones          : %d of %d" % (p[0], sum(p)))
    print("NEEDS-REVIEW with zones  : %d of %d" % (n[0], sum(n)))
    if sum(p) and sum(n):
        print("\nIf both are near 100%%, zone PRESENCE is not the discriminator --")
        print("the zones exist but were measured from the wrong text, which the")
        print("per-language re-derivation is what fixes.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
