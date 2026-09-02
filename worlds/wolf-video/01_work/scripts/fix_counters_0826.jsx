// 0826 counter-overlap fix, take 2. The counters' track matte is the STATIC
// rounded card (shared clip region, 0 position keys) - not a reveal wipe - so
// moving the counter inside the card is safe. Measure at the label layer's
// MID-LIFE (settled; duration-1 catches the slide-out and gave bogus numbers).
// For each language x {RA_2: label L18 counter L19, RA_3: label L5 counter L6}:
// dx = labelInkRight + 45 - counterInkLeft; shift counter by dx if > 0.
// Guards: counter position not expression-driven; matte static; stays inside card.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_counters_out.txt";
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
        var r = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([r.left, r.top]);
        var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        return { left: Math.min(p1[0], p2[0]), right: Math.max(p1[0], p2[0]) };
    }
    function fixRow(comp, li, ci, tag) {
        var label = comp.layer(li), ctr = comp.layer(ci);
        var t = label.inPoint + (label.outPoint - label.inPoint) * 0.5;
        var lk = inkComp(label, t), ck = inkComp(ctr, t);
        var dx = (lk.right + GAP) - ck.left;
        var info = " (t=" + t.toFixed(1) + " labelR=" + Math.round(lk.right) + " counterL=" + Math.round(ck.left) + " counterR=" + Math.round(ck.right) + ")";
        if (dx <= 0) return tag + ": gap ok" + info;
        var posP = ctr.property("ADBE Transform Group").property("ADBE Position");
        if (posP.expressionEnabled) return tag + ": counter position EXPRESSION-driven, MANUAL" + info;
        var m = ctr.trackMatteLayer;
        var mRight = 1949;
        if (m) {
            var mp = m.property("ADBE Transform Group").property("ADBE Position");
            if (mp.numKeys > 0) return tag + ": matte ANIMATED, MANUAL" + info;
            try { mRight = Math.min(mRight, inkComp(m, t).right - 20); } catch (eM) {}
        }
        var clamped = "";
        if (ck.right + dx > mRight) { var d2 = Math.max(0, mRight - ck.right); clamped = " CLAMPED from " + Math.round(dx); dx = d2; }
        if (dx < 1) return tag + ": no room" + info + clamped;
        if (posP.numKeys > 0) {
            for (var k = 1; k <= posP.numKeys; k++) {
                var kv = posP.keyValue(k);
                posP.setValueAtKey(k, kv.length > 2 ? [kv[0] + dx, kv[1], kv[2]] : [kv[0] + dx, kv[1]]);
            }
        } else {
            var pv = posP.value;
            posP.setValue(pv.length > 2 ? [pv[0] + dx, pv[1], pv[2]] : [pv[0] + dx, pv[1]]);
        }
        return tag + ": shifted +" + Math.round(dx) + "px" + info + clamped;
    }
    try {
        for (var g = 0; g < LANGS.length; g++) {
            var LG = LANGS[g];
            try {
                var aep = new File(PKG + LG + "_WL_AMF_2026_360 Tree_Connect pillar.aep");
                if (!aep.exists) { res.push(LG + ": AEP MISSING"); continue; }
                app.open(aep);
                var ra2 = findComp("Range Analyzer_2");
                if (ra2) res.push(fixRow(ra2, 18, 19, LG + " RA2"));
                var ra3 = findComp("Range Analyzer_3");
                if (ra3) res.push(fixRow(ra3, 5, 6, LG + " RA3"));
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
