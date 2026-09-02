// FR RA_1 subtitle fix (reviewer @500, missed by the 0826 localize):
// - L6 (bold title) back to the DELIVERED 4-line break "VÉRIFIEZ / SI VOTRE GAMME /
//   CORRESPOND AU PARC / AUTOMOBILE…", sized so the widest line ≈ 1275 comp px.
// - L5 (light subtitle, EN "AND WHERE IT DOESN'T") = "ET IDENTIFIEZ / DES OPPORTUNITÉS"
//   at the same fontSize as L6 (delivered has both at the same size).
// Also dumps every text layer (incl. keyframes) of all 20 FR commented comps to
// fr_text_dump_0826.json for the comment-coverage checker.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_ra1_out.txt";
    var dumpOut = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fr_text_dump_0826.json";
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    var res = [];
    function log(s) { res.push(s); }
    function J(s) { // minimal JSON string escaper (no JSON.stringify in ExtendScript)
        s = String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\x03/g, "\\u0003").replace(/\t/g, "\\t");
        var o = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charCodeAt(i);
            o += (c < 32) ? ("\\u" + ("000" + c.toString(16)).slice(-4)) : s.charAt(i);
        }
        return '"' + o + '"';
    }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function stOf(ly) { try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; } }
    function blockWidthComp(comp, ly, t) {
        comp.time = t;
        var r = ly.sourceRectAtTime(t, false);
        var pL = ly.sourcePointToComp([r.left, r.top + r.height / 2]);
        var pR = ly.sourcePointToComp([r.left + r.width, r.top + r.height / 2]);
        return pR[0] - pL[0];
    }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));

        var comp = findComp("CAT+DATA_Range Analyzer_1");
        if (!comp) throw new Error("RA_1 comp not found");
        var T = 19.0; // settled, end of clip

        // ---- L6: bold title ----
        var ly6 = comp.layer(6), st6 = stOf(ly6);
        var td6 = st6.value;
        log("L6 before: sz=" + td6.fontSize + " text=" + td6.text.replace(/[\r\x03]/g, "/"));
        var f6 = null, c6 = null;
        try { f6 = td6.characterRange(0, 1).fontObject; } catch (eF) {}
        try { c6 = td6.characterRange(0, 1).fillColor; } catch (eC) {}
        td6.text = "V\u00c9RIFIEZ\rSI VOTRE GAMME\rCORRESPOND AU PARC\rAUTOMOBILE\u2026";
        st6.setValue(td6);
        td6 = st6.value;
        var cr6 = td6.characterRange(0, td6.text.length);
        try { if (f6) cr6.fontObject = f6; } catch (e1) {}
        try { if (c6) cr6.fillColor = c6; } catch (e2) {}
        st6.setValue(td6);
        // size loop: widest line ("CORRESPOND AU PARC") to ~1275 comp px
        var target = 1275, tol = 25, it = 0;
        while (it < 24) {
            var w = blockWidthComp(comp, ly6, T);
            if (Math.abs(w - target) <= tol) break;
            var d6 = st6.value;
            var ns = d6.fontSize * (target / w);
            ns = Math.max(20, Math.min(200, ns));
            var r6 = d6.characterRange(0, d6.text.length);
            r6.fontSize = ns;
            st6.setValue(d6);
            it++;
        }
        var w6 = blockWidthComp(comp, ly6, T);
        var sz6 = st6.value.fontSize;
        log("L6 after: sz=" + sz6.toFixed(1) + " widest=" + w6.toFixed(0) + " (target 1275\u00b125, iters=" + it + ")");

        // ---- L5: light subtitle ----
        var ly5 = comp.layer(5), st5 = stOf(ly5);
        var td5 = st5.value;
        log("L5 before: sz=" + td5.fontSize + " text=" + td5.text.replace(/[\r\x03]/g, "/"));
        var f5 = null, c5 = null;
        try { f5 = td5.characterRange(0, 1).fontObject; } catch (eF5) {}
        try { c5 = td5.characterRange(0, 1).fillColor; } catch (eC5) {}
        td5.text = "ET IDENTIFIEZ\rDES OPPORTUNIT\u00c9S";
        st5.setValue(td5);
        td5 = st5.value;
        var cr5 = td5.characterRange(0, td5.text.length);
        try { if (f5) cr5.fontObject = f5; } catch (e3) {}
        try { if (c5) cr5.fillColor = c5; } catch (e4) {}
        cr5.fontSize = sz6;
        st5.setValue(td5);
        var w5 = blockWidthComp(comp, ly5, T);
        log("L5 after: sz=" + st5.value.fontSize.toFixed(1) + " width=" + w5.toFixed(0));
        // geometry telemetry for the frame check (positions logged, NOT moved)
        try {
            comp.time = T;
            var r6b = ly6.sourceRectAtTime(T, false);
            var top6 = ly6.sourcePointToComp([r6b.left, r6b.top])[1];
            var bot6 = ly6.sourcePointToComp([r6b.left, r6b.top + r6b.height])[1];
            var r5b = ly5.sourceRectAtTime(T, false);
            var top5 = ly5.sourcePointToComp([r5b.left, r5b.top])[1];
            log("L6 compY " + top6.toFixed(0) + "-" + bot6.toFixed(0) + " (delivered 878-1369); L5 top " + top5.toFixed(0) + " (delivered 1423)");
        } catch (eG) { log("geom ERR " + eG); }

        app.project.save();
        log("SAVED");

        // ---- text dump of the 20 commented comps ----
        var comps = ["API Feed_2", "API Feed_3", "API Feed_4", "API Feed_5",
            "Market Analyzer_1", "Market Analyzer_2", "Market Analyzer_3", "Market Analyzer_4", "Market Analyzer_5",
            "Range Analyzer_1", "Range Analyzer_4", "Range Analyzer_5", "Range Analyzer_6",
            "Reco Tool_1", "Reco Tool_2", "Reco Tool_4",
            "TecDoc_1", "TecDoc_2", "TecDoc_4", "TecDoc_5"];
        var parts = [];
        for (var ci = 0; ci < comps.length; ci++) {
            var c = findComp("CAT+DATA_" + comps[ci]);
            if (!c) { log("DUMP miss comp " + comps[ci]); continue; }
            var entries = [];
            // walk the comp AND its precomps one level down (Benefits etc.)
            var stack = [[c, ""]];
            var seenIds = {};
            while (stack.length) {
                var cur = stack.pop(), cc = cur[0], pfx = cur[1];
                if (seenIds[cc.id]) continue;
                seenIds[cc.id] = 1;
                for (var L = 1; L <= cc.numLayers; L++) {
                    var ly = cc.layer(L);
                    if (ly.source instanceof CompItem && pfx === "") stack.push([ly.source, ly.source.name + "|"]);
                    var st = stOf(ly);
                    if (!st) continue;
                    var nk = 0; try { nk = st.numKeys; } catch (eK) {}
                    if (nk > 0) {
                        for (var k = 1; k <= nk; k++) entries.push(J(pfx + "L" + L + "K" + k) + ":" + J(st.keyValue(k).text));
                    } else {
                        entries.push(J(pfx + "L" + L) + ":" + J(st.value.text));
                    }
                }
            }
            parts.push(J(comps[ci]) + ":{" + entries.join(",") + "}");
        }
        var df = new File(dumpOut); df.encoding = "UTF-8"; df.open("w");
        df.write("{" + parts.join(",") + "}"); df.close();
        log("DUMPED " + comps.length + " comps");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
