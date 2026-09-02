// FR surgical fixes, part 2. (a) MA_5 sentence-capitalization via Source-Text
// KEYFRAME search (static .value search found nothing). (b) Deep-probe the
// AF_3 pill chain: trackMatteLayer of L22-24 and the full 'Text bars' shape
// tree, so the SOLUTION ALTERNATIVE clip can be fixed on real geometry.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_prio2_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    function esc(s) { return ("" + s).replace(/\r/g, "\\r").replace(/\n/g, "\\n"); }
    function findComp(frag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (eC) {}
        if (needOpen) app.open(new File(AEP));

        // ---- (a) MA_5 capitalization, keyframe-aware ----
        var fixed = 0;
        for (var i2 = 1; i2 <= app.project.numItems; i2++) {
            var it3 = app.project.item(i2);
            if (!(it3 instanceof CompItem)) continue;
            for (var L2 = 1; L2 <= it3.numLayers; L2++) {
                var ly2 = it3.layer(L2);
                var pp = null;
                try { pp = ly2.property("ADBE Text Properties").property("ADBE Text Document"); } catch (eT) {}
                if (!pp) continue;
                var nk = 0; try { nk = pp.numKeys; } catch (eK) {}
                if (nk > 0) {
                    for (var k = 1; k <= nk; k++) {
                        var dv = null;
                        try { dv = pp.keyValue(k); } catch (eKV) { continue; }
                        if (dv && dv.text && dv.text.substr(0, 27) === "une planification factuelle") {
                            dv.text = "U" + dv.text.substr(1);
                            pp.setValueAtKey(k, dv);
                            fixed++;
                            res.push("MA5 cap: comp '" + esc(it3.name).substr(0, 45) + "' L" + L2 + " K" + k);
                        }
                    }
                } else {
                    var dd = null;
                    try { dd = pp.value; } catch (eV) { continue; }
                    if (dd && dd.text && dd.text.substr(0, 27) === "une planification factuelle") {
                        dd.text = "U" + dd.text.substr(1);
                        pp.setValue(dd);
                        fixed++;
                        res.push("MA5 cap (static): comp '" + esc(it3.name).substr(0, 45) + "' L" + L2);
                    }
                }
            }
        }
        res.push("MA5 fixed=" + fixed);
        if (fixed > 0) { app.project.save(); res.push("SAVED"); }

        // ---- (b) pill probe (read-only) ----
        var c3 = findComp("API Feed_3");
        for (var L = 22; L <= 25; L++) {
            var ly = c3.layer(L);
            var tmName = "?";
            try { tmName = ly.trackMatteLayer ? (ly.trackMatteLayer.index + ":'" + esc(ly.trackMatteLayer.name).substr(0, 25) + "'") : "none"; } catch (eM) { tmName = "n/a"; }
            res.push("L" + L + " '" + esc(ly.name).substr(0, 25) + "' matte=" + tmName);
        }
        // walk 'Text bars' shape tree
        var tb = c3.layer(25);
        function walk(grp, depth, path) {
            for (var gi = 1; gi <= grp.numProperties; gi++) {
                var p = grp.property(gi);
                var nm = p.name, mn = p.matchName;
                if (mn === "ADBE Vector Shape - Rect") {
                    var szp = p.property("ADBE Vector Rect Size");
                    var pop = p.property("ADBE Vector Rect Position");
                    res.push(path + "/RECT size=[" + szp.value.toString() + "] szKeys=" + szp.numKeys
                        + " pos=[" + pop.value.toString() + "] posKeys=" + pop.numKeys);
                } else if (mn === "ADBE Vector Transform Group") {
                    try {
                        res.push(path + "/xf pos=[" + p.property("ADBE Vector Position").value.toString()
                            + "] scale=[" + p.property("ADBE Vector Scale").value.toString() + "]");
                    } catch (eX) {}
                } else if (p.numProperties !== undefined && depth < 5) {
                    walk(p, depth + 1, path + "/" + esc(nm).substr(0, 20));
                }
            }
        }
        walk(tb.property("ADBE Root Vectors Group"), 0, "TB");
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d9 = new File(out + ".done"); d9.open("w"); d9.write("done"); d9.close();
    } catch (eW) {}
})();
