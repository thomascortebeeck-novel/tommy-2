#!/usr/bin/env python3
"""Build per-language AE localization jobs for the COOLANT families.

Usage: build_jobs.py LANG FAMKEY   (e.g. build_jobs.py ES COOLANT)

Decision tree per text unit (layer or text-keyframe):
 1. KEEP list (product names, codes)          -> unit untouched
 2. overrides.json entry                      -> explicit text/runs
 3. auto alignment vs translations_master     -> whole-block / para / line-range
 4. otherwise                                 -> PENDING (reported, no edit)

Outputs 01_work/jobs/job_{LANG}_{FAMKEY}.json and PENDING_{LANG}_{FAMKEY}.txt
"""
import json
import os
import re
import sys

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # .../01_work
ROOT = os.path.dirname(WORK)  # repo root
BULLET_RE = re.compile(r"^\s*([-–—•·]|['’]-)\s*")

FAMILIES = {
    "COOLANT": {
        "master_key": "CH_COOLANT",
        "inv": f"{WORK}/ae_inv3_COOLANT.json",
        "sections": [f"EN_CH_COOLANT_{s}" for s in
                     ["0", "1-PURPOSE", "2", "3-COMPOSITION", "4", "5-COOLANT",
                      "6-ESSENTIALS", "7", "8", "9", "10-KEYBENEFITS", "11", "12",
                      "13", "14", "15-APPLICATION", "16", "17", "18", "19",
                      "20-TECHNICALITIES", "21"]],
        "source_project": f"{ROOT}/00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE folder/CH_AMF_2026_Product Display_Motion graphics_Coolant_Gear oil_IDLE.aep",
    },
    "LCCOOLANT": {
        "master_key": "CH_E-PULSE LC COOLANT",
        "inv": f"{WORK}/ae_inv3_EPULSE.json",
        "sections": [f"EN_CH_E-PULSE LC COOLANT_{s}" for s in
                     ["0", "1-PURPOSE", "2", "3", "4", "5", "6", "7", "8", "9",
                      "10-KEYBENEFITS", "11", "12", "13", "14-APPLICATION",
                      "15", "16", "17", "18", "19-TECHNICALITIES", "20"]],
        "source_project": f"{ROOT}/00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_e pulse folder/CH_AMF_2026_Product Display_Motion graphics_e pulse.aep",
    },
    # Wolf brand (WL) — Service Token: CONNECT. One project, 5 tools, 31 comps.
    # Comps are NOT prefixed EN_; localized comps get "{LANG}_" prepended.
    # Outro segments (API Feed_6, Market Analyzer_6, Range Analyzer_7,
    # Reco Tool_5, TecDoc_7) have no translation rows -> excluded from sections
    # (still rendered as-is if delivery requires them).
    "WLCONNECT": {
        "master_key": "WL_CONNECT",
        "inv": f"{WORK}/ae_inv3_WLCONNECT.json",
        "sections": (
            [f"WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_{n}" for n in range(1, 6)] +
            [f"WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Market Analyzer_{n}" for n in range(1, 6)] +
            [f"WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Range Analyzer_{n}" for n in range(1, 7)] +
            [f"WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Reco Tool_{n}" for n in range(1, 5)] +
            [f"WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_TecDoc_{n}" for n in range(1, 7)] +
            # outros: delivered in EN _Export, no xlsx rows — text via overrides only
            ["WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_API Feed_6",
             "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Market Analyzer_6",
             "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Range Analyzer_7",
             "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Reco Tool_5",
             "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_TecDoc_7"]),
        "source_project": f"{ROOT}/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/WL_AMF_2026_360 Tree_Connect pillar_WINFIX.aep",
    },
    # Wolf brand (WL) — Service Token: ENABLE (pillar 2). One project, 5 tools,
    # 31 comps, same 2160x3840@25 as CONNECT. Unlike CONNECT every comp has xlsx
    # rows, INCLUDING the "TAP HERE TO RETURN TO THE MAIN MENU" outro of each
    # tool — so there is no outro exception list here.
    # NB the tool token in the comp name is not the _Export folder name:
    #   Technical Services   -> ENABLE_TECH SUP+CONS_Technical Services Inbox
    #   P&O Training         -> ENABLE_TRAINING_Physical+Online Training
    #   PTA                  -> ENABLE_TRAINING_Product Training Academy
    "WLENABLE": {
        "master_key": "WL_ENABLE",
        "inv": f"{WORK}/ae_inv3_WLENABLE.json",
        "sections": (
            [f"WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_{n}" for n in range(1, 8)] +
            [f"WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_{n}" for n in range(1, 7)] +
            [f"WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_{n}" for n in range(1, 7)] +
            [f"WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_{n}" for n in range(1, 7)] +
            [f"WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_{n}" for n in range(1, 7)]),
        "source_project": f"{ROOT}/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/WL_AMF_2026_360 Tree_Enable pillar.aep",
    },
}

