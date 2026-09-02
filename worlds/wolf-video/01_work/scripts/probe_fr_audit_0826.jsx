// Probe text layers for the FR audit fix list (2026-08-26 pass 2).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_fr_audit_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    function esc(s) { return ("" + s).replace(/[\r\n\x03]/g, "|"); }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));

        var wanted = ["Market Analyzer_1", "Market Analyzer_4", "Range Analyzer_4", "Range Analyzer_6",
                      "Reco Tool_1", "Reco Tool_2", "Reco Tool_4", "TecDoc_1", "TecDoc_4", "TecDoc_5", "API Feed_5"];
        function dumpComp(c) {
            res.push("==== COMP " + c.name + " (" + c.width + "x" + c.height + ")");
            for (var L = 1; L <= c.numLayers; L++) {
                var ly = c.layer(L);
                var st = null;
                try { st = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (eT) {}
                if (!st) continue;
                var d = null; try { d = st.value; } catch (eV) {}
                var txt = d ? d.text : "?";
                var keyed = 0; try { keyed = st.numKeys; } catch (eK) {}
                var matte = "";
                try { if (ly.hasTrackMatte || (ly.trackMatteType && ly.trackMatteType !== TrackMatteType.NO_TRACK_MATTE)) matte = " MATTED"; } catch (eM) {}
                var sc = 100; try { sc = ly.property("ADBE Transform Group").property("ADBE Scale").value[0]; } catch (eS) {}
                var info = "L" + L + (keyed ? " K" + keyed : "") + matte + " sc" + sc.toFixed(0);
                if (d) {
                    info += " sz" + (d.fontSize ? d.fontSize.toFixed(1) : "?");
                    try { info += d.boxText ? (" BOX " + d.boxTextSize[0].toFixed(0) + "x" + d.boxTextSize[1].toFixed(0) + "@" + d.boxTextPos[0].toFixed(0) + "," + d.boxTextPos[1].toFixed(0)) : " PT"; } catch (eB) {}
                }
                res.push(info + " :: " + esc(txt).substring(0, 90));
            }
        }
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var w = 0; w < wanted.length; w++) {
                if (it.name.indexOf("CAT+DATA_" + wanted[w]) >= 0) { dumpComp(it); break; }
            }
        }
        // Global search for the REPRESENTANT text (incl. keyframes)
        res.push("==== SEARCH REPRESENTANT / 76 / PAYS");
        for (var j = 1; j <= app.project.numItems; j++) {
            var c2 = app.project.item(j);
            if (!(c2 instanceof CompItem)) continue;
            for (var L2 = 1; L2 <= c2.numLayers; L2++) {
                var ly2 = c2.layer(L2);
                var st2 = null;
                try { st2 = ly2.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e2) {}
                if (!st2) continue;
                var texts = [];
                try {
                    if (st2.numKeys > 0) { for (var k = 1; k <= st2.numKeys; k++) texts.push("K" + k + ":" + st2.keyValue(k).text); }
                    else texts.push(st2.value.text);
                } catch (e3) {}
                for (var t = 0; t < texts.length; t++) {
                    var up = texts[t].toUpperCase();
                    if (up.indexOf("PRÉSENTANT") >= 0 || up.indexOf("PRESENTANT") >= 0) {
                        res.push(c2.name + " | L" + L2 + " | " + esc(texts[t]).substring(0, 80));
                    }
                }
            }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
