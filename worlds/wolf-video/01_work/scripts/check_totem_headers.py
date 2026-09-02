#!/usr/bin/env python3
"""Check the top-left header of every WL ENABLE video against the client's
Service Totem menu translations.

The header ("top left title") is the pillar word plus the service name, e.g.
EN "ENABLE / CO-VISITS" -> ES "POTENCIAR / VISITAS CONJUNTAS". Two client
documents carry that wording and they must agree:

  * the per-pillar copy deck   00_source/translations_wolf_enable/*.xlsx
  * the totem menu             00_source/translations_wolf_totem/
                               AMF_services_totem_translations.xlsx

The totem menu is the naming authority (Thomas, 2026-08-19): it is what the
physical totem's navigation shows, so a video header that disagrees with it
would contradict the menu the visitor just tapped. This script compares the two
and prints a per-language table; where they differ the totem wording wins and
the header needs an override.

Comparison is case- and whitespace-insensitive (headers are set in caps and
line-broken to fit the art, the totem is sentence case on one line).

Usage: check_totem_headers.py [LANG ...]        (default: all six)
"""
import json
import os
import re
import sys
import unicodedata

import openpyxl

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ROOT = os.path.dirname(WORK)
TOTEM = os.path.join(ROOT, "00_source", "translations_wolf_totem",
                     "AMF_services_totem_translations.xlsx")
SHEET = "WOLF - Service Totem Menu"
HDR_ROW = 2
LANGS = ["ES", "FR", "NL", "IT", "DE", "RU"]

SEC = "WL_AMF26_360Tree_HOME-ENABLE-"
CONNECT_SEC = "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"

# CONNECT ships its headers as overrides.json `seg` payloads, not through the
# copy deck (the deck carries the client's own wording, which is NOT the totem's
# - that is the whole defect). So the CONNECT check reads what will actually be
# RENDERED: the override, falling back to the deck. tool token -> totem Service
CONNECT_TOOLS = [
    ("API Feed", "HEADER_API Feed", "API Feed Integration"),
    ("Market Analyzer", "HEADER_Market analyzer", "Market Analyzer"),
    ("Range Analyzer", "HEADER_Range analyzer", "Range Analyzer"),
    ("Reco Tool", "HEADER_Reco Tool", "Recommendation Tool"),
    ("TecDoc", "HEADER_TecDoc", "TecDoc"),
]
# comp tool token -> the Service cell in the totem sheet
TOOLS = [
    ("TECH SUP+CONSULT_Co-Visits_1", "Co-Visits"),
    ("TECH SUP+CONSULT_Lubriscan Oil Analysis_1", "Lubriscan Oil Analysis"),
    ("TECH SUP+CONSULT_Technical Services_1", "Technical Services Inbox"),
    ("TRAINING_P&O Training_1", "Physical & Online Training"),
    ("TRAINING_PTA_1", "Wolf Expert Academy"),
]


def norm(s):
    """Fold case, accents-preserved, collapse whitespace and stray punctuation."""
    s = unicodedata.normalize("NFC", s or "")
    # the art line-breaks inside hyphenated compounds (LUBRISCAN- / OLIEANALYSE),
    # which is the same word as the totem's "Lubriscan-olieanalyse"
    s = re.sub(r"-\s+", "-", s)
    s = s.replace("&", " and ").replace("’", "'")
    # \s is Unicode-aware here, so it also eats the NBSPs in the totem cells
    s = re.sub(r"\s+", " ", s)
    return s.strip(" .,:").casefold()


def load_totem():
    """(pillar_en, service_en) -> {lang: (pillar, service)}"""
    ws = openpyxl.load_workbook(TOTEM, data_only=True)[SHEET]
    cols = {}
    for i, c in enumerate(ws[HDR_ROW], start=1):
        m = re.match(r"(Pillar|Category|Service) \(([A-Z]{2})\)", str(c.value or ""))
        if m:
            cols[(m.group(1), m.group(2))] = i

    out, pillar_en = {}, None
    for r in range(HDR_ROW + 1, ws.max_row + 1):
        v = ws.cell(row=r, column=cols[("Pillar", "EN")]).value
        if v and str(v).strip():
            pillar_en = str(v).strip()
        svc_en = ws.cell(row=r, column=cols[("Service", "EN")]).value
        if not svc_en or not str(svc_en).strip():
            continue
        per = {}
        for lang in ["EN"] + LANGS:
            p = ws.cell(row=r, column=cols[("Pillar", lang)]).value
            s = ws.cell(row=r, column=cols[("Service", lang)]).value
            # pillar cell is only filled on the pillar's first row
            if not (p and str(p).strip()):
                for rr in range(r, HDR_ROW, -1):
                    pv = ws.cell(row=rr, column=cols[("Pillar", lang)]).value
                    if pv and str(pv).strip():
                        p = pv
                        break
            per[lang] = (str(p or "").strip(), str(s or "").strip())
        out[(pillar_en, str(svc_en).strip())] = per
    return out


