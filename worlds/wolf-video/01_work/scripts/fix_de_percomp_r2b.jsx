// fix_de_percomp_r2b.jsx - repair two overflows the previous pass created.
//
// Widening a centre-justified BOX text layer grows the box to the RIGHT: the
// text re-centres inside the wider box, so the ink centre moves with it. Both
// widened layers ended up running off the right of the 2160-wide comp:
//   Range Analyzer_4 L4  ink 1932.9 wide, r=2351.8   (off-frame)
//   TecDoc_4       L9    ink 1601.8 wide, r=2143.3   (centre 1342 vs 1080)
//
// Fixes:
//  * RA_4: ALL CAPS at 140pt simply does not fit one line inside the comp
//    (1933 px of ink against ~1780 px of usable width). Julissa asked for caps
//    and for the line to "move higher so it doesn't overlap" - she did NOT ask
//    for one line. So restore the original box, keep the two lines, and move the
//    layer up until it clears its neighbour.
//  * TecDoc_4: keep the wider box (V1's widest line was 1580, which needs it)
//    and shift the layer left by the measured centre error.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_percomp_r2b_out.txt";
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
    function td(ly) { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]),
                 cx: (p1[0] + p2[0]) / 2 };
    }
    function shift(ly, comp, t, dx, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var b = rectC(ly, comp, t), probe = 100;
        function bump(ax, d) {
            if (pos.numKeys === 0) {
                var v = pos.value;
                var nv = [v[0], v[1], v[2] === undefined ? 0 : v[2]];
                nv[ax] += d; pos.setValue(nv);
            } else {
                for (var k = 1; k <= pos.numKeys; k++) {
                    var kv = pos.keyValue(k);
                    var n2 = [kv[0], kv[1], kv[2] === undefined ? 0 : kv[2]];
                    n2[ax] += d; pos.setValueAtTime(pos.keyTime(k), n2);
                }
            }
        }
        if (dx) {
            bump(0, probe);
            var perX = (rectC(ly, comp, t).l - b.l) / probe;
            if (Math.abs(perX) < 1e-6) { bump(0, -probe); log("      x calib FAIL"); }
            else bump(0, dx / perX - probe);
        }
        if (dy) {
            var b2 = rectC(ly, comp, t);
            bump(1, probe);
            var perY = (rectC(ly, comp, t).t - b2.t) / probe;
            if (Math.abs(perY) < 1e-6) { bump(1, -probe); log("      y calib FAIL"); }
            else bump(1, dy / perY - probe);
        }
    }
    function layerByText(comp, re) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i), p = null;
            try { p = L.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
            if (p && re.test(String(p.value.text || ""))) return L;
        }
        return null;
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // ---- Range Analyzer_4: caps stays, back to 2 lines, move clear ----
        var c = findComp(P + "Range Analyzer_4"), t = 232 / 25;
        var L4 = c.layer(4), L5 = c.layer(5);
        log("\n== Range Analyzer_4 ==");
        var v4 = td(L4).value;
        v4.boxTextSize = [1285.9, v4.boxTextSize[1]];   // the original box
        td(L4).setValue(v4);
        var r4 = rectC(L4, c, t), r5 = rectC(L5, c, t);
        log("   box restored: L4 t=" + r4.t.toFixed(1) + " b=" + r4.b.toFixed(1) +
            " w=" + r4.w.toFixed(1) + " l=" + r4.l.toFixed(1) + " r=" + r4.r.toFixed(1) +
            "   L5 t=" + r5.t.toFixed(1) + " overlap=" + (r4.b - r5.t).toFixed(1));
        var need = (r4.b - r5.t) + 18;                  // 18 px of clearance
        if (need > 0) {
            shift(L4, c, t, 0, -need);
            r4 = rectC(L4, c, t);
            log("   moved up " + need.toFixed(1) + " -> t=" + r4.t.toFixed(1) +
                " b=" + r4.b.toFixed(1) + " overlap=" + (r4.b - r5.t).toFixed(1));
        }
        log("   L4 caps=" + td(L4).value.fontCapsOption + " (11014 = ALL CAPS)");

        // ---- TecDoc_4: re-centre the widened paragraph ----
        c = findComp(P + "TecDoc_4"); t = 352 / 25;
        log("\n== TecDoc_4 ==");
        var tl = layerByText(c, /Vertrag mit TecAlliance/i);
        var rt = rectC(tl, c, t);
        log("   before: l=" + rt.l.toFixed(1) + " r=" + rt.r.toFixed(1) +
            " cx=" + rt.cx.toFixed(1) + " (target 1080)");
        shift(tl, c, t, 1080 - rt.cx, 0);
        rt = rectC(tl, c, t);
        log("   after : l=" + rt.l.toFixed(1) + " r=" + rt.r.toFixed(1) +
            " cx=" + rt.cx.toFixed(1) + " w=" + rt.w.toFixed(1));

        // ---- sanity: nothing else may cross the comp edges ----
        log("\n== edge check on the comps touched this round ==");
        var CH = [["Range Analyzer_4", 232, [4, 5]], ["Market Analyzer_3", 32, [20]],
                  ["TecDoc_4", 352, [9]], ["Reco Tool_1", 250, [6]], ["API Feed_1", 160, [10]]];
        for (var i = 0; i < CH.length; i++) {
            var cc = findComp(P + CH[i][0]), tt = CH[i][1] / 25;
            for (var k = 0; k < CH[i][2].length; k++) {
                var ly = cc.layer(CH[i][2][k]);
                if (!ly.enabled) { log("   " + CH[i][0] + " L" + CH[i][2][k] + " disabled"); continue; }
                var rr = rectC(ly, cc, tt);
                log("   " + CH[i][0] + " L" + CH[i][2][k] + " l=" + rr.l.toFixed(1) +
                    " r=" + rr.r.toFixed(1) + (rr.l < 100 || rr.r > 2060 ? "  ** NEAR/OVER EDGE **" : "  ok"));
            }
        }
        app.project.save();
        log("\nSAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
