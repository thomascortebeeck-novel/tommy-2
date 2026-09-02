// Revert RA_3 counter (L6) to its ORIGINAL position: net applied tonight was
// -428 units in every language (fix2 shift minus ra3b over-correction), and the
// original settled state had NO overlap. +428 back, then report settled geometry.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/revert_ra3_out.txt";
    var res = [];
    var PKG = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var NET = { NL: 428, DE: 428, IT: 428, ES: 428, RU: 428 };
    var TL = 2.6;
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
    try {
        for (var LG in NET) {
            if (!NET.hasOwnProperty(LG)) continue;
            try {
                var aep = new File(PKG + LG + "_WL_AMF_2026_360 Tree_Connect pillar.aep");
                app.open(aep);
                var ra3 = findComp("Range Analyzer_3");
                var ctr = ra3.layer(6);
                var posP = ctr.property("ADBE Transform Group").property("ADBE Position");
                var dx = NET[LG];
                if (posP.numKeys > 0) {
                    for (var k = 1; k <= posP.numKeys; k++) {
                        var kv = posP.keyValue(k);
                        posP.setValueAtKey(k, kv.length > 2 ? [kv[0] + dx, kv[1], kv[2]] : [kv[0] + dx, kv[1]]);
                    }
                } else {
                    var pv = posP.value;
                    posP.setValue(pv.length > 2 ? [pv[0] + dx, pv[1], pv[2]] : [pv[0] + dx, pv[1]]);
                }
                var lk = inkComp(ra3.layer(5), TL), ck = inkComp(ctr, TL);
                res.push(LG + " RA3 reverted: labelR=" + Math.round(lk.right) + " counterL=" + Math.round(ck.left)
                    + " gap=" + Math.round(ck.left - lk.right) + " counterR=" + Math.round(ck.right));
                app.project.save();
                res.push(LG + ": saved");
            } catch (eL) { res.push(LG + ": ERROR " + eL.toString()); }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
