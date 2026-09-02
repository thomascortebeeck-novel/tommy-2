// probe_ru_tecdoc1.jsx - list every text layer in RU TecDoc_1 (and one precomp
// level down) with its exact name, text, size and rect.
//
// Needed because apply_r2_spec's matchLayerName for this comp came from the EN
// master's layer name and does not exist in the delivered RU project. Pass 1
// also wrote a destructive setText here, so the CURRENT text matters more than
// what the deck says.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var out = [];
    function log(s) { out.push(s); }

    function td(ly) {
        try {
            var p = ly.property("ADBE Text Properties");
            if (!p) return null;
            return p.property("ADBE Text Document");
        } catch (e) { return null; }
    }

    try {
        var f = new File(SRC + "RU_WL_AMF_2026_360 Tree_Connect pillar.aep");
        app.open(f);
        var pr = app.project, comp = null;
        for (var i = 1; i <= pr.numItems; i++) {
            var it = pr.item(i);
            if (it instanceof CompItem && it.name.indexOf("TecDoc_1") >= 0 && it.name.indexOf("RU_") === 0) { comp = it; break; }
        }
        if (!comp) {
            for (var i2 = 1; i2 <= pr.numItems; i2++) {
                var it2 = pr.item(i2);
                if (it2 instanceof CompItem && it2.name.indexOf("TecDoc_1") >= 0) { log("candidate: " + it2.name); }
            }
            throw new Error("no RU TecDoc_1 comp found");
        }
        log("COMP " + comp.name + "  " + comp.width + "x" + comp.height);
        var t = 242 / comp.frameRate;

        function dump(host, label, tt) {
            for (var i = 1; i <= host.numLayers; i++) {
                var ly = host.layer(i);
                var tdp = td(ly);
                if (tdp) {
                    var v = tdp.value;
                    var r = { top: 0, left: 0, width: 0, height: 0 };
                    try { r = ly.sourceRectAtTime(tt, false); } catch (e) { }
                    log(label + " L" + i + " name=[" + ly.name + "]");
                    log("      text=[" + String(v.text).replace(/\r/g, " / ").replace(/\x03/g, " ~ ") + "]");
                    log("      font=" + v.font + " size=" + v.fontSize.toFixed(1) +
                        " caps=" + v.fontCapsOption + " boxText=" + (v.boxText ? "yes" : "no") +
                        (v.boxText ? (" box=" + v.boxTextSize[0].toFixed(1) + "x" + v.boxTextSize[1].toFixed(1)) : "") +
                        " keys=" + tdp.numKeys);
                    log("      rect x " + r.left.toFixed(1) + ".." + (r.left + r.width).toFixed(1) +
                        "  y " + r.top.toFixed(1) + ".." + (r.top + r.height).toFixed(1));
                } else if (ly.source && ly.source instanceof CompItem) {
                    log(label + " L" + i + " PRECOMP [" + ly.name + "] -> " + ly.source.name);
                    if (label.length < 6) dump(ly.source, label + "  >", tt - ly.startTime);
                } else {
                    log(label + " L" + i + " (non-text) [" + ly.name + "]");
                }
            }
        }
        dump(comp, "", t);
        pr.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e) {
        log("ERROR: " + e.toString());
    }

    var of = new File(REPO + "/01_work/probe_ru_tecdoc1.txt");
    of.encoding = "UTF-8";
    of.open("w");
    of.write(out.join("\n") + "\nPROBE-DONE");
    of.close();
})();