KEEP = {
    "coolant evo ll -36°c", "e-pulse lc coolant", "e-pulse",
    "g11", "g12", "g12+", "g12++", "g13", "g12 evo",
    "oat", "oat*", "psi-oat**", "psi-oat",
}


def nl(s):
    return (s or "").replace("\r\n", "\n").replace("\r", "\n").replace("\x03", "\n")


def norm(s):
    s = nl(s)
    s = re.sub(r"\s+", " ", s).strip().casefold()
    s = (s.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
          .replace("—", "-").replace("–", "-"))
    return s.rstrip(".").rstrip()


def unit_lines(s):
    """Unit text as normalized lines, trailing empties dropped."""
    lines = [norm(ln) for ln in nl(s).split("\n")]
    while lines and not lines[-1]:
        lines.pop()
    while lines and not lines[0]:
        lines.pop(0)
    return lines


def clean_target(s):
    """Strip design-bullet markers and tidy whitespace, keep translator breaks."""
    lines = [BULLET_RE.sub("", ln).rstrip() for ln in nl(s).split("\n")]
    out = "\n".join(lines)
    out = re.sub(r"\n{3,}", "\n\n", out).strip("\n").strip()
    return out


def paragraphs(s):
    parts = re.split(r"\n\s*\n", nl(s))
    out = []
    for p in parts:
        lines = [BULLET_RE.sub("", ln).strip() for ln in p.split("\n")]
        lines = [ln for ln in lines if ln]
        if lines:
            out.append(lines)
    return out


def _recurse(inv, comp, seen, out, by_id, by_name):
    for lay in comp["layers"]:
        if not lay["enabled"] or lay.get("isGuide"):
            continue
        if lay["type"] == "text" and lay.get("text"):
            t = lay["text"]
            if t.get("numKeys", 0) > 0 and t.get("textKeys"):
                for k in t["textKeys"]:
                    key = (comp["id"], lay["index"], k["i"])
                    if key in seen or not (k["text"] or "").strip():
                        continue
                    seen.add(key)
                    out.append({"compId": comp["id"], "comp": comp["name"],
                                "layerIndex": lay["index"], "layerName": lay["name"],
                                "keyIndex": k["i"], "text": k["text"],
                                "runs": k["styleRuns"], "fontSize": k["fontSize"],
                                "boxText": t["boxText"], "boxSize": t.get("boxSize"),
                                "just": t.get("justification")})
            else:
                key = (comp["id"], lay["index"], None)
                if key in seen or not (t.get("text") or "").strip():
                    continue
                seen.add(key)
                out.append({"compId": comp["id"], "comp": comp["name"],
                            "layerIndex": lay["index"], "layerName": lay["name"],
                            "keyIndex": None, "text": t["text"],
                            "runs": t["styleRuns"], "fontSize": t["fontSize"],
                            "boxText": t["boxText"], "boxSize": t.get("boxSize"),
                            "just": t.get("justification")})
        elif lay["type"] == "precomp":
            sub_id = lay.get("sourceCompId")
            sub = by_id.get(sub_id) if sub_id else by_name.get(lay["sourceComp"])
            if sub is not None:
                _recurse(inv, sub, seen, out, by_id, by_name)


