import csv

for lang in ["FR", "DE"]:
    rows = list(csv.DictReader(open("workbooks-client/%s.csv" % lang,
                                    encoding="utf-8-sig")))
    print("=== %s : %d rows" % (lang, len(rows)))
    for r in rows:
        if r["id"].startswith("CH_drum"):
            print("   id  :", r["id"])
            print("   comp:", r["comp"])
            print("   en  :", repr(r["english"]))
            print("   %s  : %r" % (lang, r["translation (%s)" % lang]))
