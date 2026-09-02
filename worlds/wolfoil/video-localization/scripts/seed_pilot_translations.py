#!/usr/bin/env python3
"""Fill the regression workbook with the four approved pilots' copy.

This is the week's success test made reproducible: the same words that were
hand-placed into the projects for the delivered pilots, now entering through
the ordinary workbook route.  If the pipeline is genuinely generic, the videos
that come out the far end match the ones the client already approved.

Rows are matched on their English text, not on row id, so the fixture keeps
working when the workbook is regenerated.

Usage:  python scripts/seed_pilot_translations.py [workbook dir]
"""
import csv
import io
import os
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# english source -> {lang: translation}.  Markup and break marks exactly as a
# translator would return them.
PILOT = {
    "KEY BENEFITS": {
        "NL": "BELANGRIJKSTE VOORDELEN",
        "ES": "VENTAJAS CLAVE",
        "RU": "КЛЮЧЕВЫЕ ПРЕИМУЩЕСТВА",
    },
    "**WIDE SPECTRUM OF APPLICATIONS** ⏎ THE RANGE COVERS TRANSMISSIONS, "
    "BATTERY COOLING, BRAKES, AND WHEEL HUBS": {
        "NL": "**BREED SPECTRUM AAN TOEPASSINGEN** ⏎ HET GAMMA DEKT "
              "TRANSMISSIES, BATTERIJKOELING, REMMEN EN WIELNAVEN",
        "ES": "**AMPLIO ESPECTRO DE APLICACIONES** ⏎ LA GAMA CUBRE "
              "TRANSMISIONES, REFRIGERACIÓN DE BATERÍAS, FRENOS Y CUBOS DE RUEDA",
        "RU": "**ШИРОКИЙ СПЕКТР ПРИМЕНЕНИЯ** ⏎ ЛИНЕЙКА ВКЛЮЧАЕТ ТРАНСМИССИИ, "
              "ОХЛАЖДЕНИЕ БАТАРЕЙ, ТОРМОЗА И СТУПИЦЫ КОЛЁС",
    },
    # Product naming stays English in every market.  Included deliberately:
    # re-applying identical text still rebuilds the styling from scratch, so
    # any flaw in the run reconstruction shows up in QC.
    "**E-PULSE** ⏎ MULTI E-ATF FLUID": {
        "NL": "**E-PULSE** ⏎ MULTI E-ATF FLUID",
        "ES": "**E-PULSE** ⏎ MULTI E-ATF FLUID",
        "RU": "**E-PULSE** ⏎ MULTI E-ATF FLUID",
    },

    # ---- Wolf API Feed pilot (Dutch only) ----
    "API FEED ⏎ INTEGRATION": {"NL": "API FEED ⏎ INTEGRATIE"},
    "**No e-commerce conversion loss** to outdated content.": {
        "NL": "**Geen e-commerce conversieverlies** door verouderde content.",
    },
    "Keeps **customers** ⏎ on your **site.**": {
        "NL": "Houdt **klanten** ⏎ op uw **site.**",
    },
    "**Product and/ or vehicle-fit data** flowing straight into "
    "**your ERP and/ or webshop.**": {
        "NL": "**Product- en/of voertuigdata** stroomt rechtstreeks naar "
              "**uw ERP en/of webshop.**",
    },
    "CONNECT ⏎ **API FEED** ⏎ **INTEGRATION**": {
        "NL": "CONNECT ⏎ **API FEED** ⏎ **INTEGRATIE**",
    },
    "Main menu": {"NL": "Hoofdmenu"},
}


def main():
    wb = sys.argv[1] if len(sys.argv) > 1 else "workbooks-pilot"
    if not os.path.isabs(wb):
        wb = os.path.join(BASE, wb)
    for lang in ("NL", "ES", "RU"):
        path = os.path.join(wb, "%s.csv" % lang)
        if not os.path.exists(path):
            continue
        with io.open(path, encoding="utf-8-sig", newline="") as fh:
            rows = list(csv.DictReader(fh))
            cols = rows[0].keys() if rows else []
        col = "translation (%s)" % lang
        hits = 0
        for r in rows:
            t = PILOT.get(r["english"], {}).get(lang)
            if t:
                r[col] = t
                hits += 1
        with io.open(path, "w", encoding="utf-8-sig", newline="") as fh:
            w = csv.DictWriter(fh, fieldnames=list(cols), lineterminator="\r\n")
            w.writeheader()
            w.writerows(rows)
        want = sum(1 for v in PILOT.values() if lang in v)
        flag = "" if hits == want else "   <-- MISMATCH, check the English text"
        print("  %s: seeded %d of %d pilot rows%s" % (lang, hits, want, flag))


if __name__ == "__main__":
    main()
