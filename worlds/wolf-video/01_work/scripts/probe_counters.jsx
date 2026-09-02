// Read-only probe: counter Source-Text expressions (MA_1, RA_2, RA_3) and the
// API Feed_3 shape-layer structure (cyan blocks). Writes probe_counters_out.txt
// + .done next to it. Fully try/catch-wrapped: an uncaught exception in -r
// scripting opens a modal that blocks all further scripting.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_counters_out.txt";
    var res = [];
    function esc(s) {
        return String(s).replace(/\\/g, "\\\\").replace(/\r/g, "\\r")
                        .replace(/\n/g, "\\n").replace(/\t/g, "\\t");
    }
    try {
        res.push("PROJECT\t" + (app.project.file ? app.project.file.fsName : "unsaved"));
        var wantExpr = ["Market Analyzer_1", "Range Analyzer_2", "Range Analyzer_3"];
        var wantShape = ["API Feed_3", "Reco Tool_2", "Market Analyzer_2", "API Feed_2"];
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            var nm = it.name, j;
            var isExpr = false, isShape = false;
            for (j = 0; j < wantExpr.length; j++) if (nm.indexOf(wantExpr[j]) >= 0 && nm.indexOf("CAT+DATA") >= 0) isExpr = true;
            for (j = 0; j < wantShape.length; j++) if (nm.indexOf(wantShape[j]) >= 0 && nm.indexOf("CAT+DATA") >= 0) isShape = true;
            if (!isExpr && !isShape) continue;
            res.push("COMP\t" + nm + "\tid=" + it.id);
            for (var L = 1; L <= it.numLayers; L++) {
                var ly = it.layer(L);
                var st = null;
                try { st = ly.property("Source Text"); } catch (e1) {}
                if (isExpr && st) {
                    var hasX = false;
                    try { hasX = (st.expressionEnabled && st.expression !== ""); } catch (e5) {}
                    if (hasX) {
                        res.push("EXPRLAYER\t" + L + "\t" + esc(ly.name));
                        res.push("EXPR\t" + esc(st.expression));
                    }
                }
                if (isShape) {
                    var rv = null;
                    try { rv = ly.property("ADBE Root Vectors Group"); } catch (e2) {}
                    var pos = "";
                    try { pos = ly.property("ADBE Transform Group").property("ADBE Position").value.toString(); } catch (e6) {}
                    if (rv) {
                        var line = "SHAPE\t" + L + "\t" + esc(ly.name) + "\ton=" + ly.enabled + "\tpos=" + pos;
                        for (var g = 1; g <= rv.numProperties; g++) {
                            var grp = rv.property(g);
                            var rect = null;
                            try { rect = grp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect"); } catch (e3) {}
                            if (rect) {
                                var szp = rect.property("ADBE Vector Rect Size");
                                var w = (szp.numKeys > 0) ? szp.keyValue(szp.numKeys) : szp.value;
                                var gscl = [100, 100];
                                try { gscl = grp.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value; } catch (e7) {}
                                line += "\tgrp=" + esc(grp.name) + " size=" + w.toString()
                                      + " keys=" + szp.numKeys + " gscale=" + gscl.toString();
                                try {
                                    for (var sk2 = 1; sk2 <= Math.min(szp.numKeys, 10); sk2++) {
                                        line += " k" + sk2 + "@" + szp.keyTime(sk2).toFixed(2) + "="
                                              + Math.round(szp.keyValue(sk2)[0]);
                                    }
                                } catch (e9) {}
                            }
                        }
                        res.push(line);
                    } else if (st) {
                        var tx = "";
                        try { tx = st.value.text.substr(0, 40); } catch (e4) {}
                        var kinfo = "";
                        try {
                            if (st.numKeys > 0) {
                                kinfo = "\tkeys=" + st.numKeys;
                                for (var tk = 1; tk <= Math.min(st.numKeys, 8); tk++) {
                                    kinfo += " [" + tk + "@" + st.keyTime(tk).toFixed(2) + " "
                                           + esc(st.keyValue(tk).text.substr(0, 25)) + "]";
                                }
                            }
                        } catch (e8) {}
                        res.push("TEXT\t" + L + "\t" + esc(ly.name) + "\ton=" + ly.enabled + "\tpos=" + pos + "\t" + esc(tx) + kinfo);
                    }
                }
            }
        }
    } catch (eAll) {
        res.push("ERROR\t" + eAll.toString());
    }
    try {
        var f = new File(out);
        f.encoding = "UTF-8";
        f.open("w");
        f.write(res.join("\n"));
        f.close();
        var d = new File(out + ".done");
        d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
