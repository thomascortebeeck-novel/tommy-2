#!/usr/bin/env python3
"""Merge the authored ES payloads for WL CONNECT into overrides.json.

Emphasis (seg letters) mirrors the EN Semibold/Regular/Light pattern onto the
semantically corresponding Spanish words. Tool-name headers (Market analyzer,
Range analyzer, Recommendation tool, TecDoc) stay EN per brand — KEEP for all
languages. API Feed header has a client-provided translation -> translated.

Editorial flags for Thomas (also in WL_CONNECT_PLAN.md):
 - TecDoc_3 L18 'Consistent standards are more than ever important.' is NOT in
   the xlsx -> own translation supplied.
 - Reco Tool_4 'Builds counter confidence and autonomy': xlsx EN row truncated,
   ES translation lacks 'autonomy' -> translator text used as-is.
"""
import json
import os

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P = "WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_"

E = {}


def seg(key, *chunks):
    E[key] = {"ES": {"seg": [list(c) for c in chunks]}}


def keep(key):
    E[key] = {"all": "KEEP"}


# ---------- API Feed ----------
s = P + "API Feed_1"
seg(f"{s}|HEADER_API Feed_Light_EN|L1", ("A", "Connect\n"), ("B", "Integración\nmediante API"))
seg(f"{s}|{s}|L8", ("A", "Evita perder ventas"), ("B", " debido a una información desactualizada."))
seg(f"{s}|{s}|L9", ("A", "Mantiene a "), ("B", "los clientes \n"), ("A", "en todo momento en "), ("B", "tu página web."))
seg(f"{s}|{s}|L10", ("A", "Los datos de productos y de compatibilidad con los vehículos "),
    ("B", "se integran directamente "), ("A", "en tu ERP o tienda web."))

s = P + "API Feed_2"
seg(f"{s}|HEADER_API Feed_Dark_EN|L1", ("A", "Connect\n"), ("B", "integración\nmediante API"))
seg(f"{s}|{s}|L7", ("A", "Puede "), ("B", "integrarse"), ("A", " tanto en el "), ("B", "back-end como en el front-end."))
keep(f"{s}|{s}|L10")  # JSON code sample — never translated
seg(f"{s}|{s}|L11", ("A", "Información proporcionada en "), ("B", "formato JSON."))
seg(f"{s}|{s}|L13", ("A", "Accede a: "), ("B", "Datos de productos y recomendaciones por vehículo."))

s = P + "API Feed_4"
seg(f"{s}|{s}|L5", ("A", "Integrada "))
seg(f"{s}|{s}|L6", ("A", "en los puntos donde "), ("B", "compran tus clientes"))
seg(f"{s}|{s}|L8", ("A", "Ya sea desde un dispositivo móvil, un ordenador o en el punto de venta físico, tus clientes recibirán siempre "),
    ("B", "la misma información precisa."))
seg(f"{s}|{s}|L11", ("A", "Integra la API en tu "), ("B", "tienda web, \n"), ("A", "en la "),
    ("B", "tablet TPV "), ("A", "de tu establecimiento o en ambos."))

s = P + "API Feed_5"
c = "API Feed_Benefits_EN"
seg(f"{s}|{c}|L6", ("A", "Datos en tiempo real, "), ("B", "sin información desactualizada"))
seg(f"{s}|{c}|L10", ("A", "Elimina la gestión manual"), ("B", " de los datos de los productos"))
seg(f"{s}|{c}|L14", ("A", "Mantiene a "), ("B", "tus clientes "), ("A", "en todo momento en "), ("B", "tu página web"))
seg(f"{s}|{c}|L18", ("A", "Impulsa los pedidos en tu tienda web "), ("B", "y "), ("A", "convierte más visitas en ventas"))
seg(f"{s}|{c}|L22", ("A", "Reduce "), ("B", "las reclamaciones y las devoluciones por elegir el aceite incorrecto"))

# ---------- Market Analyzer ----------
s = P + "Market Analyzer_1"
keep(f"{s}|HEADER_Market analyzer_Light_EN|L1")  # tool name stays EN
keep(f"{s}|{s}|L7")  # 'Source: Kline'
seg(f"{s}|{s}|L12", ("A", "Una visión cuantificada de"), ("B", " "), ("A", "más del"))

