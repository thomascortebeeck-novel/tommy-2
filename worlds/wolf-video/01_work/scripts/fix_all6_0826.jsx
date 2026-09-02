// 0826 pre-render fixes, all six languages in one AE session:
//  A) Reco Tool_2 pill: key3 (hold-end at word 33's exact outPoint) was assigned
//     to word 34 by the pill pass, so the pill ANIMATES back to its EN width
//     during word 33. Bump key3 by word 33's delta (NL/DE/IT/ES).
//  B) DE only: word 33 is TWO lines; grow pill height (keys 2+3) to hold it.
//  C) RA_2 / RA_3: translated label overlaps the expression-driven counter.
//     The counter is a TEXT layer (only its Source Text is expression-locked),
//     so shift the counter RIGHT past the label. Guards: never a matted or
//     parented layer, never past the card edge (clamp + log).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_all6_0826_out.txt";
    var res = [];
    var PKG = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var LANGS = ["NL", "DE", "IT", "ES", "FR", "RU"];
    var RT2KEY3 = { NL: 45.24, DE: 588.62, IT: 93.30, ES: 98.41 };
    var GAP = 45;        // comp px between label ink end and counter ink start
    var CARD_RIGHT = 1919; // card right edge minus tolerance

    function inkComp(ly, t) {
        var r = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([r.left, r.top]);
        var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        return { left: Math.min(p1[0], p2[0]), right: Math.max(p1[0], p2[0]),
                 top: Math.min(p1[1], p2[1]), bottom: Math.max(p1[1], p2[1]) };
    }
    function bumpPos(ly, dx) {
        var prop = ly.property("ADBE Transform Group").property("ADBE Position");
        if (prop.numKeys > 0) {
            for (var k = 1; k <= prop.numKeys; k++) {
                var kv = prop.keyValue(k);
                prop.setValueAtKey(k, kv.length > 2 ? [kv[0] + dx, kv[1], kv[2]] : [kv[0] + dx, kv[1]]);
            }
        } else {
            var pv = prop.value;
            prop.setValue(pv.length > 2 ? [pv[0] + dx, pv[1], pv[2]] : [pv[0] + dx, pv[1]]);
        }
    }
    function findComp(nameFrag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(nameFrag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    function isTextLayer(ly) { try { return ly.property("Source Text") !== null; } catch (e) { return false; } }
    function hasExpr(ly) {
        try { var sp = ly.property("Source Text"); return sp.expressionEnabled && sp.expression !== ""; } catch (e) { return false; }
    }
    // shift the counter on the label's row; returns log line
    function fixCounterRow(comp, labelIdx, tag) {
        var label = comp.layer(labelIdx);
        if (!isTextLayer(label)) return tag + ": L" + labelIdx + " not text, SKIP";
        var t = Math.max(0, Math.min(label.outPoint, comp.duration) - 0.5);
        var li = inkComp(label, t);
        var cands = [];
        for (var L = 1; L <= comp.numLayers; L++) {
            if (L === labelIdx) continue;
            var ly = comp.layer(L);
            if (!isTextLayer(ly) || !hasExpr(ly)) continue;
            var ci = inkComp(ly, t);
            var cy = (ci.top + ci.bottom) / 2;
            if (cy >= li.top - 20 && cy <= li.bottom + 20 && ci.left > li.left) cands.push({ idx: L, ink: ci, ly: ly });
        }
        if (cands.length !== 1) return tag + ": " + cands.length + " counter candidates on label row, SKIP";
        var c = cands[0];
        var dx = (li.right + GAP) - c.ink.left;
        if (dx <= 0) return tag + ": gap ok (labelR=" + Math.round(li.right) + " counterL=" + Math.round(c.ink.left) + "), no shift";
        if (c.ly.hasTrackMatte) return tag + ": counter L" + c.idx + " MATTED, cannot move, MANUAL (dx=" + Math.round(dx) + ")";
        if (c.ly.parent !== null) return tag + ": counter L" + c.idx + " PARENTED, SKIP (dx=" + Math.round(dx) + ")";
        var clamped = "";
        if (c.ink.right + dx > CARD_RIGHT) { var dx2 = Math.max(0, CARD_RIGHT - c.ink.right); clamped = " CLAMPED from " + Math.round(dx); dx = dx2; }
        if (dx < 1) return tag + ": no room to shift (counterR=" + Math.round(c.ink.right) + ")" + clamped;
        bumpPos(c.ly, dx);
        return tag + ": counter L" + c.idx + " shifted +" + Math.round(dx) + "px (labelR=" + Math.round(li.right) + " counterL was " + Math.round(c.ink.left) + ")" + clamped;
    }

    try {
        for (var g = 0; g < LANGS.length; g++) {
            var LG = LANGS[g];
            try {
                var aep = new File(PKG + LG + "_WL_AMF_2026_360 Tree_Connect pillar.aep");
                if (!aep.exists) { res.push(LG + ": AEP MISSING"); continue; }
                app.open(aep);
                res.push("=== " + LG + " ===");
                // A) RT_2 key3 width
                if (RT2KEY3[LG]) {
                    var rt2 = findComp("Reco Tool_2");
                    var pill = rt2.layer(36);
                    var pgrp = pill.property("ADBE Root Vectors Group").property("Rectangle 1");
                    var pxf = (pgrp.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value[0] / 100);
                    try { pxf *= pill.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100; } catch (eS) {}
                    var szP = pgrp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect").property("ADBE Vector Rect Size");
                    var k2 = szP.keyValue(2), k3 = szP.keyValue(3);
                    if (Math.abs(szP.keyTime(3) - 8.64) > 0.05) { res.push(LG + " RT2: key3 time unexpected " + szP.keyTime(3) + ", SKIP"); }
                    else if (k3[0] > k2[0] - 1) { res.push(LG + " RT2: key3 already >= key2 (" + Math.round(k3[0]) + "/" + Math.round(k2[0]) + "), SKIP"); }
                    else {
                        szP.setValueAtKey(3, [k3[0] + RT2KEY3[LG] / pxf, k3[1]]);
                        res.push(LG + " RT2: key3 width " + Math.round(k3[0]) + " -> " + Math.round(k3[0] + RT2KEY3[LG] / pxf));
                    }
                    // B) DE pill height for the two-line word 33
                    if (LG === "DE") {
                        var w33 = rt2.layer(33);
                        var ti = inkComp(w33, 7.4);
                        var textH = ti.bottom - ti.top;
                        var curHComp = szP.keyValue(2)[1] * pxf;
                        var targetH = textH + 80;
                        if (targetH > curHComp) {
                            var dh = (targetH - curHComp) / pxf;
                            var kv2 = szP.keyValue(2); szP.setValueAtKey(2, [kv2[0], kv2[1] + dh]);
                            var kv3 = szP.keyValue(3); szP.setValueAtKey(3, [kv3[0], kv3[1] + dh]);
                            res.push("DE RT2: pill height keys2+3 " + Math.round(kv2[1]) + " -> " + Math.round(kv2[1] + dh) + " (textH=" + Math.round(textH) + " comp px)");
                        } else res.push("DE RT2: height ok (textH=" + Math.round(textH) + " pillH=" + Math.round(curHComp) + ")");
                    }
                }
                // C) counter shifts
                var ra2 = findComp("Range Analyzer_2");
                if (ra2) res.push(fixCounterRow(ra2, 18, LG + " RA2"));
                var ra3 = findComp("Range Analyzer_3");
                if (ra3) res.push(fixCounterRow(ra3, 5, LG + " RA3"));
                app.project.save();
                res.push(LG + ": saved");
            } catch (eL) { res.push(LG + ": ERROR " + eL.toString()); }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
