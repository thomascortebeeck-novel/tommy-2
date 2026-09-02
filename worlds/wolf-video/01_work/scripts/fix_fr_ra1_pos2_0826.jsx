// FR RA_1 pass 6 - L5 subtitle, whose Position is KEYFRAMED (2 keys = the
// slide-in). Setting a static value would destroy the animation, so EVERY key
// is shifted by the same delta: the slide moves as a whole and its timing,
// easing and travel distance are untouched.
// Delta: +41 comp px down, from ink measured on delivered vs current frames.
// Self-calibrated in parent units, same as pass 5.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_ra1_pos2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    try {
        var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (e0) {}
        if (needOpen) app.open(new File(AEP));
        var comp = findComp("CAT+DATA_Range Analyzer_1");
        var T = 19.0;
        comp.time = T;
        var ly = comp.layer(5);
        var pp = ly.property("ADBE Transform Group").property("ADBE Position");
        var n = pp.numKeys;
        log("L5 position keys=" + n);
        if (n === 0) throw new Error("expected keyframes on L5 position");

        // calibrate comp px per parent unit using the LAST key's value
        var last = pp.keyValue(n);
        var before = ly.sourcePointToComp([0, 0])[1];
        pp.setValueAtKey(n, [last[0], last[1] + 100, last.length > 2 ? last[2] : 0]);
        var after = ly.sourcePointToComp([0, 0])[1];
        var perUnit = (after - before) / 100.0;
        pp.setValueAtKey(n, last); // restore
        log("calib: " + perUnit.toFixed(4) + " comp px per unit");
        if (Math.abs(perUnit) < 0.01) throw new Error("calibration failed");

        var units = 41 / perUnit;
        for (var k = 1; k <= n; k++) {
            var v = pp.keyValue(k);
            var t = pp.keyTime(k);
            pp.setValueAtKey(k, [v[0], v[1] + units, v.length > 2 ? v[2] : 0]);
            log("  key" + k + " t=" + t.toFixed(2) + "s y " + v[1].toFixed(2) + " -> " + pp.keyValue(k)[1].toFixed(2));
        }
        comp.time = T;
        var moved = ly.sourcePointToComp([0, 0])[1] - before;
        log("settled shift measured = " + moved.toFixed(1) + " comp px (wanted 41)");
        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
