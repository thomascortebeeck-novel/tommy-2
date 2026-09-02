// 0826 counter-overlap fix, take 3 - RA_2 only. The row slides in ~16s and out
// near the end, so sample 24 times across the label's life and use the time
// where the counter ink is LEFTMOST (= settled, on-card) for both dx and clamp.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_ra2b_out.txt";
    var res = [];
    var PKG = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var LANGS = ["NL", "DE", "IT", "ES", "FR", "RU"];
    var GAP = 45;
    function findComp(frag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    function inkComp(ly, t) {
        ly.containingComp.time = t; // sourcePointToComp evaluates at CURRENT time
        var r = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([r.left, r.top]);
        var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        return { left: Math.min(p1[0], p2[0]), right: Math.max(p1[0], p2[0]) };
    }
    try {
        for (var g = 0; g < LANGS.length; g++) {
            var LG = LANGS[g];
            try {
                var aep = new File(PKG + LG + "_WL_AMF_2026_360 Tree_Connect pillar.aep");
                if (!aep.exists) { res.push(LG + ": AEP MISSING"); continue; }
                app.open(aep);
                var comp = findComp("Range Analyzer_2");
                var label = comp.layer(18), ctr = comp.layer(19);
                var t0 = label.inPoint, t1 = Math.min(label.outPoint, comp.duration);
                var ts = t0, bestL = 1e9;
                for (var s = 0; s <= 24; s++) {
                    var tt = t0 + (t1 - t0) * s / 24;
                    var cl = inkComp(ctr, tt).left;
                    if (cl < bestL) { bestL = cl; ts = tt; }
                }
                var lk = inkComp(label, ts), ck = inkComp(ctr, ts);
                var dx = (lk.right + GAP) - ck.left;
                var info = " (ts=" + ts.toFixed(1) + " labelR=" + Math.round(lk.right) + " counterL=" + Math.round(ck.left) + " counterR=" + Math.round(ck.right) + ")";
                if (dx <= 0) { res.push(LG + " RA2: gap ok" + info); app.project.save(); res.push(LG + ": saved"); continue; }
                var posP = ctr.property("ADBE Transform Group").property("ADBE Position");
                if (posP.expressionEnabled) { res.push(LG + " RA2: pos expression, MANUAL" + info); continue; }
                var mRight = 1949;
                var m = ctr.trackMatteLayer;
                if (m) { try { mRight = Math.min(mRight, inkComp(m, ts).right - 20); } catch (eM) {} }
                var clamped = "";
                if (ck.right + dx > mRight) { var d2 = Math.max(0, mRight - ck.right); clamped = " CLAMPED from " + Math.round(dx); dx = d2; }
                if (dx < 1) { res.push(LG + " RA2: no room" + info + clamped); continue; }
                if (posP.numKeys > 0) {
                    for (var k = 1; k <= posP.numKeys; k++) {
                        var kv = posP.keyValue(k);
                        posP.setValueAtKey(k, kv.length > 2 ? [kv[0] + dx, kv[1], kv[2]] : [kv[0] + dx, kv[1]]);
                    }
                } else {
                    var pv = posP.value;
                    posP.setValue(pv.length > 2 ? [pv[0] + dx, pv[1], pv[2]] : [pv[0] + dx, pv[1]]);
                }
                res.push(LG + " RA2: shifted +" + Math.round(dx) + "px" + info + clamped);
                app.project.save();
                res.push(LG + ": saved");
            } catch (eL) { res.push(LG + ": ERROR " + eL.toString()); }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
