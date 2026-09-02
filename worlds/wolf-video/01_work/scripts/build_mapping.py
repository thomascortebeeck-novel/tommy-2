#!/usr/bin/env python3
"""Map every visible text layer of each deliverable comp to its translation.

Inputs : 01_work/ae_inv2_{COOLANT,EPULSE}.json, 01_work/translations_master.json
Outputs: 01_work/mapping_draft.json  (machine mapping incl. per-language text)
         01_work/mapping_report.txt  (human review report)

Alignment model:
- xlsx blocks of one section are concatenated with a blank line.
- Both EN and target text split on blank lines into paragraphs.
- Every text layer's EN content is located within the EN paragraphs; the
  same paragraph indices in the target give the layer's translated text.
- If EN/target paragraph counts differ or a layer can't be located,
  the layer is flagged AMBIGUOUS for manual override.
"""
import json
import re
from collections import defaultdict

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../01_work
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]
BULLET_RE = re.compile(r"^\s*([-–—•·*]|\d+[.)])\s*")

FAMILIES = {
    "CH_COOLANT": {
        "inv": f"{WORK}/ae_inv2_COOLANT.json",
        "comp_prefix": "EN_CH_COOLANT_",
        "sections": [f"EN_CH_COOLANT_{s}" for s in
                     ["0", "1-PURPOSE", "2", "3-COMPOSITION", "4", "5-COOLANT",
                      "6-ESSENTIALS", "7", "8", "9", "10-KEYBENEFITS", "11", "12",
                      "13", "14", "15-APPLICATION", "16", "17", "18", "19",
                      "20-TECHNICALITIES", "21"]],
    },
    "CH_E-PULSE LC COOLANT": {
        "inv": f"{WORK}/ae_inv2_EPULSE.json",
        "comp_prefix": "EN_CH_E-PULSE LC COOLANT_",
        "sections": [f"EN_CH_E-PULSE LC COOLANT_{s}" for s in
                     ["0", "1-PURPOSE", "2", "3", "4", "5", "6", "7", "8", "9",
                      "10-KEYBENEFITS", "11", "12", "13", "14-APPLICATION",
                      "15", "16", "17", "18", "19-TECHNICALITIES", "20"]],
    },
}


def nl(s):
    # AE text uses \r for paragraph breaks and \x03 for soft line breaks
    return (s or "").replace("\r\n", "\n").replace("\r", "\n").replace("\x03", "\n")


def norm(s):
    s = nl(s)
    s = re.sub(r"[\s ]+", " ", s).strip().casefold()
    s = s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    return s


def paragraphs(s):
    """Split on blank lines; strip leading bullet markers per line."""
    parts = re.split(r"\n\s*\n", nl(s))
    out = []
    for p in parts:
        lines = [BULLET_RE.sub("", ln).strip() for ln in p.split("\n")]
        lines = [ln for ln in lines if ln]
        if lines:
            out.append(lines)
    return out


def collect_text_layers(inv, comp_name, path=None, seen=None):
    """Recursively collect enabled text layers of comp + nested precomps."""
    comps = inv["_by_name"]
    comp = comps.get(comp_name)
    if comp is None:
        return []
    path = path or []
    seen = seen or set()
    out = []
    for lay in comp["layers"]:
        if not lay["enabled"] or lay.get("isGuide"):
            continue
        if lay["type"] == "text" and lay.get("text") and (lay["text"].get("text") or "").strip():
            out.append({"path": path + [comp_name], "layer": lay})
        elif lay["type"] == "precomp":
            sub = lay["sourceComp"]
            key = (comp_name, lay["index"], sub)
            if key in seen:
                continue
            seen.add(key)
            out.extend(collect_text_layers(inv, sub, path + [comp_name], seen))
    return out


