// probe_de_ra4_matte.jsx - identify what is clipping DE Range Analyzer_4's
// "groessere Abdeckung" line, and what else shares that matte.
//
// The main probe established the shape of the problem: L5 is alpha-matte
// revealed (matte=5013) and PARENTED to L4, its box is already 1550 units and
// its ink reaches x=1887.6, yet only 338..1804 renders. So neither the box nor
// the comp edge is the bound - a matte is, and it was drawn for the ENGLISH
// phrase "higher coverage", which is far shorter than "groessere Abdeckung".
//
// Before touching it: AE 2023+ lets any layer be the matte, so the matte is NOT
// necessarily the layer directly above. Read trackMatteLayer explicitly.
// Layers revealed by an alpha matte must not be MOVED (the reveal is geometry
// tuned and lines vanish), so knowing the matte's own geometry decides whether
// the fix is to widen the matte or to shrink the text into it.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var out = REPO + "/01_work/probe_de_ra4_matte_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function rect(ly, comp, t) {
        try {
            comp.time = t;
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            return "l=" + Math.min(p1[0], p2[0]).toFixed(1) + " r=" + Math.max(p1[0], p2[0]).toFixed(1) +
                   " t=" + Math.min(p1[1], p2[1]).toFixed(1) + " b=" + Math.max(p1[1], p2[1]).toFixed(1);
        } catch (e) { return "rect-fail"; }
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e0) {}
        app.open(new File(SRC + want));
        var comp = findComp("DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_Range Analyzer_4");
        if (!comp) { log("COMP NOT FOUND"); }
        else {
            var t = 300 / comp.frameRate;
            comp.time = t;
            log("comp " + comp.name + " t=" + t.toFixed(3));
            for (var i = 1; i <= comp.numLayers; i++) {
                var ly = comp.layer(i);
                var s = "L" + i + " '" + ly.name + "' en=" + ly.enabled;
                try { s += " matteType=" + ly.trackMatteType; } catch (e1) {}
                try {
                    if (ly.trackMatteLayer) s += " matteLayer=L" + ly.trackMatteLayer.index +
                                                 " '" + ly.trackMatteLayer.name + "'";
                    else s += " matteLayer=none";
                } catch (e2) { s += " matteLayer=?"; }
                try { s += " isMatte=" + ly.isTrackMatte; } catch (e3) {}
                try { if (ly.parent) s += " parent=L" + ly.parent.index; } catch (e4) {}
                s += "\n     " + rect(ly, comp, t);
                // masks clip too, and a mask is invisible in a rect dump
                try {
                    var mg = ly.property("ADBE Mask Parade");
                    if (mg && mg.numProperties > 0) {
                        s += "\n     MASKS=" + mg.numProperties;
                        for (var m = 1; m <= mg.numProperties; m++) {
                            var mk = mg.property(m);
                            var shp = mk.property("ADBE Mask Shape").value;
                            var v = shp.vertices, minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
                            for (var q = 0; q < v.length; q++) {
                                if (v[q][0] < minx) minx = v[q][0];
                                if (v[q][0] > maxx) maxx = v[q][0];
                                if (v[q][1] < miny) miny = v[q][1];
                                if (v[q][1] > maxy) maxy = v[q][1];
                            }
                            s += "\n       mask" + m + " '" + mk.name + "' mode=" + mk.maskMode +
                                 " x " + minx.toFixed(1) + ".." + maxx.toFixed(1) +
                                 " y " + miny.toFixed(1) + ".." + maxy.toFixed(1) +
                                 " keys=" + mk.property("ADBE Mask Shape").numKeys;
                        }
                    }
                } catch (e5) {}
                log(s);
            }
        }
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e6) {}
        log("\nMATTE-PROBE-OK");
    } catch (e) {
        log("EXCEPTION: " + e.toString() + " line " + (e.line || "?"));
    }
    var fo = new File(out);
    fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