def runs_align_to_lines(text, runs):
    """True if every internal run boundary sits at a line boundary of text."""
    if not runs or len(runs) == 1:
        return True
    raw = text  # AE raw text with \r or \x03
    line_bounds = {0, len(raw)}
    for m in re.finditer(r"[\r\n\x03]", raw):
        line_bounds.add(m.start())
        line_bounds.add(m.end())
    for r in runs[:-1]:
        e = r["e"]
        # allow boundary at e or skipping adjacent whitespace
        ok = False
        for b in line_bounds:
            if abs(b - e) <= 1:
                ok = True
                break
        if not ok:
            return False
    return True


def style_of_line(text, runs, line_start):
    for r in runs:
        if r["s"] <= line_start < r["e"]:
            return r
    return runs[-1] if runs else None


def style_key(r):
    col = r.get("color")
    colk = tuple(round(c, 3) for c in col) if col else None
    return (r["font"], r["size"], r.get("leading"), colk)


def distinct_styles(unit):
    """Distinct (font,size,leading,color) styles in order of first appearance."""
    out = []
    for r in (unit["runs"] or []):
        k = style_key(r)
        if k not in [style_key(x) for x in out]:
            out.append(r)
    return out


def run_from_style(st, s, e):
    return {"s": s, "e": e, "font": st["font"], "size": st["size"],
            "leading": st.get("leading"), "color": st.get("color")}


def seg_to_text_runs(unit, seg):
    """Override 'seg' form -> (text, runs). Style letters A,B,C... map to the
    unit's distinct EN styles (font+size+leading+color) in order of appearance."""
    distinct = distinct_styles(unit)
    letters = {chr(65 + i): st for i, st in enumerate(distinct)}
    text = ""
    runs = []
    for letter, chunk in seg:
        st = letters[letter]
        runs.append(run_from_style(st, len(text), len(text) + len(chunk)))
        text += chunk
    merged = []
    for r in runs:
        if merged and style_key(merged[-1]) == style_key(r):
            merged[-1]["e"] = r["e"]
        else:
            merged.append(dict(r))
    return text, merged


def find_line_window(en_paras, unit_norm_lines):
    """Locate the unit's lines as a contiguous window in one EN paragraph.
    Returns (para_idx, start_line, end_line) or None."""
    if not unit_norm_lines:
        return None
    joined_unit = " ".join(unit_norm_lines)
    for pi, p in enumerate(en_paras):
        pl = [norm(x) for x in p]
        nwin = len(unit_norm_lines)
        # try same-length windows first, then any window with equal joined text
        for wlen in range(1, len(pl) + 1):
            for st in range(0, len(pl) - wlen + 1):
                joined = " ".join(pl[st:st + wlen])
                if joined == joined_unit:
                    return (pi, st, st + wlen)
    return None


def build_runs_for_new_text(unit, new_text, en_line_styles=None):
    """Compute run list for new_text.

    Single-style units: identity. Multi-style units aligned per line AND same
    line count: carry line styles over. Else return None (needs override)."""
    runs = unit["runs"] or []
    if len(distinct_styles(unit)) <= 1:
        if runs:
            return [run_from_style(runs[0], 0, len(new_text))]
        return [{"s": 0, "e": len(new_text), "font": unit.get("font"),
                 "size": unit.get("fontSize"), "leading": None, "color": None}]
    raw = unit["text"]
    if not runs_align_to_lines(raw, runs):
        return None
    en_lines = nl(raw).split("\n")
    new_lines = new_text.split("\n")
    if len(en_lines) != len(new_lines):
        return None
    # style per EN line -> same index new line
    out = []
    pos_en = 0
    pos_new = 0
    for i, (el, nlin) in enumerate(zip(en_lines, new_lines)):
        st = style_of_line(raw, runs, pos_en)
        out.append(run_from_style(st, pos_new, pos_new + len(nlin)))
        pos_en += len(el) + 1
        pos_new += len(nlin) + 1
    return out


