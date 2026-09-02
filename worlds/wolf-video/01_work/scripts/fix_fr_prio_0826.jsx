// FR surgical fixes, 2026-08-26 (WL_CONNECT_SURGICAL_PLAN.md, Thomas's morning
// review). Targets only the four reported comps; every edit is logged. Also
// PROBES (no change) the AF_3 pill neighborhood (L19-L27) so the SOLUTION
// ALTERNATIVE clip fix can be designed from real geometry.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_prio_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    function esc(s) { return ("" + s).replace(/\r/g, "\\r").replace(/\n/g, "\\n"); }
    function findComp(frag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    function tdoc(ly) { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
    function setText(ly, txt) {
        var p = tdoc(ly); var d = p.value; d.text = txt; p.setValue(d);
    }
    // Ensure a box-text layer holds its longest authored line without wrapping:
    // widen the box (recentring boxTextPos) until sourceRect height fits the
    // authored line count, capped at maxW layer px.
    function fitBox(ly, lines, maxW, t) {
        var p = tdoc(ly); var d = p.value;
        if (!d.boxText) return "not-box";
        var lead = d.leading; if (!lead || lead <= 0) lead = d.fontSize * 1.2;
        var limit = lead * (lines + 0.6);
        var msg = "boxW=" + Math.round(d.boxTextSize[0]);
        for (var i = 0; i < 4; i++) {
            var r = ly.sourceRectAtTime(t, false);
            if (r.height <= limit) { msg += " h=" + Math.round(r.height) + " ok"; return msg; }
            d = p.value;
            var w = d.boxTextSize[0], grow = Math.min(w * 0.2, maxW - w);
            if (grow < 5) { msg += " AT-CAP h=" + Math.round(r.height); return msg; }
            d.boxTextSize = [w + grow, d.boxTextSize[1]];
            d.boxTextPos = [d.boxTextPos[0] - grow / 2, d.boxTextPos[1]];
            p.setValue(d);
            msg += " widen->" + Math.round(w + grow);
        }
        return msg;
    }
    function bumpY(ly, dy) {
        var posP = ly.property("ADBE Transform Group").property("ADBE Position");
        if (posP.expressionEnabled) return "EXPR-locked";
        if (posP.numKeys > 0) {
            for (var k = 1; k <= posP.numKeys; k++) {
                var kv = posP.keyValue(k);
                posP.setValueAtKey(k, kv.length > 2 ? [kv[0], kv[1] + dy, kv[2]] : [kv[0], kv[1] + dy]);
            }
            return "keys+" + posP.numKeys;
        }
        var pv = posP.value;
        posP.setValue(pv.length > 2 ? [pv[0], pv[1] + dy, pv[2]] : [pv[0], pv[1] + dy]);
        return "static";
    }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (eC) {}
        if (needOpen) app.open(new File(AEP));

        // ---- API Feed_2: title restructure ----
        var c2 = findComp("API Feed_2");
        setText(c2.layer(4), "ACCÈS COMPLET");
        res.push("AF2 L4 -> 'ACCÈS COMPLET'");
        setText(c2.layer(5), "À LA BASE DE DONNÉES\rPAR CLÉ API");
        res.push("AF2 L5 -> 'À LA BASE DE DONNÉES\\rPAR CLÉ API' " + fitBox(c2.layer(5), 2, 1900, 2.2));

        // ---- API Feed_3 ----
        var c3 = findComp("API Feed_3");
        setText(c3.layer(4), "DEUX");
        res.push("AF3 L4 -> 'DEUX'");
        setText(c3.layer(5), "FLUX API\rDISPONIBLES");
        res.push("AF3 L5 -> 'FLUX API\\rDISPONIBLES' " + fitBox(c3.layer(5), 2, 1900, 2.5));
        setText(c3.layer(28), "Trouver une correspondance entre les\rvéhicules et les codes produit.");
        res.push("AF3 L28 break moved after 'les' " + fitBox(c3.layer(28), 2, 1500, 4.5));
        res.push("AF3 L14 shift up: " + bumpY(c3.layer(14), -123));
        // probe pill neighborhood L19..L27 (no changes)
        for (var L = 19; L <= 27; L++) {
            var ly = c3.layer(L);
            var kind = "other";
            try { if (ly.property("ADBE Text Properties") && ly.property("ADBE Text Properties").property("ADBE Text Document")) kind = "text"; } catch (e1) {}
            try { if (ly.property("ADBE Root Vectors Group")) kind = "shape"; } catch (e2) {}
            var solid = "";
            try { if (ly.source && ly.source.mainSource && ly.source.mainSource instanceof SolidSource) solid = " SOLID " + ly.source.width + "x" + ly.source.height; } catch (e3) {}
            var tm = "";
            try { tm = " tmType=" + ly.trackMatteType; } catch (e4) {}
            var pk = 0, sk = 0, posv = "";
            try { pk = ly.property("ADBE Transform Group").property("ADBE Position").numKeys; } catch (e5) {}
            try { sk = ly.property("ADBE Transform Group").property("ADBE Scale").numKeys; } catch (e6) {}
            try { posv = " pos=[" + ly.property("ADBE Transform Group").property("ADBE Position").value.toString() + "]"; } catch (e7) {}
            var r8 = null, rr = "";
            try { r8 = ly.sourceRectAtTime(4.5, false); rr = " rect=" + Math.round(r8.left) + "," + Math.round(r8.top) + " " + Math.round(r8.width) + "x" + Math.round(r8.height); } catch (e8) {}
            var sizeKeys = "";
            try {
                var g = ly.property("ADBE Root Vectors Group");
                for (var gi = 1; gi <= g.numProperties; gi++) {
                    var it2 = g.property(gi);
                    var rects = it2.property("ADBE Vectors Group") ? it2.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect") : null;
                    if (rects) {
                        var szp = rects.property("ADBE Vector Rect Size");
                        sizeKeys = " rectSize=[" + szp.value.toString() + "] keys=" + szp.numKeys;
                    }
                }
            } catch (e9) {}
            res.push("PROBE AF3 L" + L + " '" + esc(ly.name).substr(0, 28) + "' " + kind + solid + tm
                + " posKeys=" + pk + " scaleKeys=" + sk + posv + rr + sizeKeys + " enabled=" + ly.enabled);
        }

        // ---- API Feed_4: title re-break + widen ----
        var c4 = findComp("API Feed_4");
        var p6 = tdoc(c4.layer(6)); var d6 = p6.value;
        var t6 = d6.text; // 'aux habitudes d'achat de vos clients'
        var idx = t6.indexOf(" de vos clients");
        if (idx > 0) {
            var nt = t6.substr(0, idx) + "\r" + t6.substr(idx + 1);
            d6.text = nt; p6.setValue(d6);
            res.push("AF4 L6 space->\\r at " + idx + " (runs preserved) " + fitBox(c4.layer(6), 2, 1750, 2.7));
        } else res.push("AF4 L6: pattern NOT FOUND: '" + esc(t6) + "'");

        // ---- Market Analyzer_5: capitalize sentence start ----
        var fixed = 0;
        for (var i2 = 1; i2 <= app.project.numItems; i2++) {
            var it3 = app.project.item(i2);
            if (!(it3 instanceof CompItem)) continue;
            for (var L2 = 1; L2 <= it3.numLayers; L2++) {
                var ly2 = it3.layer(L2);
                var pp = null;
                try { pp = ly2.property("ADBE Text Properties").property("ADBE Text Document"); } catch (eT) {}
                if (!pp) continue;
                var dd = null;
                try { dd = pp.value; } catch (eV) { continue; }
                if (dd && dd.text && dd.text.substr(0, 27) === "une planification factuelle") {
                    dd.text = "U" + dd.text.substr(1);
                    pp.setValue(dd);
                    fixed++;
                    res.push("MA5 capitalized in comp '" + esc(it3.name).substr(0, 50) + "' L" + L2);
                }
            }
        }
        if (!fixed) res.push("MA5: 'une planification factuelle' NOT FOUND anywhere");

        app.project.save();
        res.push("SAVED");
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d9 = new File(out + ".done"); d9.open("w"); d9.write("done"); d9.close();
    } catch (eW) {}
})();
