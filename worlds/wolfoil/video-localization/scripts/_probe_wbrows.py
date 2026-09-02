import csv

TARGETS = ["EN_CH_PRO MTF 80W90_5", "EN_CH_COOLANT_3-COMPOSITION",
           "EN_CH_COOLANT_5-COOLANT", "EN_CH_E-PULSE LC COOLANT_15"]
rows = list(csv.DictReader(open("workbooks-client/NL.csv", encoding="utf-8-sig")))
for t in TARGETS:
    hits = [r for r in rows if r["comp"] == t or r["id"].startswith(t + "::")]
    print("=== %s -- %d workbook row(s)" % (t, len(hits)))
    for r in hits:
        print("   id : %s" % r["id"][:100].replace("\r", " / "))
        print("   en : %s" % r["english"][:90].replace("\r", " / "))
        print("   nl : %s" % r["translation (NL)"][:90].replace("\r", " / "))