def seg_text(payload):
    """Resolve an overrides.json header payload to the text that will render."""
    if payload is None:
        return None
    if isinstance(payload, str):
        return payload
    if isinstance(payload, dict):
        if "seg" in payload:
            return "".join(t for _letter, t in payload["seg"])
        for k in ("text", "newText"):
            if k in payload:
                return payload[k]
    return None


def check_connect(langs, totem):
    """Assert every CONNECT header that will RENDER matches the totem menu."""
    ov = json.load(open(f"{WORK}/overrides.json", encoding="utf-8"))
    by_service = {norm(k[1]): v for k, v in totem.items()}
    # {tool_prefix: {lang: text}} - one header precomp serves every comp of a tool,
    # in a Light and a Dark variant, so collect both and require them to agree
    found = {}
    for key, payload in ov.items():
        if key.startswith("_") or "|" not in key:
            continue
        parts = key.split("|")
        if len(parts) < 2 or not parts[1].startswith("HEADER_"):
            continue
        if not parts[0].startswith(CONNECT_SEC):
            continue
        for _tool, prefix, _svc in CONNECT_TOOLS:
            if parts[1].startswith(prefix + "_"):
                found.setdefault(prefix, {}).setdefault(parts[1], {})
                for lang in langs:
                    t = seg_text(payload.get(lang)) if isinstance(payload, dict) else None
                    found[prefix][parts[1]][lang] = t

    bad = 0
    for lang in langs:
        print(f"\n=== {lang} (CONNECT) ===")
        for _tool, prefix, service_en in CONNECT_TOOLS:
            ref = by_service.get(norm(service_en))
            if ref is None:
                print(f"  ?? {service_en}: not in totem sheet")
                bad += 1
                continue
            pillar, service = ref[lang]
            want = norm(f"{pillar} {service}")
            variants = found.get(prefix)
            if not variants:
                print(f"  XX {service_en:22s} NO override authored - would ship EN")
                bad += 1
                continue
            for vname in sorted(variants):
                got_raw = variants[vname].get(lang)
                if not got_raw:
                    print(f"  XX {service_en:22s} [{vname}] no {lang} payload - would ship EN")
                    bad += 1
                    continue
                # A hyphen the ART adds at a line break ("Markt-" / "analyse")
                # is hyphenation, not wording: the totem word has no hyphen,
                # so also try the reading that drops hyphen+break entirely.
                dehyph = norm(re.sub('-\\s*[\\r\\n\\x03]\\s*', '', got_raw))
                if norm(got_raw) == want or dehyph == want:
                    print(f"  ok {service_en:22s} [{vname[-9:]:9s}] {got_raw!r}")
                else:
                    bad += 1
                    print(f"  XX {service_en:22s} [{vname}]")
                    print(f"        will render: {got_raw!r}")
                    print(f"        totem      : {pillar + chr(10) + service!r}")
    return bad


def main():
    # Windows defaults stdout to cp1252, which cannot encode Cyrillic - without
    # this the RU pass dies with UnicodeEncodeError halfway through the report.
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    argv = [a for a in sys.argv[1:] if not a.startswith("-")]
    connect = "--connect" in sys.argv
    langs = argv or LANGS
    if connect:
        totem = load_totem()
        bad = check_connect(langs, totem)
        print(f"\n{chr(10) if False else ''}" + ("MISMATCHES: " + str(bad) if bad else "all CONNECT headers match the totem menu"))
        return 1 if bad else 0
    master = json.load(open(f"{WORK}/translations_master.json", encoding="utf-8"))["WL_ENABLE"]
    totem = load_totem()
    # key through norm(): the totem cells are peppered with non-breaking spaces
    # ("Lubriscan\xa0Oil Analysis \xa0"), so a plain .strip() will not match.
    by_service = {norm(k[1]): v for k, v in totem.items()}

    bad = 0
    for lang in langs:
        print(f"\n=== {lang} ===")
        for comp_tail, service_en in TOOLS:
            sec = master.get(SEC + comp_tail)
            if not sec or not sec["blocks"]:
                print(f"  ?? {service_en}: no header block in master")
                bad += 1
                continue
            hdr = sec["blocks"][0].get(lang) or ""
            ref = by_service.get(norm(service_en))
            if ref is None:
                print(f"  ?? {service_en}: not in totem sheet")
                bad += 1
                continue
            pillar, service = ref[lang]
            want = norm(f"{pillar} {service}")
            got = norm(hdr)
            if got == want:
                print(f"  ok  {service_en:26s} {hdr!r}")
            else:
                bad += 1
                print(f"  XX  {service_en:26s}")
                print(f"        deck : {hdr!r}")
                print(f"        totem: {pillar + chr(10) + service!r}")
    print(f"\n{'MISMATCHES: ' + str(bad) if bad else 'all headers match the totem menu'}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
