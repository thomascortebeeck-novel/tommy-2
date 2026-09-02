// probe_de_rest_r2.jsx - the data still missing for DE's last 12 round-2 items.
// Targeted rather than a full dump: shape-layer geometry for the two "align to
// the cyan shape / extend the cyan shape" asks, the Benefits precomps' bullet
// layers and their icons, and the sibling headline layers that the per-comp
// dump only showed half of.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_rest_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    function canon(s) {
        var o = "", p = String(s || "").replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < p.length; i++) o += (i ? " / " : "") + p[i].replace(/^\s+|\s+$/g, "");
        return o;
    }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function R(ly, comp, t) {
        try {
            comp.time = t;
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                     t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                     cx: (p1[0] + p2[0]) / 2, cy: (p1[1] + p2[1]) / 2 };
        } catch (e) { return null; }
    }
    function line(host, i, t, pad) {
        var ly = host.layer(i), tdp = null;
        try { tdp = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
        var s = pad + "L" + i + " '" + ly.name + "' en=" + ly.enabled;
        if (tdp) {
            var v = tdp.value;
            s += "\n" + pad + "   text=\"" + canon(v.text) + "\" size=" + v.fontSize.toFixed(1) +
                 " lead=" + v.leading.toFixed(1) + " caps=" + v.fontCapsOption +
                 " just=" + v.justification + " box=" + v.boxText;
            if (v.boxText) s += " boxW=" + v.boxTextSize[0].toFixed(1);
        }
        try {
            var tr = ly.property("ADBE Transform Group");
            s += "\n" + pad + "   pos=[" + tr.property("ADBE Position").value[0].toFixed(1) + "," +
                 tr.property("ADBE Position").value[1].toFixed(1) + "] pK=" +
                 tr.property("ADBE Position").numKeys +
                 " scale=" + tr.property("ADBE Scale").value[0].toFixed(2);
        } catch (e2) {}
        var r = R(ly, host, t);
        if (r) s += "\n" + pad + "   rect l=" + r.l.toFixed(1) + " t=" + r.t.toFixed(1) +
                    " r=" + r.r.toFixed(1) + " b=" + r.b.toFixed(1) +
                    " cx=" + r.cx.toFixed(1) + " cy=" + r.cy.toFixed(1);
        log(s);
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // ALL top-level layers (incl. shapes and solids) for the comps that need
        // geometry, not just the text ones.
        var FULL = [["Market Analyzer_3", 65], ["Market Analyzer_4", 123],
                    ["Reco Tool_2", 608], ["Reco Tool_3", 73],
                    ["TecDoc_1", 41], ["TecDoc_3", 86], ["API Feed_3", 310]];
        for (var i = 0; i < FULL.length; i++) {
            var comp = findComp(P + FULL[i][0]);
            log("\n########## " + FULL[i][0] + " @f" + FULL[i][1] + " (ALL LAYERS) ##########");
            if (!comp) { log("NOT FOUND"); continue; }
            var t = Math.min(FULL[i][1] / comp.frameRate, comp.duration - 0.02);
            comp.time = t;
            for (var k = 1; k <= comp.numLayers; k++) line(comp, k, t, "  ");
        }

        // Benefits precomps: bullet text + the icons they must centre on
        var BEN = [["Range Analyzer_6", 328], ["Reco Tool_4", 348]];
        for (var b = 0; b < BEN.length; b++) {
            var comp2 = findComp(P + BEN[b][0]);
            log("\n########## " + BEN[b][0] + " @f" + BEN[b][1] + " BENEFITS PRECOMP ##########");
            if (!comp2) { log("NOT FOUND"); continue; }
            var t2 = Math.min(BEN[b][1] / comp2.frameRate, comp2.duration - 0.02);
            comp2.time = t2;
            for (var m = 1; m <= comp2.numLayers; m++) {
                var L = comp2.layer(m);
                if (!(L.source instanceof CompItem)) continue;
                if (!/Benefit/i.test(L.source.name)) continue;
                log("  [precomp " + L.source.name + " scale=" +
                    L.property("ADBE Transform Group").property("ADBE Scale").value[0].toFixed(1) + "]");
                var sub = L.source, ts = Math.min(t2, sub.duration - 0.01);
                sub.time = ts;
                for (var s2 = 1; s2 <= sub.numLayers; s2++) line(sub, s2, ts, "      ");
            }
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
