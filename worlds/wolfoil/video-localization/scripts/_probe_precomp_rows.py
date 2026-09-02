import csv
import json

rows = list(csv.DictReader(open("workbooks-client/NL.csv", encoding="utf-8-sig")))
comps = {r["comp"] for r in rows}
print("workbook comps:", len(comps))
pre = [c for c in comps if not c.startswith(("EN_CH", "WL_", "API ", "CH_MAIN"))]
print("non-deliverable-looking comps in the workbook (%d):" % len(pre))
for c in sorted(pre)[:25]:
    print("   ", c)

print("\nnewline encoding in a multi-line row:")
for r in rows:
    if "\r" in r["english"] or "\n" in r["english"] or "⏎" in r["english"]:
        print("   id :", repr(r["id"])[:90])
        print("   en :", repr(r["english"])[:90])
        print("   nl :", repr(r["translation (NL)"])[:90])
        break

d = json.load(open("inventory/CH_Product_Coolant_Gear.json", encoding="utf-8"))
for lay in d["layers"]:
    if lay.get("comp") == "CH_drumL":
        print("\ninventory key for a precomp layer:", repr(lay.get("key")))
        break
