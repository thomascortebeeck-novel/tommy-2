// fix_es_connect_r2c.jsx - ES round 2, third pass: repair the TecDoc_4 headline.
//
// Pass 1 closed the "line spacing" gap by moving L5 (the navy line) UP 46 px.
// The render shows its top SHEARED OFF: h 68 -> 51 at unchanged width 1506,
// with the top pinned at y=727 on every frame sampled (f188/200/230/280/340).
// A constant clip line across the whole clip is a static matte edge, not a
// reveal still in flight -- the revealed band simply starts at y=727 and the
// layer was pushed above it.
//
// This is the rule in CLAUDE.md and the playbook, paid for again: a
// matte-revealed layer must NOT be moved. So restore L5 and take the same
// 46 px out of the other side by moving L4 DOWN. L4 is not governed by that
// matte (it renders fully at y=613, far above the band), and at 659-726 it
// still clears the edge.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_es_connect_r2c_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "ES_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) };
    }
    function shiftY(ly, comp, t, dyComp, tag) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var before = rectC(ly, comp, t).t;
        var probe = 100;
        function bump(d) {
            if (pos.numKeys === 0) {
                var v = pos.value;
                pos.setValue([v[0], v[1] + d, v[2] === undefined ? 0 : v[2]]);
            } else {
                for (var k = 1; k <= pos.numKeys; k++) {
                    var kv = pos.keyValue(k);
                    pos.setValueAtTime(pos.keyTime(k), [kv[0], kv[1] + d, kv[2] === undefined ? 0 : kv[2]]);
                }
            }
        }
        bump(probe);
        var perUnit = (rectC(ly, comp, t).t - before) / probe;
        if (Math.abs(perUnit) < 1e-6) { bump(-probe); log("    " + tag + " calibration FAILED"); return; }
        bump(dyComp / perUnit - probe);
        log("    " + tag + " perUnit=" + perUnit.toFixed(4) + " wanted=" + dyComp.toFixed(1) +
            " got=" + (rectC(ly, comp, t).t - before).toFixed(1));
    }
    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        var c = findComp(P + "TecDoc_4"), t = 188 / 25;
        var r4 = rectC(c.layer(4), c, t), r5 = rectC(c.layer(5), c, t);
        log("before: L4 top=" + r4.t.toFixed(1) + " bot=" + r4.b.toFixed(1) +
            "  L5 top=" + r5.t.toFixed(1) + " h=" + r5.h.toFixed(1) +
            "  pitch=" + (r5.t - r4.t).toFixed(1));

        shiftY(c.layer(5), c, t, 46, "L5 restore(+46)");   // back to its matte band
        shiftY(c.layer(4), c, t, 46, "L4 down   (+46)");   // take the gap from above

        r4 = rectC(c.layer(4), c, t); r5 = rectC(c.layer(5), c, t);
        log("after : L4 top=" + r4.t.toFixed(1) + " bot=" + r4.b.toFixed(1) +
            "  L5 top=" + r5.t.toFixed(1) +
            "  pitch=" + (r5.t - r4.t).toFixed(1) +
            "  gap=" + (r5.t - r4.b).toFixed(1));
        log("L5 top must be >= 727 (matte band edge): " + (r5.t >= 727 ? "OK" : "STILL CLIPPED"));

        app.project.save();
        log("SAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
