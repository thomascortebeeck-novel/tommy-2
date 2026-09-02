// Dump every text layer (static + Source-Text keyframes, one precomp level
// down) of the 31 NL CONNECT comps WITH per-layer enabled state, for
// check_fr_comments_coverage.py ES. Enabled state matters: text on a disabled
// layer does not render, so it must not read as a failed removal.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/dump_nl_out.txt";
    var dumpOut = "C:/Users/ThomasCortebeeck/wolf-video/01_work/nl_text_dump_0826.json";
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/NL_WL_AMF_2026_360 Tree_Connect pillar.aep";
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
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("NL_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));

        var comps = ["API Feed_1", "API Feed_2", "API Feed_3", "API Feed_4", "API Feed_5", "API Feed_6",
            "Market Analyzer_1", "Market Analyzer_2", "Market Analyzer_3", "Market Analyzer_4", "Market Analyzer_5", "Market Analyzer_6",
            "Range Analyzer_1", "Range Analyzer_2", "Range Analyzer_3", "Range Analyzer_4", "Range Analyzer_5", "Range Analyzer_6", "Range Analyzer_7",
            "Reco Tool_1", "Reco Tool_2", "Reco Tool_3", "Reco Tool_4", "Reco Tool_5",
            "TecDoc_1", "TecDoc_2", "TecDoc_3", "TecDoc_4", "TecDoc_5", "TecDoc_6", "TecDoc_7"];
        var parts = [];
        for (var ci = 0; ci < comps.length; ci++) {
            var c = findComp("CAT+DATA_" + comps[ci]);
            if (!c) { log("MISSING comp " + comps[ci]); continue; }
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
                    var st = stOf(lyr);
                    if (!st) continue;
                    var nk = 0; try { nk = st.numKeys; } catch (eK) {}
                    if (nk > 0) {
                        for (var k = 1; k <= nk; k++) {
                            entries.push(J(pfx + "L" + L + "K" + k) + ":{" + J("t") + ":" + J(st.keyValue(k).text) + "," + J("on") + ":" + (on ? "true" : "false") + "}");
                        }
                    } else {
                        entries.push(J(pfx + "L" + L) + ":{" + J("t") + ":" + J(st.value.text) + "," + J("on") + ":" + (on ? "true" : "false") + "}");
                    }
                }
            }
            parts.push(J(comps[ci]) + ":{" + entries.join(",") + "}");
        }
        var df = new File(dumpOut); df.encoding = "UTF-8"; df.open("w");
        df.write("{" + parts.join(",") + "}"); df.close();
        log("DUMPED " + parts.length + " of " + comps.length + " comps");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
