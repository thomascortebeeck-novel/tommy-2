// Probe the FR aep: dump every text layer of the 4 priority comps
// (API Feed_2/_3/_4, Market Analyzer_5) - index, name, text, size, box flag,
// position type - so the surgical fix script can address layers precisely.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_fr_0826b_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    var FRAGS = ["API Feed_2", "API Feed_3", "API Feed_4", "Market Analyzer_5"];
    function esc(s) {
        return ("" + s).replace(/\r/g, "\\r").replace(/\n/g, "\\n").replace(/\x03/g, "\\x03");
    }
    try {
        var needOpen = true;
        try {
            if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false;
        } catch (eC) {}
        if (needOpen) app.open(new File(AEP));
        for (var g = 0; g < FRAGS.length; g++) {
            var frag = FRAGS[g];
            var comp = null;
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) { comp = it; break; }
            }
            if (!comp) { res.push("== " + frag + ": NOT FOUND"); continue; }
            res.push("== " + comp.name + " (id " + comp.id + ", " + comp.width + "x" + comp.height + ", dur " + comp.duration.toFixed(2) + ")");
            for (var L = 1; L <= comp.numLayers; L++) {
                var ly = comp.layer(L);
                var isText = false;
                try { isText = (ly.property("ADBE Text Properties") !== null && ly.property("ADBE Text Properties").property("ADBE Text Document") !== null); } catch (eT) {}
                if (!isText) continue;
                var td = null, txt = "", sz = "?", box = "?", fnt = "?";
                var stP = ly.property("ADBE Text Properties").property("ADBE Text Document");
                try { td = stP.value; txt = td.text; sz = td.fontSize; box = td.boxText; fnt = td.font; } catch (eV) {}
                var nk = 0; try { nk = stP.numKeys; } catch (eK) {}
                var sc = "?";
                try { sc = ly.property("ADBE Transform Group").property("ADBE Scale").value.toString(); } catch (eS) {}
                var mt = "";
                try { if (ly.hasTrackMatte) mt = " MATTED"; } catch (eM) {}
                res.push("L" + L + " '" + esc(ly.name).substr(0, 30) + "' sz=" + sz + " box=" + box + " keys=" + nk
                    + " scale=[" + sc + "]" + mt + " font=" + fnt);
                res.push("    text='" + esc(txt).substr(0, 140) + "'");
            }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
