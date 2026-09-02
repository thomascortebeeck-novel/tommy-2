// ES surgical pass - PROBE ONLY, writes nothing to the project.
//
// Five targets came out of the delivered-vs-current frame audit:
//   RT_2  L33  text still "numero de bastidor" - Julissa's change never landed
//              (and L36 is the pill whose width was bumped +98.41 comp px FOR
//               that longer word, so the pill has to come back with the text)
//   TD_1  L5   headline re-fit stranded the bold run's first word at the end of
//              the light line ("PRODUCTOS QUE / HACEN POSIBLE TODO")
//   TD_3  L6   headline took a 4th line; EN and the delivered ES both read 3
//   RT_3  L7   paragraph took a 3rd line, stranding "de datos"
//   RT_1  L10  first bullet no longer centred on its checkmark
//
// Measure before touching anything: the last two fixes need numbers that are
// only knowable from the project (ink extents, the pill's scale chain, which
// layer is the checkmark), and the FR pass showed what guessing those costs.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_es_fixes_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    // Ink extents in COMP space. sourceRectAtTime is the layer's own space and,
    // for box text, reports the BOX rather than the ink - so map its corners
    // through sourcePointToComp and keep both readings: the box tells us what
    // AE wraps to, the ink tells us what the viewer sees.
    function ext(ly, comp, t) {
        var r = ly.sourceRectAtTime(t, false);
        var a = ly.sourcePointToComp([r.left, r.top]);
        var b = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        return { l: Math.min(a[0], b[0]), r: Math.max(a[0], b[0]),
                 t: Math.min(a[1], b[1]), b: Math.max(a[1], b[1]),
                 w: Math.abs(b[0] - a[0]), h: Math.abs(b[1] - a[1]) };
    }
    function runs(d) {
        var s = "", n = d.text.length, prev = null;
        for (var i = 0; i < n; i++) {
            var cr = d.characterRange(i, i + 1);
            var k;
            try { k = cr.fontSize + "/" + cr.font + "/" + cr.fillColor.join(","); }
            catch (e) { k = "?"; }
            if (k !== prev) { s += "[" + i + " " + k + "]"; prev = k; }
        }
        return s;
    }
    try {
        var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("ES_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));
        log("project: " + app.project.file.fsName);

        // ---- RT_2: the missed wording change + the pill that must follow it
        var c2 = findComp("CAT+DATA_Reco Tool_2");
        c2.time = 201 / 25;
        var l33 = c2.layer(33);
        var d33 = l33.property("ADBE Text Properties").property("ADBE Text Document").value;
        var e33 = ext(l33, c2, c2.time);
        log("\nRT_2 L33 text='" + d33.text + "' size=" + d33.fontSize +
            " boxText=" + d33.boxText + " justification=" + d33.justification);
        log("  ink/box comp x " + e33.l.toFixed(1) + ".." + e33.r.toFixed(1) +
            " w=" + e33.w.toFixed(1) + "  (report says +98.41 px was added to the pill for this word)");
        log("  runs " + runs(d33));
        for (var q = 32; q <= 35; q++) {
            var lq = c2.layer(q);
            log("  L" + q + " in=" + lq.inPoint.toFixed(2) + " out=" + lq.outPoint.toFixed(2) +
                " text='" + lq.property("ADBE Text Properties").property("ADBE Text Document").value.text + "'");
        }
        var pl = c2.layer(36);
        log("  L36 name='" + pl.name + "'");
        var pg = pl.property("ADBE Root Vectors Group").property("Rectangle 1");
        var psc = pg.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value[0] / 100;
        var lsc = pl.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100;
        var pszP = pg.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect")
                     .property("ADBE Vector Rect Size");
        log("  pill scale chain: group " + psc.toFixed(4) + " x layer " + lsc.toFixed(4) +
            " = " + (psc * lsc).toFixed(4) + " comp px per local unit");
        log("  pill size keys=" + pszP.numKeys);
        for (var pk = 1; pk <= pszP.numKeys; pk++) {
            log("    key" + pk + " t=" + pszP.keyTime(pk).toFixed(3) +
                " size=" + pszP.keyValue(pk)[0].toFixed(2) + " x " + pszP.keyValue(pk)[1].toFixed(2));
        }

        // ---- TD_1 headline: where does the bold run start?
        var c1 = findComp("CAT+DATA_TecDoc_1");
        c1.time = 104 / 25;
        var l5 = c1.layer(5);
        var d5 = l5.property("ADBE Text Properties").property("ADBE Text Document").value;
        log("\nTD_1 L5 boxText=" + d5.boxText + " size=" + d5.fontSize +
            " just=" + d5.justification + " leading=" + d5.leading);
        log("  text=<<" + d5.text.replace(/\r/g, "\\r") + ">>");
        log("  runs " + runs(d5));
        if (d5.boxText) log("  boxSize " + d5.boxTextSize[0].toFixed(1) + " x " + d5.boxTextSize[1].toFixed(1));

        // ---- TD_3 headline
        var c3 = findComp("CAT+DATA_TecDoc_3");
        c3.time = 92 / 25;
        var l6 = c3.layer(6);
        var d6 = l6.property("ADBE Text Properties").property("ADBE Text Document").value;
        log("\nTD_3 L6 boxText=" + d6.boxText + " size=" + d6.fontSize + " just=" + d6.justification);
        log("  text=<<" + d6.text.replace(/\r/g, "\\r") + ">>");
        if (d6.boxText) log("  boxSize " + d6.boxTextSize[0].toFixed(1) + " x " + d6.boxTextSize[1].toFixed(1));
        var x6 = ext(l6, c3, c3.time);
        log("  rect h=" + x6.h.toFixed(1) + " w=" + x6.w.toFixed(1));

        // ---- RT_3 paragraph
        var c3b = findComp("CAT+DATA_Reco Tool_3");
        c3b.time = 296 / 25;
        var l7 = c3b.layer(7);
        var d7 = l7.property("ADBE Text Properties").property("ADBE Text Document").value;
        log("\nRT_3 L7 boxText=" + d7.boxText + " size=" + d7.fontSize + " just=" + d7.justification);
        log("  text=<<" + d7.text.replace(/\r/g, "\\r") + ">>");
        if (d7.boxText) log("  boxSize " + d7.boxTextSize[0].toFixed(1) + " x " + d7.boxTextSize[1].toFixed(1));
        var x7 = ext(l7, c3b, c3b.time);
        log("  rect h=" + x7.h.toFixed(1) + " w=" + x7.w.toFixed(1));

        // ---- RT_1: which layer is the checkmark next to bullet 1?
        // Julissa's centring rule needs the ICON's centre, and nothing in the
        // pipeline records which layer that is - so list every visible layer at
        // f145 with its comp-space box and let the numbers name it.
        var c1b = findComp("CAT+DATA_Reco Tool_1");
        var T1 = 145 / 25;
        c1b.time = T1;
        log("\nRT_1 visible layers at f145 (comp-space boxes):");
        for (var li = 1; li <= c1b.numLayers; li++) {
            var L = c1b.layer(li);
            if (!L.enabled || L.inPoint > T1 || L.outPoint <= T1) continue;
            var bx;
            try { bx = ext(L, c1b, T1); } catch (eX) { continue; }
            if (bx.h > 1600 || bx.w > 1900) continue;   // full-frame plates
            var isTxt = false;
            try { isTxt = !!L.property("ADBE Text Properties"); } catch (eT) {}
            log("  L" + li + " " + (isTxt ? "TXT" : "art") + " '" + L.name.substr(0, 34) +
                "' y " + bx.t.toFixed(0) + ".." + bx.b.toFixed(0) +
                " cy=" + ((bx.t + bx.b) / 2).toFixed(0) +
                " x " + bx.l.toFixed(0) + ".." + bx.r.toFixed(0));
        }
        log("\nPROBE-ONLY - project NOT saved");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