def main():
    # Windows defaults stdout to cp1252: any accented or Cyrillic string in a
    # progress line kills the run *after* the real work is done.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    lang, famkey = sys.argv[1], sys.argv[2]
    cfg = FAMILIES[famkey]
    # explicit utf-8: Windows defaults to cp1252 and these carry RU/accents
    master = json.load(open(f"{WORK}/translations_master.json", encoding="utf-8"))[cfg["master_key"]]
    inv = json.load(open(cfg["inv"], encoding="utf-8"))
    overrides = {}
    ov_path = f"{WORK}/overrides.json"
    if os.path.exists(ov_path):
        overrides = json.load(open(ov_path, encoding="utf-8"))
    fit_overrides = overrides.get("_fit", {})
    anim_overrides = overrides.get("_anim", {})
    chip_overrides = overrides.get("_chip", {})
    banner_overrides = overrides.get("_banner", {})
    reflow_cfg = overrides.get("_reflow", [])

    by_id = {c["id"]: c for c in inv["comps"]}
    by_name = {}
    for c in inv["comps"]:
        by_name.setdefault(c["name"], c)

    edits = []
    pending = []
    kept = 0
    seen = set()  # global across sections: shared precomps handled at first encounter

    for sec in cfg["sections"]:
        sec_master = master.get(sec)
        if not sec_master:
            # outro/extra comps without xlsx rows: overrides-only section
            sec_master = {"blocks": []}
        en_full = "\n\n".join(b["en"] or "" for b in sec_master["blocks"])
        tr_full = "\n\n".join(b.get(lang) or "" for b in sec_master["blocks"])
        en_paras = paragraphs(en_full)
        tr_paras = paragraphs(tr_full)
        tr_clean = clean_target(tr_full)

        units = []
        comp = by_name.get(sec)
        if comp is None:
            pending.append(f"{sec}: comp not found in project")
            continue
        _recurse(inv, comp, seen, units, by_id, by_name)

        translatable = []
        for u in units:
            n = norm(u["text"])
            if n in KEEP:
                kept += 1
                continue
            if not re.search(r"[a-zа-я]", n):
                # pure numbers/symbols (counters, percentages, dates) — never
                # translated — UNLESS an explicit override exists: reviewers ask
                # for locale number formats (246,569,122 -> 246.569.122).
                _uk = f"{sec}|{u['comp']}|L{u['layerIndex']}" \
                    + (f"|K{u['keyIndex']}" if u.get("keyIndex") else "")
                _ov = overrides.get(_uk)
                if not (isinstance(_ov, dict) and (lang in _ov or "all" in _ov)):
                    kept += 1
                    continue
            translatable.append(u)

        # per-language KEY BENEFITS title anchor (for stripping title lines
        # out of body-layer slices)
        kb_sec = next((s for s in cfg["sections"] if s.endswith("-KEYBENEFITS")), None)
        title_anchor = None
        if kb_sec and master.get(kb_sec):
            title_anchor = norm("\n\n".join(b.get(lang) or "" for b in master[kb_sec]["blocks"]))

        def strip_title_lines(tlines):
            if not title_anchor:
                return tlines
            for k in range(1, len(tlines)):
                if norm(" ".join(tlines[:k])) == title_anchor:
                    return tlines[k:]
            return tlines

        def emit(u, ukey, new_text, runs, source):
            if runs is None:
                pending.append(f"{ukey}: needs seg/runs override ({source})\n"
                               f"   EN: {nl(u['text']).strip()!r}\n   {lang}: {new_text!r}\n"
                               f"   ENruns: {u['runs']}")
                return
            edit = {"compId": u["compId"], "comp": u["comp"],
                    "layerIndex": u["layerIndex"], "keyIndex": u["keyIndex"],
                    "newText": new_text, "runs": runs, "source": source}
            fk = f"{u['comp']}|L{u['layerIndex']}"
            if fk in fit_overrides:
                edit["fit"] = fit_overrides[fk]
            if fk in anim_overrides:
                edit["animFix"] = anim_overrides[fk]
            if fk in chip_overrides:
                edit["chipFit"] = chip_overrides[fk]
            if fk in banner_overrides:
                edit["bannerFit"] = banner_overrides[fk]
            edits.append(edit)

        for u in translatable:
            n = norm(u["text"])
            ukey = f"{sec}|{u['comp']}|L{u['layerIndex']}" + (f"|K{u['keyIndex']}" if u["keyIndex"] else "")
            tkey = f"{sec}|{u['comp']}|L{u['layerIndex']}|T:{n[:40]}"
            ov = overrides.get(ukey) or overrides.get(tkey) or {}
            ov_lang = ov.get(lang) or ov.get("all")
            if ov_lang:
                if ov_lang == "KEEP":
                    kept += 1
                    continue
                if isinstance(ov_lang, dict) and "seg" in ov_lang:
                    new_text, runs = seg_to_text_runs(u, ov_lang["seg"])
                else:
                    # override payloads are authored exactly — no bullet stripping
                    new_text = nl(ov_lang["text"]) if isinstance(ov_lang, dict) else nl(ov_lang)
                    runs = (ov_lang.get("runs") if isinstance(ov_lang, dict) else None) \
                        or build_runs_for_new_text(u, new_text)
                emit(u, ukey, new_text, runs, "override")
                continue

            # whole-block unit
            if len(translatable) == 1 or n == norm(en_full):
                new_text = tr_clean
                emit(u, ukey, new_text, build_runs_for_new_text(u, new_text), "block")
                continue

            # exact block match: unit text equals one xlsx block's EN (WL layout:
            # one row per on-screen element)
            hit = None
            for bi, b in enumerate(sec_master["blocks"]):
                if b.get("en") and b.get(lang) and norm(b["en"]) == n:
                    hit = (bi, b)
                    break
            if hit:
                bi, b = hit
                new_text = clean_target(b[lang])
                emit(u, ukey, new_text, build_runs_for_new_text(u, new_text), f"blockEq{bi}")
                continue

            # family-wide block equality (shared precomps first seen in a section
            # whose xlsx rows don't carry their copy, e.g. dark Main-menu button)
            ghit = None
            for osec, odata in master.items():
                for bi, b in enumerate(odata["blocks"]):
                    if b.get("en") and b.get(lang) and norm(b["en"]) == n:
                        ghit = (osec, bi, b)
                        break
                if ghit:
                    break
            if ghit:
                osec, bi, b = ghit
                new_text = clean_target(b[lang])
                emit(u, ukey, new_text, build_runs_for_new_text(u, new_text), f"gblockEq")
                continue

            ulines = unit_lines(u["text"])
            win = find_line_window(en_paras, ulines)
            placed = False
            if win and len(en_paras) == len(tr_paras):
                pi, st, we = win
                enp, trp = en_paras[pi], tr_paras[pi]
                whole_para = (st == 0 and we == len(enp))
                if whole_para:
                    tlines = strip_title_lines(list(trp)) if norm(" ".join(enp[:1])) != "key benefits" else list(trp)
                    new_text = "\n".join(tlines)
                    runs = build_runs_for_new_text(u, new_text)
                    emit(u, ukey, new_text, runs, f"para{pi}")
                    placed = True
                elif len(trp) == len(enp):
                    tlines = trp[st:we]
                    new_text = "\n".join(tlines)
                    runs = build_runs_for_new_text(u, new_text)
                    emit(u, ukey, new_text, runs, f"win{pi}.{st}-{we}")
                    placed = True
                else:
                    # partial window but line counts differ; handle the common
                    # 'body after title' case: window = lines[1:] with title first
                    if st >= 1 and we == len(enp) and norm(" ".join(enp[:st])) == "key benefits":
                        tlines = strip_title_lines(list(trp))
                        if len(tlines) < len(trp):
                            new_text = "\n".join(tlines)
                            runs = build_runs_for_new_text(u, new_text)
                            emit(u, ukey, new_text, runs, f"body{pi}")
                            placed = True
            if placed:
                continue

            # repeated 'key benefits' title layers in body sections
            if n == "key benefits" and title_anchor:
                new_text = re.sub(r"\s+", " ", title_anchor).upper()
                # use the translator's own casing from the block, not the norm
                kb_raw = clean_target("\n\n".join(b.get(lang) or "" for b in master[kb_sec]["blocks"]))
                new_text = re.sub(r"\s+", " ", kb_raw).strip()
                emit(u, ukey, new_text, build_runs_for_new_text(u, new_text), "kbtitle")
                continue

            # colon-split: two layers share one EN line 'AAA: bbb'
            if len(en_paras) == len(tr_paras):
                done = False
                for pi, p in enumerate(en_paras):
                    if len(tr_paras[pi]) != len(p):
                        continue
                    for li, line in enumerate(p):
                        if ":" not in line or ":" not in tr_paras[pi][li]:
                            continue
                        en_a, en_b = line.split(":", 1)
                        t_a, t_b = tr_paras[pi][li].split(":", 1)
                        if n == norm(en_a + ":"):
                            new_text = t_a.strip() + ":"
                            emit(u, ukey, new_text, build_runs_for_new_text(u, new_text), f"colonA{pi}.{li}")
                            done = True
                        elif n == norm(en_b):
                            new_text = t_b.strip()
                            emit(u, ukey, new_text, build_runs_for_new_text(u, new_text), f"colonB{pi}.{li}")
                            done = True
                        if done:
                            break
                    if done:
                        break
                if done:
                    continue

            # verbatim token in target -> keep untouched
            if n and n in norm(tr_full):
                kept += 1
                continue

            pending.append(f"{ukey}: UNPLACED\n   EN: {nl(u['text']).strip()[:120]!r}\n"
                           f"   ENruns: {u['runs']}\n   {lang} block: {tr_clean[:160]!r}")

    # auto same-size groups: text blocks that share an EN font size within a comp
    # play the same role (a bullet list, a set of cards), and Thomas wants them at
    # ONE size per frame. Fitting them individually is what makes one paragraph
    # look smaller than its neighbours. An explicit "group" in _fit always wins.
    autog = {}
    for e in edits:
        comp = by_name.get(e["comp"])
        if not comp:
            continue
        lay = next((l for l in comp["layers"] if l["index"] == e["layerIndex"]), None)
        t = lay.get("text") if lay else None
        if not isinstance(t, dict):
            continue
        autog.setdefault((e["comp"], t.get("fontSize")), []).append(e)
    n_auto = 0
    for (cname, size), grp in autog.items():
        if len(grp) < 2:
            continue
        gid = f"auto_{cname[-24:]}_{size}"
        for e in grp:
            f = dict(e.get("fit") or {})
            if "group" not in f:
                f["group"] = gid
                e["fit"] = f
                n_auto += 1
    print(f"auto same-size groups: {sum(1 for g in autog.values() if len(g) > 1)} "
          f"covering {n_auto} layers")

    # comp renames (CH comps carry EN_ prefix; WL comps get LANG_ prepended)
    renames = []
    for sec in cfg["sections"]:
        comp = by_name.get(sec)
        if comp:
            new_name = (sec.replace("EN_", f"{lang}_", 1) if sec.startswith("EN_")
                        else f"{lang}_{sec}")
            renames.append({"compId": comp["id"], "newName": new_name})

    # layer enable/disable fixes: the WL outros ship with Button_Main menu_EN
    # switched off, but the delivered EN reference videos show it — turn it back
    # on so the localized outros match the ground truth. Key: "<comp>|L<idx>".
    enables = []
    for ek, ev in overrides.get("_enable", {}).items():
        if ek.startswith("_"):
            continue          # "_note" and friends are documentation, not entries
        cname, lspec = ek.rsplit("|L", 1)
        comp = by_name.get(cname)
        if not comp:
            print(f"  _enable: comp not found: {cname}")
            continue
        enables.append({"compId": comp["id"], "layerIndex": int(lspec), "enabled": bool(ev)})

    # expression rewrites: the animated counters build their number INSIDE a
    # Source Text expression, so locale separators (246,569,122 -> 246.569.122)
    # are a find/replace on the EXPRESSION, keyed "<comp>|L<idx>" with
    # per-language [[find, replace], ...] lists.
    exprs = []
    for xk, xv in overrides.get("_expr", {}).items():
        if xk.startswith("_"):
            continue
        cname, lspec = xk.rsplit("|L", 1)
        comp = by_name.get(cname)
        if not comp:
            print(f"  _expr: comp not found: {cname}")
            continue
        sub = (xv.get(lang) or xv.get("all")) if isinstance(xv, dict) else None
        if sub:
            exprs.append({"compId": comp["id"], "layerIndex": int(lspec), "sub": sub})

    # explicit shape-rect fixes ("the cyan block should be equal width as the
    # ones below"): keyed "<comp>|L<idx>", per-language {setWidthPx|addWidthPx,
    # group?, anchor?} — comp px, applied to static or keyframed rects.
    shapes = []
    for sk, sv in overrides.get("_shape", {}).items():
        if sk.startswith("_"):
            continue
        cname, lspec = sk.rsplit("|L", 1)
        comp = by_name.get(cname)
        if not comp:
            print(f"  _shape: comp not found: {cname}")
            continue
        scfg = (sv.get(lang) or sv.get("all")) if isinstance(sv, dict) else None
        if scfg:
            d = {k: v for k, v in scfg.items() if not k.startswith("_")}
            d.update({"compId": comp["id"], "layerIndex": int(lspec)})
            shapes.append(d)

    # pill growth: cycling word chips whose rect width is keyframed to the EN
    # words (words = separate text layers). Keyed "<comp>|L<pillIdx>", payload
    # per-language or "all": {textLayers: [...], group?}.
    pills = []
    for pk, pv in overrides.get("_pill", {}).items():
        if pk.startswith("_"):
            continue
        cname, lspec = pk.rsplit("|L", 1)
        comp = by_name.get(cname)
        if not comp:
            print(f"  _pill: comp not found: {cname}")
            continue
        pcfg = (pv.get(lang) or pv.get("all")) if isinstance(pv, dict) else None
        if pcfg:
            d = {k: v for k, v in pcfg.items() if not k.startswith("_")}
            d.update({"compId": comp["id"], "layerIndex": int(lspec)})
            pills.append(d)

    # position bumps: layers that must MOVE per language (e.g. the RA_2/RA_3
    # counters shifted right past a longer translated label — safe because
    # their track matte is the static card, not a reveal wipe). Keyed
    # "<comp>|L<idx>", payload per-language or "all": {dx, dy?}.
    positions = []
    for qk, qv in overrides.get("_pos", {}).items():
        if qk.startswith("_"):
            continue
        cname, lspec = qk.rsplit("|L", 1)
        comp = by_name.get(cname)
        if not comp:
            print(f"  _pos: comp not found: {cname}")
            continue
        qcfg = (qv.get(lang) or qv.get("all")) if isinstance(qv, dict) else None
        if qcfg:
            d = {k: v for k, v in qcfg.items() if not k.startswith("_")}
            d.update({"compId": comp["id"], "layerIndex": int(lspec)})
            positions.append(d)

    # reflow groups (dependent layers shift down with their anchor's growth)
    reflows = []
    for rf in reflow_cfg:
        comp = by_name.get(rf["comp"])
        if not comp:
            continue
        deps = list(rf.get("dependentIndices", []))
        for lay in comp["layers"]:
            if lay["type"] == "precomp" and lay.get("sourceComp") in rf.get("dependents", []):
                deps.append(lay["index"])
            elif lay["name"] in rf.get("dependents", []):
                deps.append(lay["index"])
        if deps:
            reflows.append({"compId": comp["id"], "anchorIndex": rf["anchor"],
                            "dependents": sorted(set(deps)),
                            "allowUp": bool(rf.get("allowUp"))})

    job = {
        "lang": lang, "family": famkey,
        "sourceProject": cfg["source_project"],
        "fontMap": ({"Geogrotesque-Rg": "NotoSans-Regular", "Geogrotesque-Lt": "NotoSans-Light",
                     "Geogrotesque-Md": "NotoSans-Medium", "Geogrotesque-SmBd": "NotoSans-SemiBold",
                     "Geogrotesque-Bd": "NotoSans-Bold", "Geogrotesque-RgIt": "NotoSans-Italic",
                     "Geogrotesque-LtIt": "NotoSans-LightItalic", "Geogrotesque-MdIt": "NotoSans-MediumItalic",
                     "Geogrotesque-SmBdIt": "NotoSans-SemiBoldItalic", "Geogrotesque-BdIt": "NotoSans-BoldItalic",
                     # WL (Wolf) brand: Titillium has no Cyrillic (AndaleMono
                     # does — kept). The Cyrillic substitute is **Open Sans**:
                     # Thomas, 2026-08-20, "We have to use Open Sans for RU as
                     # font. All Wolf product & services are." So this is a
                     # brand rule, not a technical fallback — do not quietly
                     # swap it back to Noto Sans because Noto happens to be
                     # installed. Open Sans has no Thin, so Thin maps to Light,
                     # and Black maps to ExtraBold (its heaviest weight).
                     "Titillium-Thin": "OpenSans-Light", "Titillium-Light": "OpenSans-Light",
                     "Titillium-Regular": "OpenSans-Regular", "Titillium-Semibold": "OpenSans-SemiBold",
                     "Titillium-Bold": "OpenSans-Bold", "Titillium-Black": "OpenSans-ExtraBold"}
                    if lang == "RU" else {}),
        # WL ENABLE brief (Thomas, 2026-08-19): text must always fit inside the
        # transparent box around it, sit vertically centred in that box (equal
        # padding above and below), and stay as LARGE as possible - shrinking
        # only when re-breaking cannot make it fit. recenterY is therefore
        # job-wide here rather than per-layer; the jsx skips matte-revealed
        # layers, which must not be moved, and bisects the scale back up so the
        # result is the largest size that still fits.
        # matchEnHeight added 2026-08-21 (Thomas): with widening capped at the
        # card edge, a longer translation takes an extra LINE instead, growing
        # downward into the gap below and leaving the block closer to the bottom
        # edge than the top. He chose equal padding over text size for
        # everything rendered from DE onward, so the block is held to the EN
        # block's height and pays for it in scale, down to matchEnHeightMinScale.
        # IT was already delivered under the previous behaviour and is staying.
        "fit": ({"maxWidthFactor": 1.30, "minFontScale": 0.72, "sideMargin": 40,
                 "bottomMargin": 56, "allowGrowDown": 130, "recenterY": True,
                 "matchEnHeight": True, "matchEnHeightTol": 0.06,
                 "matchEnHeightMinScale": 0.70, "maxUpShift": 70}
                if famkey == "WLENABLE" else
                # CONNECT had NO recenterY, which is precisely Wolf's most
                # repeated layout note (2026-08-23): "text must always be
                # aligned to the middle of the checkmark icon", "Not all text is
                # aligned to the middle of the icons. Only the first one." A
                # block anchored at its top drifts downward off its icon as soon
                # as the translation takes an extra line - so it goes wrong on
                # exactly the longer bullets and not the short ones, which is
                # what they describe. The icon sits on the EN block's centre, so
                # matching the EN centre IS matching the icon.
                # No matchEnHeight here on purpose: the vertical container now
                # derived from the EN box (ae_localize.jsx) is a truer bound, and
                # matchEnHeight buys equal padding by spending size everywhere -
                # against Wolf's "font size needs to increase as original".
                {"maxWidthFactor": 1.30, "minFontScale": 0.72, "sideMargin": 40,
                 "bottomMargin": 56, "allowGrowDown": 130,
                 "recenterY": True, "maxUpShift": 70}),
        "edits": edits, "renames": renames, "reflows": reflows,
        "enables": enables, "exprs": exprs, "shapes": shapes, "pills": pills,
        "positions": positions,
    }
    os.makedirs(f"{WORK}/jobs", exist_ok=True)
    jpath = f"{WORK}/jobs/job_{lang}_{famkey}.json"
    with open(jpath, "w", encoding="utf-8") as f:
        json.dump(job, f, ensure_ascii=False, indent=1)
    ppath = f"{WORK}/jobs/PENDING_{lang}_{famkey}.txt"
    with open(ppath, "w", encoding="utf-8") as f:
        f.write("\n".join(pending))
    print(f"edits: {len(edits)}  kept: {kept}  pending: {len(pending)}")
    print(f"job -> {jpath}")
    if pending:
        print(f"PENDING -> {ppath}")

    print("\n--- AUDIT: auto edits with >=2 distinct styles (check emphasis!) ---")
    for e in edits:
        if e["source"] == "override":
            continue
        styles = []
        for r in e["runs"]:
            k = (r["font"], round(r["size"]))
            if k not in styles:
                styles.append(k)
        if len(styles) >= 2:
            vis = " | ".join(
                f"{r['font'].split('-')[-1]}@{round(r['size'])}:'{e['newText'][r['s']:r['e']][:40]}'"
                for r in e["runs"])
            print(f"  {e['comp']} L{e['layerIndex']} ({e['source']}): {vis}")


if __name__ == "__main__":
    main()
