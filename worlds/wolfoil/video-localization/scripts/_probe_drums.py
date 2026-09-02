import csv

for lang in ["NL", "FR", "DE", "RU"]:
    print("=== %s" % lang)
    for r in csv.DictReader(open("workbooks-client/_unmatched_%s.csv" % lang,
                                 encoding="utf-8-sig")):
        if r.get("comp") == "EN_CH_COOLANT_3-COMPOSITION":
            print("   %-22s -> %s" % (r["deck english (full)"][:22],
                                      (r["deck translation (full)"] or "(BLANK)")[:46]))
