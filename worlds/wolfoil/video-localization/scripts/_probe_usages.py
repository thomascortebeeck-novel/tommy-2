import json
import re

ROOT_RE = re.compile(r"'root':\s*'((?:[^'\\]|\\.)*)'")
d = json.load(open("inventory/CH_Product_Coolant_Gear.json", encoding="utf-8"))
n = 0
for lay in d["layers"]:
    if lay.get("comp") in ("CH_drumL", "CH_drumR"):
        print(lay["comp"], lay["index"], repr(lay.get("text"))[:50])
        u = lay.get("usages")
        print("   type:", type(u).__name__)
        print("   raw :", str(u)[:240])
        print("   roots:", ROOT_RE.findall(str(u)))
        n += 1
        if n >= 2:
            break
