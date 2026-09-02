import json
import os

WANT = {"page 0 list_0W30", "page 0 list_UHPD"}
BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(BASE)
for fn in sorted(os.listdir("inventory")):
    if not fn.endswith(".json") or fn.startswith("_"):
        continue
    doc = json.load(open(os.path.join("inventory", fn), encoding="utf-8"))
    for lay in doc.get("layers", []):
        if lay.get("comp") in WANT and str(lay.get("index")) == "6":
            roots = sorted({u.get("root") for u in (lay.get("usages") or [])
                            if isinstance(u, dict) and u.get("root")})
            print("%s  idx %s" % (lay["comp"], lay["index"]))
            print("   text : %s" % (lay.get("text") or "")[:110].replace("\r", " / "))
            print("   shown in %d deliverable comp(s):" % len(roots))
            for r in roots:
                print("      %s" % r)
