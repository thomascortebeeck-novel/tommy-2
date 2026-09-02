// 0826 RA_3 counter correction. The first RA_3 shifts used the stale-time
// measurement and overshot (ES/RU counters now end past the card edge). Method:
// sample several settled times (count-up changes the number's width), align the
// counter's MIN left edge to labelR + 45, self-calibrating units-per-comp-px,
// then clamp the MAX right edge inside the card.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_ra3c_out.txt";
    var res = [];
    var PKG = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var LANGS = ["NL", "DE", "IT", "ES", "RU"];
    var GAP = 45, TL = 2.6;
    var SAMPLES = [2.6];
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
    function extent(ly) {
        var minL = 1e9, maxR = -1e9;
        for (var s = 0; s < SAMPLES.length; s++) {
            var t = Math.min(SAMPLES[s], ly.outPoint - 0.1);
            var k = inkComp(ly, t);
            if (k.left < minL) minL = k.left;
            if (k.right > maxR) maxR = k.right;
        }
        return { left: minL, right: maxR };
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
                var ra3 = findComp("Range Analyzer_3");
                var label = ra3.layer(5), ctr = ra3.layer(6);
                var lk = inkComp(label, TL);
                var ce = extent(ctr);
                var need = (lk.right + GAP) - ce.left; // negative = pull left
                if (Math.abs(need) < 15) {
                    res.push(LG + " RA3: ok (labelR=" + Math.round(lk.right) + " counterL=" + Math.round(ce.left) + " counterR=" + Math.round(ce.right) + ")");
                    continue;
                }
                var posP = ctr.property("ADBE Transform Group").property("ADBE Position");
                bump(posP, 100);
                var ce2 = extent(ctr);
                var f = (ce2.left - ce.left) / 100;
                if (f < 0.05 || f > 5) { bump(posP, -100); res.push(LG + " RA3: implausible f=" + f.toFixed(3) + ", MANUAL"); continue; }
                var applied = 100;
                var remaining = (lk.right + GAP) - ce2.left;
                if (Math.abs(remaining) > 1) { var d2 = remaining / f; bump(posP, d2); applied += d2; }
                var ce3 = extent(ctr);
                var note = "";
                if (ce3.right > 1949) {
                    var back = (ce3.right - 1949) / f;
                    bump(posP, -back); applied -= back;
                    ce3 = extent(ctr); note = " CLAMPED";
                }
                res.push(LG + " RA3: applied " + Math.round(applied) + " units (f=" + f.toFixed(3)
                    + ") labelR=" + Math.round(lk.right) + " counterL " + Math.round(ce.left) + " -> " + Math.round(ce3.left)
                    + " counterR=" + Math.round(ce3.right) + note);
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
