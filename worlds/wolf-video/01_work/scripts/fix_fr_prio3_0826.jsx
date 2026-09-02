// FR surgical fixes, part 3.
// (a) AF_3 pills: 'SOLUTION ALTERNATIVE' is clipped by the 'Text bars' matte.
//     The bars are 2-vertex right-anchored stroked lines, equalized to 572 by
//     the NL/DE equal-width comment - narrower than FR's new text. Widen ALL
//     THREE bars (equality preserved) until the widest text has ~35px comp
//     left padding. Self-calibrating: probe-widen 100 local units, measure the
//     comp-space delta, apply the exact remainder.
// (b) MA_5 'une planification factuelle': previous exact-prefix search found
//     nothing; find it with indexOf across static AND keyframed text, log the
//     full text, capitalize only when at sentence start (offset 0 or after \r).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_prio3_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    var PAD = 35, TL = 4.5;
    function esc(s) { return ("" + s).replace(/\r/g, "\\r").replace(/\n/g, "\\n"); }
    function findComp(frag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    function inkComp(ly, t) {
        ly.containingComp.time = t;
        var r = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([r.left, r.top]);
        var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        return { left: Math.min(p1[0], p2[0]), right: Math.max(p1[0], p2[0]) };
    }
    function barPaths(slyr, names) {
        var root2 = slyr.property("ADBE Root Vectors Group");
        var out2 = [];
        for (var i = 0; i < names.length; i++) {
            out2.push(root2.property(names[i]).property("ADBE Vectors Group")
                .property("Path 1").property("ADBE Vector Shape"));
        }
        return out2;
    }
    function widenLeft(paths, d) { // extend left vertex by d local units
        for (var i = 0; i < paths.length; i++) {
            var sv = paths[i].value, vts = sv.vertices;
            var li = (vts[0][0] < vts[1][0]) ? 0 : 1;
            vts[li] = [vts[li][0] - d, vts[li][1]];
            sv.vertices = vts;
            paths[i].setValue(sv);
        }
    }
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (eC) {}
        if (needOpen) app.open(new File(AEP));

        // ---- (a) pills ----
        var c3 = findComp("API Feed_3");
        var bars = c3.layer(25);
        var paths = barPaths(bars, ["Shape 1", "Shape 2", "Shape 3"]);
        var t22 = inkComp(c3.layer(22), TL), t23 = inkComp(c3.layer(23), TL), t24 = inkComp(c3.layer(24), TL);
        var bk0 = inkComp(bars, TL); // union of the 3 equal bars = each bar's edges
        res.push("texts: REC " + Math.round(t22.left) + ".." + Math.round(t22.right)
            + "  ALT1 " + Math.round(t23.left) + ".." + Math.round(t23.right)
            + "  ALT2 " + Math.round(t24.left) + ".." + Math.round(t24.right));
        res.push("bars comp: " + Math.round(bk0.left) + ".." + Math.round(bk0.right));
        var minTextLeft = Math.min(t23.left, t24.left);
        var needComp = bk0.left - (minTextLeft - PAD); // >0 = must widen
        if (needComp > 2) {
            widenLeft(paths, 100);
            var bk1 = inkComp(bars, TL);
            var f = (bk0.left - bk1.left) / 100;
            res.push("probe f=" + f.toFixed(3));
            if (f < 0.05) { widenLeft(paths, -100); res.push("probe moved nothing, MANUAL"); }
            else {
                var rem = (bk1.left - (minTextLeft - PAD)) / f;
                widenLeft(paths, rem);
                var bk2 = inkComp(bars, TL);
                res.push("bars widened " + Math.round(100 + rem) + " local; comp now "
                    + Math.round(bk2.left) + ".." + Math.round(bk2.right)
                    + " (pad=" + Math.round(minTextLeft - bk2.left) + ")");
            }
        } else res.push("bars: no widening needed (need=" + Math.round(needComp) + ")");

        // ---- (b) MA_5 hunt ----
        var hits = 0, fixedN = 0;
        for (var i2 = 1; i2 <= app.project.numItems; i2++) {
            var it3 = app.project.item(i2);
            if (!(it3 instanceof CompItem)) continue;
            for (var L2 = 1; L2 <= it3.numLayers; L2++) {
                var ly2 = it3.layer(L2);
                var pp = null;
                try { pp = ly2.property("ADBE Text Properties").property("ADBE Text Document"); } catch (eT) {}
                if (!pp) continue;
                var nk = 0; try { nk = pp.numKeys; } catch (eK) {}
                var kmax = Math.max(1, nk);
                for (var k = 1; k <= kmax; k++) {
                    var dv = null;
                    try { dv = (nk > 0) ? pp.keyValue(k) : pp.value; } catch (eKV) { continue; }
                    if (!dv || !dv.text) continue;
                    var ix = dv.text.indexOf("planification factuelle");
                    if (ix < 0) continue;
                    hits++;
                    res.push("HIT comp='" + esc(it3.name).substr(0, 45) + "' L" + L2 + (nk > 0 ? " K" + k : " static")
                        + " text='" + esc(dv.text).substr(0, 120) + "'");
                    var ui = dv.text.lastIndexOf("une ", ix);
                    if (ui >= 0 && (ui === 0 || dv.text.charAt(ui - 1) === "\r" || dv.text.charAt(ui - 1) === "\n" || dv.text.charAt(ui - 1) === "\x03")) {
                        dv.text = dv.text.substr(0, ui) + "U" + dv.text.substr(ui + 1);
                        if (nk > 0) pp.setValueAtKey(k, dv); else pp.setValue(dv);
                        fixedN++;
                        res.push("  -> capitalized at " + ui);
                    }
                }
            }
        }
        res.push("MA5 hits=" + hits + " fixed=" + fixedN);
        app.project.save();
        res.push("SAVED");
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d9 = new File(out + ".done"); d9.open("w"); d9.write("done"); d9.close();
    } catch (eW) {}
})();
