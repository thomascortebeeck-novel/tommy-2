#!/usr/bin/env python3
"""Merge the authored ES payloads for WL ENABLE into overrides.json.

Every PENDING unit already HAS its Spanish text (from the client xlsx); what the
job cannot infer is which spans carry the EN emphasis. So this file records, per
unit, only the emphasis decision: a base style letter plus the Spanish phrases
that take a different letter. Letters are the unit's distinct EN styles in order
of appearance (pending_worksheet.py prints the alphabet per unit).

The Spanish text itself is NOT retyped here - it is read back from
jobs/PENDING_ES_WLENABLE.txt and the assembled seg is asserted to reconstruct it
character for character. A phrase that cannot be located, or a seg that does not
rebuild the target exactly, is a hard error rather than a silently mangled line.
Two units are UNPLACED (a two-column language list that AE splits across layers),
so those carry explicit text.

Emphasis is mapped semantically, not positionally: EN bolds "alongside", ES bolds
"acompana". Where Spanish word order differs the emphasis follows the meaning -
e.g. Technical Services_2 EN bolds trailing "DIRECTLY", ES bolds leading
"DIRECTAMENTE".

Usage: author_es_enable.py [--dry]
"""
import ast
import json
import os
import re
import sys

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PEND = f"{WORK}/jobs/PENDING_ES_WLENABLE.txt"
OVR = f"{WORK}/overrides.json"

C = "WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_"
T = "WL_AMF26_360Tree_HOME-ENABLE-TRAINING_"

SPEC = {}


def u(comp, owner, layer, base, *parts, text=None):
    SPEC[f"{comp}|{owner}|{layer}"] = {"base": base, "parts": list(parts), "text": text}


def s(comp, layer, base, *parts, text=None):
    """Unit whose owner layer lives in the section comp itself."""
    u(comp, comp, layer, base, *parts, text=text)


# ---------------- Co-Visits ----------------
x = C + "Co-Visits_1"
s(x, "L9", "A", ("B", "acompaña"))
s(x, "L10", "A", ("B", "Refuerza las relaciones\ncomerciales"), ("B", "crecimiento\nde tu negocio"))

x = C + "Co-Visits_2"
s(x, "L4", "B", ("A", "PLANIFICA LAS VISITAS"))
s(x, "L6", "A", ("B", "los clientes\nprioritarios y la frecuencia\nde las visitas"))
s(x, "L7", "A", ("B", "acompañan\na tu equipo de ventas"))

x = C + "Co-Visits_3"
s(x, "L6", "B", ("A", "Tu equipo aprende"), ("A", "gana\nconfianza"))
s(x, "L7", "B", ("A", "Nuestros especialistas"))

x = C + "Co-Visits_4"
s(x, "L4", "A", ("B", "más confianza"))
s(x, "L8", "A", ("B", "LOS PRODUCTOS Y LA MARCA"))

x = C + "Co-Visits_5"
s(x, "L4", "A", ("B", "solución\ncompleta"))
s(x, "L5", "A", ("B", "identificar"), ("B", "ofrecer"))
s(x, "L8", "A", ("C", "SOLUCIONES COMPLETAS"))

x = C + "Co-Visits_6"
o = "CoVisits_Benefits_EN"
u(x, o, "L5", "A", ("B", "experto\na tu lado"))
u(x, o, "L11", "B", ("A", "Refuerza"))
u(x, o, "L14", "B", ("A", "Acelera"))
u(x, o, "L17", "B", ("A", "Vende soluciones completas,"))

# ---------------- Lubriscan Oil Analysis ----------------
x = C + "Lubriscan Oil Analysis_1"
s(x, "L8", "A", ("B", "antes de que provoquen una avería."))
s(x, "L12", "A", ("B", "EN 24-48 HORAS."))
s(x, "L37", "A")

x = C + "Lubriscan Oil Analysis_2"
s(x, "L4", "B", ("A", "ANÁLISIS COMPLETO"))
s(x, "L6", "B", ("A", "Wolf LubriScan permite analizar"))
s(x, "L7", "B", ("A", "Diseñado"))

x = C + "Lubriscan Oil Analysis_3"
s(x, "L4", "A", ("B", "recomendaciones\nprácticas"), ("B", "intervalos de cambio"))
s(x, "L5", "B", ("A", "Detecta"), ("A", "antes de que provoquen averías."))
s(x, "L8", "A", ("B", "MANTENIMIENTO PROACTIVO"))

x = C + "Lubriscan Oil Analysis_4"
s(x, "L5", "A", ("B", "LABORATORIO INDEPENDIENTE"))
s(x, "L6", "A", ("B", "Resultados rápidos"), ("B", "recomendaciones prácticas"))
s(x, "L7", "A", ("B", "POLARIS Laboratories®"))

