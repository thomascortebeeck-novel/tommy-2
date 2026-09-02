// 0826 RA_2 counter shift, take 4 (self-calibrating). The counter's position is
// in PARENT space and the parent chain is scaled, so +160 position units moved it
// only ~60 comp px. Method, at the settled reviewer time t=17.24 with comp.time
// set: measure -> probe-bump +100 units -> measure again -> derive units-per-comp-px
// -> apply exact remainder -> verify. Also reports RA_3 final gaps (measure only).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_ra2c_out.txt";
    var res = [];
    var PKG = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var LANGS = ["NL", "DE", "IT", "ES", "RU", "FR"];
    var GAP = 45, T2 = 17.24, T3 = 2.6;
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
    function bump(posP, dx) {
        if (posP.numKeys > 0) {
            for (var k = 1; k <= posP.numKeys; k++) {
                var kv = posP.keyValue(k);
                posP.setValueAtKey(k, kv.length > 2 ? [kv[0] + dx, kv[1], kv[2]] : [kv[0] + dx, kv[1]]);
            }
        } else {
            var pv = posP.value;
            posP.setValue(pv.length > 2 ? [pv[0] + dx, pv[1], pv[2]] : [pv[0] + dx, pv[1]]);
        }
    }
    try {
        for (var g = 0; g < LANGS.length; g++) {
            var LG = LANGS[g];
            try {
                var aep = new File(PKG + LG + "_WL_AMF_2026_360 Tree_Connect pillar.aep");
                if (!aep.exists) { res.push(LG + ": AEP MISSING"); continue; }
                app.open(aep);
                var changed = false;
                var ra2 = findComp("Range Analyzer_2");
                var label = ra2.layer(18), ctr = ra2.layer(19);
                var lk = inkComp(label, T2), ck = inkComp(ctr, T2);
                var need = (lk.right + GAP) - ck.left;
                if (need <= 0) {
                    res.push(LG + " RA2: gap ok (labelR=" + Math.round(lk.right) + " counterL=" + Math.round(ck.left) + ")");
                } else {
                    var posP = ctr.property("ADBE Transform Group").property("ADBE Position");
                    bump(posP, 100);
                    var ck2 = inkComp(ctr, T2);
                    var f = (ck2.left - ck.left) / 100;
                    if (f < 0.05) {
                        bump(posP, -100);
                        res.push(LG + " RA2: probe moved nothing (f=" + f.toFixed(3) + "), MANUAL");
                    } else {
                        var remainingComp = (lk.right + GAP) - ck2.left;
                        var applied = 100;
                        if (Math.abs(remainingComp) > 1) { var d2 = remainingComp / f; bump(posP, d2); applied += d2; }
                        var ck3 = inkComp(ctr, T2);
                        var clampNote = "";
                        if (ck3.right > 1949) {
                            var back = (ck3.right - 1949) / f;
                            bump(posP, -back); applied -= back;
                            ck3 = inkComp(ctr, T2); clampNote = " CLAMPED";
                        }
                        changed = true;
                        res.push(LG + " RA2: applied " + Math.round(applied) + " units (f=" + f.toFixed(3)
                            + ") labelR=" + Math.round(lk.right) + " counterL " + Math.round(ck.left) + " -> " + Math.round(ck3.left)
                            + " counterR=" + Math.round(ck3.right) + clampNote);
                    }
                }
                var ra3 = findComp("Range Analyzer_3");
                var l3 = inkComp(ra3.layer(5), T3), c3 = inkComp(ra3.layer(6), T3);
                res.push(LG + " RA3 check: labelR=" + Math.round(l3.right) + " counterL=" + Math.round(c3.left)
                    + " gap=" + Math.round(c3.left - l3.right) + " counterR=" + Math.round(c3.right));
                if (changed) { app.project.save(); res.push(LG + ": saved"); }
                else res.push(LG + ": no change, not saved");
            } catch (eL) { res.push(LG + ": ERROR " + eL.toString()); }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