s = P + "Market Analyzer_2"
keep(f"{s}|HEADER_Market analyzer_Dark_EN|L1")
seg(f"{s}|{s}|L24", ("A", "país"))

s = P + "Market Analyzer_3"
seg(f"{s}|{s}|L4", ("A", "Descubre hacia dónde "), ("B", "evoluciona el mercado, "),
    ("A", "en qué segmentos tu oferta tiene una "), ("B", "presencia excesiva \no insuficiente"),
    ("A", " y dónde "), ("B", "están modificando la demanda las tendencias de crecimiento o descenso."))

s = P + "Market Analyzer_4"
seg(f"{s}|{s}|L4", ("A", "Disponible a través de un "), ("B", "panel interactivo"), ("A", " y "),
    ("B", "revisiones comerciales conjuntas,"), ("A", " con "), ("B", "informes personalizados por país"),
    ("A", " sobre los mercados prioritarios."))
seg(f"{s}|{s}|L15", ("A", "Identifica huecos de cuota de mercado "), ("B", "y "),
    ("A", "oportunidades de crecimiento "), ("B", "por segmento."))

s = P + "Market Analyzer_5"
c = "Market analyzer_Benefits_EN"
seg(f"{s}|{c}|L6", ("A", "Pasa de planificación por intuición "), ("B", "a planificación fundamentada en "), ("A", "datos"))
seg(f"{s}|{c}|L10", ("A", "Revisiones anuales del negocio más precisas, "), ("B", "apoyadas en una base de información común"))
seg(f"{s}|{c}|L14", ("A", "Identifica "), ("B", "segmentos poco atendidos "), ("A", "y "), ("B", "oportunidades de crecimiento"))
seg(f"{s}|{c}|L18", ("A", "Reduce el riesgo de invertir"), ("B", " en categorías "), ("A", "en declive "),
    ("B", "o "), ("A", "saturadas"))
seg(f"{s}|{c}|L22", ("A", "Acelera la incorporación "), ("B", "de los "), ("A", "nuevos responsables de ventas "),
    ("B", "y "), ("A", "directores de país"))

# ---------- Range Analyzer ----------
s = P + "Range Analyzer_1"
keep(f"{s}|HEADER_Range analyzer_Light_EN|L1")
seg(f"{s}|{s}|L5", ("A", "y dónde no"))
seg(f"{s}|{s}|L6", ("A", "Descubre dónde \nencaja tu gama \nen el parque \nde vehículos…"))
seg(f"{s}|{s}|L8", ("A", "Descubre los "), ("B", "vehículos nuevos "), ("A", "para los que deberías "),
    ("B", "incorporar existencias"))
seg(f"{s}|{s}|L9", ("A", "Detecta los "), ("B", "productos de baja rotación que están inmovilizando tu capital"))
seg(f"{s}|{s}|L10", ("A", "Identifica las "), ("B", "carencias que te están haciendo perder ventas"))

s = P + "Range Analyzer_2"
keep(f"{s}|HEADER_Range analyzer_Dark_EN|L1")
seg(f"{s}|{s}|L16", ("A", "Indica los vehículos antiguos "), ("B", "o "), ("A", "dónde falta cobertura."))
seg(f"{s}|{s}|L22", ("A", "Identifica los nuevos vehículos "), ("B", "de los "), ("A", "fabricantes."))
seg(f"{s}|{s}|L24", ("A", "Indica "), ("B", "cómo encaja "), ("A", "cada "), ("B", "lubricante "),
    ("A", "dentro del "), ("B", "parque automovilístico."))

s = P + "Range Analyzer_3"
seg(f"{s}|{s}|L7", ("A", "Comprueba con precisión "), ("B", "los "), ("A", "vehículos en circulación"),
    ("B", " y del "), ("A", "parque automovilístico emergente"),
    ("B", " con los que es compatible tu gama de productos."))
seg(f"{s}|{s}|L17", ("A", "Informe de cobertura "), ("B", "y "), ("A", "carencias "),
    ("B", "por OEM, segmento y mercado."))

s = P + "Range Analyzer_4"
seg(f"{s}|{s}|L4", ("A", "Menos referencias,"))
seg(f"{s}|{s}|L5", ("A", "más cobertura "))
seg(f"{s}|{s}|L7", ("A", "Menos referencias, mayor cobertura: "),
    ("B", "un inventario \nmás inteligente en el punto de venta."))