x = C + "Lubriscan Oil Analysis_5"
o = "Lubriscan_Benefits_EN"
u(x, o, "L5", "B", ("A", "Reduce"), ("A", "prolonga"))
u(x, o, "L8", "B", ("A", "Amplía los intervalos de cambio\nde lubricante"))
u(x, o, "L12", "A", ("B", "datos reales"))
u(x, o, "L15", "A", ("B", "el valor,\nno en el precio"))
u(x, o, "L19", "A", ("B", "las relaciones con los\nclientes"))

# ---------------- Technical Services ----------------
x = C + "Technical Services_1"
s(x, "L8", "A", ("B", "directamente"), ("B", "especialistas en lubricación."))
s(x, "L9", "A", ("B", "un plazo de 48 horas."))
s(x, "L10", "B", ("A", "Reduce"), ("A", "protege"))
s(x, "L12", "A", ("B", "EN 48 HORAS"))
s(x, "L13", "A")

x = C + "Technical Services_2"
s(x, "L4", "A", ("B", "recomendaciones\nde producto"),
   ("B", "asesoramiento técnico\nespecializado."))
s(x, "L7", "A", ("B", "DIRECTAMENTE"))

x = C + "Technical Services_3"
s(x, "L5", "B", ("A", "Una respuesta rápida"), ("A", "oportunidad\ncomercial."))
# UNPLACED: AE splits the four languages across two column layers, so build_jobs
# can derive no target text. Supplied explicitly, matching the EN column split
# (L13 = column 1 "English/Dutch", L12 = column 2 "French/German").
s(x, "L12", "A", text="FRANCÉS\nALEMÁN")
s(x, "L13", "A", text="INGLÉS\nNEERLANDÉS")

x = C + "Technical Services_4"
s(x, "L7", "A", ("B", "RECOMENDACIONES"))
s(x, "L9", "A", ("B", "un seguimiento\neficaz"))
s(x, "L10", "A", ("B", "registradas y documentadas\nde forma individual"))

x = C + "Technical Services_5"
o = "Tech Support_Benefits_EN"
u(x, o, "L5", "B", ("A", "El respaldo del fabricante"))
u(x, o, "L8", "B", ("A", "Respuestas validadas"))
u(x, o, "L11", "A", ("B", "confianza"))
u(x, o, "L14", "B", ("A", "Consolida"), ("A", "socio técnico de confianza"))
u(x, o, "L17", "A", ("B", "información de valor"), ("B", "mejorar"))

# ---------------- P&O Training ----------------
x = T + "P&O Training_1"
s(x, "L9", "B", ("A", "Cubre las carencias\nde conocimiento"))
s(x, "L10", "A", ("B", "más confianza al asesorar"))
s(x, "L11", "B", ("A", "Transmite el conocimiento"), ("A", "formación de formadores"))

x = T + "P&O Training_2"
s(x, "L4", "B", ("A", "Programas flexibles y modulares"))
s(x, "L5", "B", ("A", "Formación presencial o webinarios\nen directo"))
s(x, "L8", "B", ("A", "FLEXIBLES"))

x = T + "P&O Training_3"
s(x, "L5", "B", ("A", "Formación en el idioma de tu equipo,"))
s(x, "L8", "A", ("B", "LAS NECESIDADES\nDE TU MERCADO"))

x = T + "P&O Training_4"
s(x, "L4", "B", ("A", "Comparte los conocimientos técnicos"), ("A", "entre tus delegaciones"))
# UNPLACED: the client EN reads "to transfer knowledge internall." - the typo
# defeats block alignment, so the target is supplied from the ES block. FLAG.
s(x, "L5", "B", ("A", "Forma a las personas clave\nde tu equipo"),
   text="Forma a las personas clave\nde tu equipo para que transmitan\ninternamente los conocimientos.")

x = T + "P&O Training_5"
o = "P&O Training_Benefits_EN"
u(x, o, "L5", "A", ("B", "resolver\nconsultas"))
u(x, o, "L8", "B", ("A", "Agiliza la incorporación"), ("A", "intercambio de conocimientos"))
u(x, o, "L11", "A", ("B", "optimizar la combinación de\nproductos que venden"))
u(x, o, "L14", "B", ("A", "Reduce"))
u(x, o, "L17", "B", ("A", "Mantén el conocimiento\nen tu equipo,"))

# ---------------- PTA (Wolf Expert Academy) ----------------
x = T + "PTA_1"
s(x, "L8", "B", ("A", "Ofrece a tus equipos\nformación en línea"),
   ("A", "sin\ninterferir en su actividad diaria"))
