// fix_de_percomp_r2e.jsx - correct the Market Analyzer_4 headline move.
//
// L13 is parented to L12, so the r2d nudge meant to close the gap between them
// moved BOTH: the gap stayed at 72.3 and the whole headline slid 14.4 px down,
// cutting the clearance over the white card from 18 px to 3.5. Closing that gap
// is not reachable by moving either layer, so drop the attempt.
//
// Instead lift the block 20 px. Julissa asked for a headline that does not
// overlap the card; a lift buys clearance at no cost in size, where another
// shrink would take the headline to 79 % of the delivered size and Wolf's other
// standing note on this project is that the type is too small already.
// Net against the r2c state: -20 px.  Clearance 18 -> 38 px.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_percomp_r2e_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";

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
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) };
    }
    function shift(ly, comp, t, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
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
        var b0 = rectC(ly, comp, t);
        bump(100);
        var per = (rectC(ly, comp, t).t - b0.t) / 100;
        if (Math.abs(per) < 1e-6) { bump(-100); log("      y calib FAIL"); return; }
        bump(dy / per - 100);
    }

    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        var c = findComp(P + "Market Analyzer_4"), t = 123 / c.frameRate;
        var a4 = c.layer(12), b4 = c.layer(13), card = c.layer(19);
        var cardTop = rectC(card, c, t).t;
        var ra = rectC(a4, c, t), rb = rectC(b4, c, t);
        log("\n===== Market Analyzer_4 @f123 =====");
        log("   before: L12 t=" + ra.t.toFixed(1) + " b=" + ra.b.toFixed(1) +
            "   L13 t=" + rb.t.toFixed(1) + " b=" + rb.b.toFixed(1) +
            "   card top=" + cardTop.toFixed(1) + "  clearance=" + (cardTop - rb.b).toFixed(1));

        shift(a4, c, t, -34.5);           // undo the +14.5, then lift 20
        ra = rectC(a4, c, t); rb = rectC(b4, c, t);
        log("   after : L12 t=" + ra.t.toFixed(1) + " b=" + ra.b.toFixed(1) +
            "   L13 t=" + rb.t.toFixed(1) + " b=" + rb.b.toFixed(1) +
            "   clearance=" + (cardTop - rb.b).toFixed(1));
        log("   (L13 moved with L12 - it is parented to it, which is the bug this fixes)");
        log("   gap L12->L13 = " + (rb.t - ra.b).toFixed(1) + " (delivered 57.8; not reachable");
        log("    by moving either layer, since they move together - left as is)");

        app.project.save();
        log("\nSAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d2 = new File(out + ".done"); d2.open("w"); d2.write("1"); d2.close();
})();