seg(f"{s}|{s}|L8", ("A", "Identifica los productos "), ("B", "que inmovilizan tu "), ("A", "capital "),
    ("B", "y las "), ("A", "referencias de mayor demanda "), ("B", "que necesitan una mayor disponibilidad."))

s = P + "Range Analyzer_5"
seg(f"{s}|{s}|L4", ("A", "Adelántate a la \n"), ("B", "competencia"))
seg(f"{s}|{s}|L5", ("A", "Haz un seguimiento de los nuevos vehículos "),
    ("B", "que se incorporan al parque automovilístico "),
    ("A", "y de los lubricantes que necesitas"), ("B", " para atenderlos."))

s = P + "Range Analyzer_6"
c = "Range analyzer_Benefits_EN"
seg(f"{s}|{c}|L6", ("A", "Recupera las ventas "), ("B", "que estás "), ("A", "perdiendo "),
    ("B", "por "), ("A", "carencias de tu oferta"))
seg(f"{s}|{c}|L10", ("A", "Libera capital "), ("B", "gracias a un inventario optimizado"))
seg(f"{s}|{c}|L14", ("A", "Revisa tu oferta "), ("B", "apoyándote en los datos del parque automovilístico"))
seg(f"{s}|{c}|L18", ("A", "Incrementa los ingresos por cliente mediante "), ("B", "mejora de la compra "),
    ("A", "y "), ("B", "venta cruzada"))
seg(f"{s}|{c}|L22", ("A", "Prepárate para los nuevos vehículos "), ("B", "antes que la competencia"))

# ---------- Reco Tool ----------
s = P + "Reco Tool_1"
keep(f"{s}|HEADER_Reco Tool_Light_EN|L1")
seg(f"{s}|{s}|L5", ("A", "siempre."))
seg(f"{s}|{s}|L6", ("A", "El producto adecuado para cada vehículo,"))
seg(f"{s}|{s}|L8", ("A", "Permite al "), ("B", "personal de tienda "), ("A", "asesorar a los clientes con "),
    ("B", "confianza"))
seg(f"{s}|{s}|L9", ("A", "Reduce"), ("B", " las devoluciones por elegir un aceite incorrecto"))
seg(f"{s}|{s}|L10", ("A", "Disponible"), ("B", " en nuestra página web"),
    ("A", " las 24 horas del día, los 7 días de la semana"))

s = P + "Reco Tool_2"
keep(f"{s}|HEADER_Reco Tool_Dark_EN|L1")
seg(f"{s}|{s}|L13", ("A", "segmentos"))
seg(f"{s}|{s}|L15", ("A", "cubre todos los"))
keep(f"{s}|{s}|L26")  # VIN sample
keep(f"{s}|{s}|L28")  # license plate sample
seg(f"{s}|{s}|L32", ("A", "matrícula"))
seg(f"{s}|{s}|L33", ("A", "número de bastidor"))
seg(f"{s}|{s}|L37", ("A", "El producto adecuado"))
seg(f"{s}|{s}|L38", ("A", "para cada vehículo, \n"), ("B", "en cuestión de segundos "))

s = P + "Reco Tool_3"
seg(f"{s}|{s}|L4", ("A", "Todo lo que el taller necesita para"))
seg(f"{s}|{s}|L5", ("A", "realizar el servicio"))

s = P + "Reco Tool_4"
c = "Reco Tool_Benefits_EN"
seg(f"{s}|{c}|L6", ("A", "Reduce las devoluciones por elegir un aceite incorrecto "), ("B", "y "),
    ("A", "el riesgo de reclamaciones en garantía"))
seg(f"{s}|{c}|L10", ("A", "Refuerza la "), ("B", "confianza"), ("A", " del personal de tienda"))
seg(f"{s}|{c}|L14", ("A", "Libera"), ("B", " al"), ("A", " equipo técnico"), ("B", " de las consultas rutinarias"))
seg(f"{s}|{c}|L18", ("A", "Preparado para dispositivos móviles, "), ("B", "ideal para "), ("A", "talleres "),
    ("B", "y para "), ("A", "equipos comerciales "), ("B", "durante las visitas a clientes"))

# ---------- TecDoc ----------
s = P + "TecDoc_1"
keep(f"{s}|HEADER_TecDoc_Light_EN|L1")
seg(f"{s}|{s}|L5", ("A", "Los datos de base \nde catalogación de productos \n"),
    ("B", "que hacen posible todo lo demás"))