s(x, "L9", "A", ("B", "Agiliza"), ("B", "el nivel de\nconocimientos"))

x = T + "PTA_2"
s(x, "L4", "B", ("A", "Disponible en cualquier momento\ny lugar"))
s(x, "L5", "B", ("A", "Los módulos en la nube"))

x = T + "PTA_3"
s(x, "L4", "B", ("A", "Disponible en varios idiomas\ny actualizada periódicamente"))
s(x, "L5", "A", ("B", "cursos breves y\nespecíficos"),
   ("B", "el ordenador,\nla tablet"), ("B", "el móvil."))

x = T + "PTA_4"
s(x, "L4", "A", ("B", "minimizar el impacto\nde la rotación de personal"),
   ("B", "el nivel de conocimientos\ntécnicos y sobre los productos"))
s(x, "L5", "A", ("B", "la misma\nexperiencia de aprendizaje"))
s(x, "L8", "A", ("B", "CON\nTU EQUIPO"))

x = T + "PTA_5"
o = "Product Training Academy_Benefits_EN"
u(x, o, "L5", "A", ("B", "módulos de aprendizaje\nconcisos y específicos"))
# UNPLACED: the client EN reads "Learn anywhere, antime," - the typo defeats
# block alignment, so the target is supplied from the ES block. FLAG.
u(x, o, "L8", "A", ("B", "desde cualquier dispositivo"),
  text="Aprende en cualquier momento\ny lugar, desde cualquier dispositivo")
u(x, o, "L11", "B", ("A", "Incorpora"), ("A", "en días"))
u(x, o, "L14", "A", ("B", "las últimas novedades\nde productos y del sector"))
u(x, o, "L17", "B", ("A", "Mantén el conocimiento experto"))

# ---------------- outros (identical across all five tools) ----------------
for _outro in (C + "Co-Visits_7", C + "Lubriscan Oil Analysis_6",
               C + "Technical Services_6", T + "P&O Training_6", T + "PTA_6"):
    s(_outro, "L4", "A", ("B", "MENÚ PRINCIPAL"))
    s(_outro, "L5", "A", ("B", "AQUÍ"))


def load_targets():
    """ukey -> Spanish target text, as computed by build_jobs (PENDING report)."""
    out = {}
    key = None
    for line in open(PEND, encoding="utf-8"):
        line = line.rstrip("\n")
        m = re.match(r"^(\S.*?): (?:needs seg/runs override|UNPLACED)", line)
        if m:
            key = m.group(1)
            continue
        m = re.match(r"^   ES: (.*)$", line)
        if m and key:
            out[key] = ast.literal_eval(m.group(1))
            key = None
    return out


def build_seg(ukey, target, spec):
    base, parts = spec["base"], spec["parts"]
    seg, cur = [], 0
    for letter, phrase in parts:
        i = target.find(phrase, cur)
        if i < 0:
            raise SystemExit(
                f"{ukey}: phrase not found after offset {cur}: {phrase!r}\n  in {target!r}")
        if i > cur:
            seg.append([base, target[cur:i]])
        seg.append([letter, phrase])
        cur = i + len(phrase)
    if cur < len(target):
        seg.append([base, target[cur:]])
    if not seg:
        seg = [[base, target]]
    rebuilt = "".join(c for _, c in seg)
    if rebuilt != target:
        raise SystemExit(
            f"{ukey}: seg does not rebuild target\n  got {rebuilt!r}\n  want {target!r}")
    return seg


def main():
    dry = "--dry" in sys.argv
    targets = load_targets()
    ovr = json.load(open(OVR, encoding="utf-8"))

    missing = [k for k in SPEC if k not in targets and SPEC[k]["text"] is None]
    if missing:
        raise SystemExit("no ES target for:\n  " + "\n  ".join(missing))
    unspecced = [k for k in targets if k not in SPEC]
    if unspecced:
        raise SystemExit(f"{len(unspecced)} PENDING units have no spec:\n  "
                         + "\n  ".join(unspecced))

    for ukey, spec in SPEC.items():
        target = spec["text"] if spec["text"] is not None else targets[ukey]
        entry = ovr.get(ukey) or {}
        entry["ES"] = {"seg": build_seg(ukey, target, spec)}
        ovr[ukey] = entry

    print(f"validated {len(SPEC)} ES units ({len(targets)} PENDING units covered)")
    if dry:
        print("--dry: overrides.json NOT written")
        return
    with open(OVR, "w", encoding="utf-8") as f:
        json.dump(ovr, f, ensure_ascii=False, indent=1)
    print(f"wrote {OVR}")


if __name__ == "__main__":
    main()
