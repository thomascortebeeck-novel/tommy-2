// (a) Full geometry probe of FR RA_1 L5/L6 (the subtitle fix needs leading +
//     position, not just fontSize), and (b) re-dump all 20 FR commented comps
//     WITH per-layer enabled state, so the coverage checker stops reporting a
//     DISABLED layer's text as "still present" (MA_1 REPRÉSENTANT).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_ra1_out.txt";
    var dumpOut = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fr_text_dump_0826.json";
    var res = [];
    function log(s) { res.push(s); }
    function J(s) {
        s = String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\t/g, "\\t");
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
    try {
        var comp = findComp("CAT+DATA_Range Analyzer_1");
        var T = 19.0;
        comp.time = T;
        for (var li = 4; li <= 7; li++) {
            var ly = comp.layer(li), st = stOf(ly);
            var s = "L" + li + " '" + ly.name + "' enabled=" + ly.enabled;
            try { s += " matte=" + ly.trackMatteType; } catch (e1) {}
            try { s += " parent=" + (ly.parent ? ly.parent.name : "none"); } catch (e2) {}
            try { s += " pos=" + ly.property("ADBE Transform Group").property("ADBE Position").value.toString(); } catch (e3) {}
            try { s += " scale=" + ly.property("ADBE Transform Group").property("ADBE Scale").value.toString(); } catch (e4) {}
            if (st) {
                var d = st.value;
                s += " | sz=" + d.fontSize + " lead=" + d.leading + " auto=" + d.autoLeading + " just=" + d.justification;
                var r = ly.sourceRectAtTime(T, false);
                var tl = ly.sourcePointToComp([r.left, r.top]);
                var br = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
                s += " | compRect x " + tl[0].toFixed(0) + "-" + br[0].toFixed(0) + " y " + tl[1].toFixed(0) + "-" + br[1].toFixed(0);
                s += " | text=" + d.text.replace(/[\r\x03]/g, "/");
            }
            log(s);
        }
        // scale calibration: comp px per source px, both axes
        try {
            var l6 = comp.layer(6);
            var p0 = l6.sourcePointToComp([0, 0]);
            var p1 = l6.sourcePointToComp([100, 100]);
            log("CALIB L6: 100 source px = " + (p1[0] - p0[0]).toFixed(2) + " comp px (x), " + (p1[1] - p0[1]).toFixed(2) + " (y)");
            var l5 = comp.layer(5);
            var q0 = l5.sourcePointToComp([0, 0]);
            var q1 = l5.sourcePointToComp([100, 100]);
            log("CALIB L5: 100 source px = " + (q1[0] - q0[0]).toFixed(2) + " comp px (x), " + (q1[1] - q0[1]).toFixed(2) + " (y)");
        } catch (eC) { log("CALIB ERR " + eC); }

        // ---- re-dump with enabled state ----
        var comps = ["API Feed_2", "API Feed_3", "API Feed_4", "API Feed_5",
            "Market Analyzer_1", "Market Analyzer_2", "Market Analyzer_3", "Market Analyzer_4", "Market Analyzer_5",
            "Range Analyzer_1", "Range Analyzer_4", "Range Analyzer_5", "Range Analyzer_6",
            "Reco Tool_1", "Reco Tool_2", "Reco Tool_4",
            "TecDoc_1", "TecDoc_2", "TecDoc_4", "TecDoc_5"];
        var parts = [];
        for (var ci = 0; ci < comps.length; ci++) {
            var c = findComp("CAT+DATA_" + comps[ci]);
            if (!c) { log("DUMP miss " + comps[ci]); continue; }
            var entries = [];
            var stack = [[c, "", true]];
            var seen = {};
            while (stack.length) {
                var cur = stack.pop(), cc = cur[0], pfx = cur[1], parentOn = cur[2];
                if (seen[cc.id]) continue;
                seen[cc.id] = 1;
                for (var L = 1; L <= cc.numLayers; L++) {
                    var lyr = cc.layer(L);
                    var on = parentOn && lyr.enabled;
                    if (lyr.source instanceof CompItem && pfx === "") stack.push([lyr.source, lyr.source.name + "|", on]);
                    var s2 = stOf(lyr);
                    if (!s2) continue;
                    var nk = 0; try { nk = s2.numKeys; } catch (eK) {}
                    if (nk > 0) {
                        for (var k = 1; k <= nk; k++) {
                            entries.push(J(pfx + "L" + L + "K" + k) + ":{" + J("t") + ":" + J(s2.keyValue(k).text) + "," + J("on") + ":" + (on ? "true" : "false") + "}");
                        }
                    } else {
                        entries.push(J(pfx + "L" + L) + ":{" + J("t") + ":" + J(s2.value.text) + "," + J("on") + ":" + (on ? "true" : "false") + "}");
                    }
                }
            }
            parts.push(J(comps[ci]) + ":{" + entries.join(",") + "}");
        }
        var df = new File(dumpOut); df.encoding = "UTF-8"; df.open("w");
        df.write("{" + parts.join(",") + "}"); df.close();
        log("DUMPED " + comps.length + " comps with enabled state");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