seg(f"{s}|{s}|L6", ("A", "Los datos de TecDoc, disponibles mediante un paquete de datos bajo contrato con TecAlliance, "),
    ("B", "pueden integrarse en tu ERP, \ntu tienda web o cualquier otro sistema conectado."))

s = P + "TecDoc_2"
keep(f"{s}|HEADER_TecDoc_Dark_EN|L1")
seg(f"{s}|{s}|L5", ("A", "El "), ("B", "máximo reconocimiento a la calidad de los datos"),
    ("A", " otorgado por TecAlliance"))
seg(f"{s}|{s}|L7", ("A", "Premier Data Supplier de TecAlliance: "),
    ("B", "el máximo nivel de reconocimiento del sector, ganado registro a registro por la calidad, precisión y exhaustividad de los datos."))

s = P + "TecDoc_3"
seg(f"{s}|{s}|L8", ("A", "Elegir un producto incorrecto"),
    ("B", " puede ocasionar devoluciones, sustituciones, tiempos de inactividad y reclamaciones, con el consiguiente aumento de los costes."))
seg(f"{s}|{s}|L14", ("A", "Una información precisa sobre los productos facilita "),
    ("B", "una toma de decisiones más rápida "), ("A", "en el "), ("B", "punto de venta."))
seg(f"{s}|{s}|L18", ("A", "La digitalización acelera los procesos: "),
    ("B", "los datos cambian constantemente y se intercambian entre numerosos sistemas y organizaciones diferentes. \n"),
    ("A", "La coherencia de los estándares \nes más importante que nunca."))

s = P + "TecDoc_4"
seg(f"{s}|{s}|L4", ("A", "Dos modos de consulta"))
seg(f"{s}|{s}|L5", ("A", "para una misma fuente de datos"))
seg(f"{s}|{s}|L9", ("A", "Firma un contrato con TecAlliance"),
    ("B", " para acceder al paquete de datos con número de DS"),
    ("A", " e importar esa información a tu ERP o tienda web."))
seg(f"{s}|{s}|L18", ("A", "Una misma fuente de datos, \n"), ("B", "dos modos de consulta"))

s = P + "TecDoc_5"
seg(f"{s}|{s}|L8", ("A", "Además, "),
    ("B", "las fichas técnicas, las fichas de datos de seguridad y los documentos de homologación de los OEM "),
    ("A", "se vinculan automáticamente a los productos, con imágenes del envase disponibles \npor "),
    ("B", "número de referencia."))
seg(f"{s}|{s}|L9", ("A", "La tecnología IDP"), ("B", " (Instant Data Processing) permite "),
    ("A", "actualizar continuamente "),
    ("B", "las especificaciones de los productos y las correspondencias con los vehículos."))
seg(f"{s}|{s}|L11", ("A", "Completos, actualizados y"), ("B", " listos para usarse"))

s = P + "TecDoc_6"
c = "TecDoc_Benefits-2_EN"
seg(f"{s}|{c}|L6", ("A", "Reduce las devoluciones por elegir un aceite incorrecto "), ("B", "y "),
    ("A", "el riesgo de reclamaciones en garantía"))
seg(f"{s}|{c}|L10", ("A", "Integra la información en semanas, "), ("B", "no en trimestres"))
seg(f"{s}|{c}|L14", ("A", "Elimina la gestión manual"), ("B", " de los datos "), ("A", "de los productos"))
seg(f"{s}|{c}|L18", ("A", "Una única fuente de datos "), ("B", "para todos los servicios de Wolf"))
seg(f"{s}|{c}|L22", ("A", "Impulsa los pedidos en tu tienda web "), ("B", "y "),
    ("A", "convierte más visitas en ventas"))


def main():
    path = os.path.join(WORK, "overrides.json")
    ov = json.load(open(path, encoding="utf-8"))
    added = updated = 0
    for k, v in E.items():
        if k in ov:
            ov[k].update(v)
            updated += 1
        else:
            ov[k] = v
            added += 1
    with open(path, "w", encoding="utf-8") as f:
        json.dump(ov, f, ensure_ascii=False, indent=1)
    print({"added": added, "updated": updated, "total_authored": len(E)})


if __name__ == "__main__":
    main()