def main():
    master = json.load(open(f"{WORK}/translations_master.json"))
    draft = {}
    report = []

    for family, cfg in FAMILIES.items():
        inv = json.load(open(cfg["inv"]))
        by_name = {}
        for c in inv["comps"]:
            if c["name"] in by_name:
                report.append(f"!! duplicate comp name: {c['name']}")
            by_name[c["name"]] = c
        inv["_by_name"] = by_name

        fam_draft = {"sections": {}, "shared_usage": {}}
        # count precomp usage across deliverable comps to spot shared precomps
        usage = defaultdict(set)
        for sec in cfg["sections"]:
            for tl in collect_text_layers(inv, sec):
                owner = tl["path"][-1]
                usage[owner].add(sec)
        for owner, secs in sorted(usage.items()):
            if len(secs) > 1:
                fam_draft["shared_usage"][owner] = sorted(secs)

        for sec in cfg["sections"]:
            sec_data = master[family].get(sec)
            report.append(f"\n=== {family} / {sec} ===")
            if not sec_data:
                report.append("  !! no translation entry")
                continue

            en_full = "\n\n".join(b["en"] or "" for b in sec_data["blocks"])
            tr_full = {L: "\n\n".join(b.get(L) or "" for b in sec_data["blocks"]) for L in LANGS}
            en_paras = paragraphs(en_full)
            tr_paras = {L: paragraphs(tr_full[L]) for L in LANGS}
            counts = {L: len(tr_paras[L]) for L in LANGS}
            para_aligned = all(c == len(en_paras) for c in counts.values())
            report.append(f"  EN paragraphs: {len(en_paras)}  targets: {counts}  aligned={para_aligned}")

            layers = collect_text_layers(inv, sec)
            sec_out = {"para_aligned": para_aligned, "en_paragraphs": en_paras,
                       "tr_paragraphs": tr_paras, "layers": []}

            # locate each layer in EN paragraphs
            en_para_norm = [norm(" ".join(p)) for p in en_paras]
            for tl in layers:
                lay = tl["layer"]
                ltext = lay["text"]["text"]
                lnorm = norm(ltext)
                owner = tl["path"][-1]
                shared = owner in fam_draft["shared_usage"] and owner != sec
                loc = None
                for pi, pn in enumerate(en_para_norm):
                    if lnorm and (lnorm in pn or pn in lnorm):
                        loc = pi
                        break
                # try line-level location inside a paragraph
                line_loc = None
                if loc is None and lnorm:
                    for pi, p in enumerate(en_paras):
                        for li, ln in enumerate(p):
                            if norm(ln) == lnorm or (lnorm in norm(ln)) or (norm(ln) in lnorm and len(norm(ln)) > 6):
                                line_loc = (pi, li)
                                break
                        if line_loc:
                            break
                status = "PARA" if loc is not None else ("LINE" if line_loc else "UNMATCHED")
                sec_out["layers"].append({
                    "comp_path": tl["path"], "owner": owner, "shared": shared,
                    "index": lay["index"], "name": lay["name"],
                    "en_text": nl(ltext), "font": lay["text"]["font"],
                    "fontSize": lay["text"]["fontSize"], "boxText": lay["text"]["boxText"],
                    "boxSize": lay["text"].get("boxSize"),
                    "match": status, "paragraph": loc, "line": line_loc,
                })
                flag = "SHARED " if shared else ""
                report.append(f"  [{status:9}] {flag}{'/'.join(tl['path'][1:] or ['.'])} L{lay['index']} "
                              f"'{lay['name'][:30]}' :: {norm(ltext)[:60]!r}")
            # unclaimed EN paragraphs
            claimed = {l["paragraph"] for l in sec_out["layers"] if l["paragraph"] is not None}
            claimed |= {l["line"][0] for l in sec_out["layers"] if l["line"]}
            for pi, p in enumerate(en_paras):
                if pi not in claimed:
                    report.append(f"  ?? EN paragraph {pi} unclaimed: {' / '.join(p)[:70]!r}")
            fam_draft["sections"][sec] = sec_out
        draft[family] = fam_draft

    with open(f"{WORK}/mapping_draft.json", "w", encoding="utf-8") as f:
        json.dump(draft, f, ensure_ascii=False, indent=1)
    with open(f"{WORK}/mapping_report.txt", "w", encoding="utf-8") as f:
        f.write("\n".join(report))
    print("\n".join(report[:5]))
    print(f"...\nreport lines: {len(report)}  -> {WORK}/mapping_report.txt")

    # summary
    n_layers = n_un = 0
    for fam in draft.values():
        for sec in fam["sections"].values():
            for l in sec["layers"]:
                n_layers += 1
                if l["match"] == "UNMATCHED":
                    n_un += 1
    print(f"text layers total: {n_layers}, unmatched: {n_un}")


if __name__ == "__main__":
    main()
