// FR RA_1 pass 5 - vertical alignment, the last delta.
// Ink measured off the rendered frames (delivered vs current) says:
//   L6 (title, NO track matte)     sits 18 comp px too LOW  -> shift -18
//   L5 (subtitle, ALPHA matted)    sits 41 comp px too HIGH -> shift +41
// after which L6 lands 878-1369 and L5 1423-1648, i.e. the delivered geometry
// and the delivered 54 px gap between them.
// Sizes are already exact (every line within 1-2 px of delivered ink width).
// Position is PARENT-space, so the shift is self-calibrated (probe +100 units,
// measure the comp-px delta, apply the remainder) rather than assumed 1:1.
// L5 is matte-revealed, so its reveal MUST be re-checked mid-animation on the
// render, not just on the settled last frame.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_ra1_pos_out.txt";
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
        if (!comp) throw new Error("RA_1 not found");
        var T = 19.0;
        comp.time = T;

        var jobs = [[6, -18], [5, 41]];
        for (var j = 0; j < jobs.length; j++) {
            var li = jobs[j][0], wantComp = jobs[j][1];
            var ly = comp.layer(li);
            var pp = ly.property("ADBE Transform Group").property("ADBE Position");
            if (pp.numKeys > 0) { log("L" + li + " SKIPPED - position is KEYFRAMED (" + pp.numKeys + " keys)"); continue; }
            var p0 = pp.value;
            var probeSrc = [0, 0];
            var before = ly.sourcePointToComp(probeSrc)[1];
            pp.setValue([p0[0], p0[1] + 100, p0.length > 2 ? p0[2] : 0]);
            var after = ly.sourcePointToComp(probeSrc)[1];
            var perUnit = (after - before) / 100.0;
            pp.setValue(p0); // restore before applying the real shift
            if (Math.abs(perUnit) < 0.01) { log("L" + li + " CALIB FAILED (perUnit=" + perUnit + ") - not moved"); continue; }
            var units = wantComp / perUnit;
            pp.setValue([p0[0], p0[1] + units, p0.length > 2 ? p0[2] : 0]);
            var moved = ly.sourcePointToComp(probeSrc)[1] - before;
            log("L" + li + " perUnit=" + perUnit.toFixed(4) + " comp px/unit; wanted " + wantComp +
                " comp px -> " + units.toFixed(2) + " units; measured " + moved.toFixed(1) +
                "; pos " + p0[1].toFixed(2) + " -> " + pp.value[1].toFixed(2));
        }
        app.project.save();
        log("SAVED - verify reveal mid-animation AND at the settled frame");
    } catch (eAll) { log("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
