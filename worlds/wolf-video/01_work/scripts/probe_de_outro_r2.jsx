// probe_de_outro_r2.jsx - locate the "TIPPEN SIE HIER, UM ZUM HAUPTMENÜ
// ZURÜCKZUKEHREN" layer in DE's five outro comps.
//
// Julissa left the same note on all five: the line "shouldn't have any line
// spacing between them, adjust". Before changing leading, find out whether the
// line is ONE layer wrapping to two lines (a leading problem) or TWO layers with
// a gap between them (a position problem) - those need opposite fixes, and the
// comment text alone does not say which.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_outro_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    var COMPS = ["API Feed_6", "Market Analyzer_6", "Range Analyzer_7",
                 "Reco Tool_5", "TecDoc_7"];
    var FR = { "API Feed_6": 395, "Market Analyzer_6": 300, "Range Analyzer_7": 300,
               "Reco Tool_5": 248, "TecDoc_7": 448 };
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
    function scan(host, comp, t, pad, depth) {
        for (var i = 1; i <= host.numLayers; i++) {
            var L = host.layer(i), tdp = null;
            try { tdp = L.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
            if (tdp) {
                var v = tdp.value, txt = canon(v.text);
                if (/TIPPEN|HAUPTMEN|MEN/i.test(txt)) {
                    var line = pad + "L" + i + " '" + L.name + "' en=" + L.enabled +
                        "\n" + pad + "   text=\"" + txt + "\"" +
                        "\n" + pad + "   fontSize=" + v.fontSize.toFixed(2) +
                        " leading=" + v.leading.toFixed(2) + " font=" + v.font +
                        " caps=" + v.fontCapsOption + " box=" + v.boxText;
                    if (v.boxText) line += " boxSize=[" + v.boxTextSize[0].toFixed(1) + "," + v.boxTextSize[1].toFixed(1) + "]";
                    try {
                        var pp = L.property("ADBE Transform Group").property("ADBE Position");
                        line += "\n" + pad + "   pos=[" + pp.value[0].toFixed(1) + "," + pp.value[1].toFixed(1) + "] keys=" + pp.numKeys;
                    } catch (e2) {}
                    try {
                        var rr = L.sourceRectAtTime(t, false);
                        var p1 = L.sourcePointToComp([rr.left, rr.top]);
                        var p2 = L.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
                        line += "\n" + pad + "   rect t=" + Math.min(p1[1], p2[1]).toFixed(1) +
                                " b=" + Math.max(p1[1], p2[1]).toFixed(1) +
                                " w=" + Math.abs(p2[0] - p1[0]).toFixed(1) +
                                " h=" + Math.abs(p2[1] - p1[1]).toFixed(1);
                    } catch (e3) {}
                    log(line);
                }
            }
            if (depth < 2 && L.source instanceof CompItem) {
                log(pad + "  [into " + L.source.name + "]");
                scan(L.source, comp, Math.min(t, L.source.duration - 0.01), pad + "    ", depth + 1);
            }
        }
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        for (var c = 0; c < COMPS.length; c++) {
            var comp = findComp(P + COMPS[c]);
            log("\n===== " + COMPS[c] + " =====");
            if (!comp) { log("NOT FOUND"); continue; }
            var t = Math.min(FR[COMPS[c]] / comp.frameRate, comp.duration - 0.01);
            comp.time = t;
            log("(t=" + t.toFixed(2) + "s of " + comp.duration.toFixed(2) + ")");
            scan(comp, comp, t, "  ", 0);
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
