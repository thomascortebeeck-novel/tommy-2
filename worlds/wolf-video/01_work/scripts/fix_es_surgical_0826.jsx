// ES CONNECT surgical feedback pass - four edits, nothing else touched.
//
// 1. Reco Tool_2 L33  "número de bastidor" -> "número VIN"   (Julissa's change,
//    never applied). The pill (L36) was widened +98.41 comp px FOR the longer
//    word, so it has to come back with the text or the shorter label sits in an
//    over-wide pill. Recomputed from the EN baseline the localize recorded,
//    not nudged by eye.
// 2. TecDoc_1 L5   restore the paragraph break before the bold run. The re-fit
//    left "PRODUCTOS QUE / HACEN POSIBLE TODO", stranding the bold run's first
//    word on the light line; EN and the delivered ES both start the bold run on
//    its own line.
// 3. TecDoc_3 L6   headline took a 4th line. EN reads 3 and so did delivered;
//    Julissa's own size rule is "increase ... IF the translation fits the same
//    number of lines", so an extra line is not the fix, it is the regression.
// 4. Reco Tool_3 L7  paragraph took a 3rd line, stranding "de datos". Shrink
//    until the two AUTHORED lines hold, and no further.
//
// Measurement rules learned the hard way on FR RA_1, both applied below:
//   * sourceRectAtTime on BOX text reports the box, not the ink, so it can
//     neither size text nor reveal a wrap. Ink is measured on a throwaway POINT
//     text layer carrying the same font and size.
//   * a wrap is detected by re-measuring in a box too wide to wrap and
//     comparing heights - never by looking at the width, which equals the box
//     width either way.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_es_surgical_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function doc(ly) {
        return ly.property("ADBE Text Properties").property("ADBE Text Document");
    }
    function rect(ly, t) { return ly.sourceRectAtTime(t, false); }

    // Ink width of `str` in SOURCE units, via a temporary point-text layer.
    // Point text has no box, so its sourceRect IS the ink.
    function inkWidth(comp, str, font, size) {
        var tmp = comp.layers.addText(str);
        try {
            var td = doc(tmp);
            var v = td.value;
            v.font = font; v.fontSize = size; v.text = str;
            td.setValue(v);
            var r = tmp.sourceRectAtTime(comp.time, false);
            return r.width;
        } finally { tmp.remove(); }
    }

    // Does this box-text layer wrap beyond its authored lines?
    // Widening the box removes every automatic wrap; if the height falls, the
    // narrow box was wrapping.
    function wraps(ly, t) {
        var td = doc(ly), v = td.value;
        var hNarrow = rect(ly, t).height;
        var bs = [v.boxTextSize[0], v.boxTextSize[1]];
        v.boxTextSize = [bs[0] * 3, bs[1] * 3];
        td.setValue(v);
        var hWide = rect(ly, t).height;
        v = td.value; v.boxTextSize = bs; td.setValue(v);
        return { wrapping: hNarrow > hWide + 6, hNarrow: hNarrow, hWide: hWide };
    }

    // Re-apply a two-style split after the text changed length. Offsets move
    // when the string does, so the runs are restated from the new string rather
    // than trusted to survive it.
    function setTwoRuns(ly, text, splitAt, fontA, fontB, size) {
        var td = doc(ly), v = td.value;
        v.text = text; td.setValue(v);
        v = td.value;
        var cr = v.characterRange(0, splitAt); cr.font = fontA; cr.fontSize = size;
        cr = v.characterRange(splitAt, text.length); cr.font = fontB; cr.fontSize = size;
        td.setValue(v);
    }

    try {
        var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("ES_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));
        app.beginUndoGroup("ES surgical feedback pass");

        // ================= 1. Reco Tool_2 L33 + pill L36 =================
        var c2 = findComp("CAT+DATA_Reco Tool_2");
        c2.time = 201 / 25;
        var l33 = c2.layer(33), td33 = doc(l33), v33 = td33.value;
        var OLD = "número de bastidor", NEW = "número VIN";
        if (v33.text !== OLD) throw new Error("RT_2 L33 is '" + v33.text + "', expected '" + OLD + "'");

        // comp px per source unit for this layer, from its box in both spaces
        var r33 = rect(l33, c2.time);
        var a33 = l33.sourcePointToComp([r33.left, r33.top]);
        var b33 = l33.sourcePointToComp([r33.left + r33.width, r33.top]);
        var k33 = Math.abs(b33[0] - a33[0]) / r33.width;
        var wOldSrc = inkWidth(c2, OLD, v33.font, v33.fontSize);
        var wNewSrc = inkWidth(c2, NEW, v33.font, v33.fontSize);
        var DELTA_OLD = 98.41;      // comp px the localize added to the pill for OLD
        // delta_new = ink_new - ink_en, and ink_en = ink_old - DELTA_OLD, so the
        // absolute ink widths cancel and only the SOURCE-space difference is needed
        var deltaNew = (wNewSrc - wOldSrc) * k33 + DELTA_OLD;
        if (deltaNew < 0) deltaNew = 0;
        log("RT_2 L33 ink src " + wOldSrc.toFixed(1) + " -> " + wNewSrc.toFixed(1) +
            "  k=" + k33.toFixed(4) + "  pill delta " + DELTA_OLD + " -> " + deltaNew.toFixed(2) + " comp px");

        v33.text = NEW; td33.setValue(v33);
        log("  text set to '" + doc(l33).value.text + "'");

        var pl = c2.layer(36);
        var pg = pl.property("ADBE Root Vectors Group").property("Rectangle 1");
        var pxf = (pg.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value[0] / 100) *
                  (pl.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100);
        var pszP = pg.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect")
                     .property("ADBE Vector Rect Size");
        // keys 2 and 3 bracket L33's window and hold the same width across it.
        // Rebuild both from the EN baseline so the result does not depend on
        // which of them the localize happened to bump.
        var enLocal = (pszP.keyValue(2)[0] * pxf - DELTA_OLD) / pxf;
        var newLocal = (enLocal * pxf + deltaNew) / pxf;
        for (var pk = 2; pk <= 3; pk++) {
            var kv = pszP.keyValue(pk);
            pszP.setValueAtKey(pk, [newLocal, kv[1]]);
            log("  pill key" + pk + " " + kv[0].toFixed(2) + " -> " + newLocal.toFixed(2) +
                " local (" + (newLocal * pxf).toFixed(1) + " comp px)");
        }

        // ================= 2. TecDoc_1 L5 headline break =================
        var c1 = findComp("CAT+DATA_TecDoc_1");
        c1.time = 104 / 25;
        var l5 = c1.layer(5), v5 = doc(l5).value;
        var t5 = v5.text;
        var at = t5.indexOf("que hacen posible");
        if (at < 0) throw new Error("TD_1 L5: bold run start not found");
        var new5 = t5.substring(0, at).replace(/\s+$/, "") + "\r" + t5.substring(at);
        var split5 = new5.indexOf("que hacen posible");
        setTwoRuns(l5, new5, split5, "Titillium-Light", "Titillium-Semibold", v5.fontSize);
        var w5 = wraps(l5, c1.time);
        log("\nTD_1 L5 -> <<" + new5.replace(/\r/g, "\\r") + ">>  height " +
            w5.hNarrow.toFixed(0) + " (unwrapped " + w5.hWide.toFixed(0) + ")");

        // ================= 3. TecDoc_3 L6 headline =================
        var c3 = findComp("CAT+DATA_TecDoc_3");
        c3.time = 92 / 25;
        var l6 = c3.layer(6), td6 = doc(l6), v6 = td6.value;
        if (v6.text.indexOf("DE TRABAJAR") !== 0) throw new Error("TD_3 L6 unexpected: " + v6.text);
        v6.text = "DE TRABAJAR CON\rLA MISMA FUENTE";
        td6.setValue(v6);
        var w6 = wraps(l6, c3.time);
        log("\nTD_3 L6 -> 'DE TRABAJAR CON / LA MISMA FUENTE' at " + td6.value.fontSize.toFixed(1) +
            "pt, wrapping=" + w6.wrapping + " h " + w6.hNarrow.toFixed(0) + "/" + w6.hWide.toFixed(0));
        var g6 = 0;
        while (w6.wrapping && g6 < 14) {          // only if the shorter first line still overflows
            v6 = td6.value; v6.fontSize = v6.fontSize * 0.97; td6.setValue(v6);
            w6 = wraps(l6, c3.time); g6++;
        }
        if (g6) log("  shrank " + g6 + " step(s) to " + td6.value.fontSize.toFixed(1) + "pt to clear the wrap");

        // ================= 4. Reco Tool_3 L7 paragraph =================
        var c3b = findComp("CAT+DATA_Reco Tool_3");
        c3b.time = 296 / 25;
        var l7 = c3b.layer(7), td7 = doc(l7);
        var w7 = wraps(l7, c3b.time);
        log("\nRT_3 L7 at " + td7.value.fontSize.toFixed(1) + "pt wrapping=" + w7.wrapping +
            " h " + w7.hNarrow.toFixed(0) + "/" + w7.hWide.toFixed(0));
        var g7 = 0;
        while (w7.wrapping && g7 < 14) {
            var v7 = td7.value; v7.fontSize = v7.fontSize * 0.97; td7.setValue(v7);
            w7 = wraps(l7, c3b.time); g7++;
        }
        log("  " + (g7 ? "shrank " + g7 + " step(s) to " + td7.value.fontSize.toFixed(1) +
                    "pt - two authored lines now hold" : "no change needed"));

        app.endUndoGroup();
        app.project.save();
        log("\nSAVED");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
