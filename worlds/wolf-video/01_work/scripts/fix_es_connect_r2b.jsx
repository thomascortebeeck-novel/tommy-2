// fix_es_connect_r2b.jsx - ES round 2, corrective pass after fix_es_connect_r2.
//
// Three things pass 1 got wrong, all caught by measuring instead of trusting:
//
//  1. Range Analyzer_4 L4: switching to ALL CAPS grew the ink far more than the
//     ~10% estimated (lowercase x-height -> caps is nearer +25%), so it crossed
//     the 1285.9 box width and WRAPPED: w 1092.8 -> 856.0, h 115.6 -> 258.7.
//     Julissa asked for capitalisation, not a size change, and the sibling line
//     sits at the same size in a 1496.9-wide box -- so widen L4's box to match
//     its sibling rather than shrinking the text.
//  2/3. TecDoc_5's two white-box paragraphs were restored to V1's SIZE but with
//     a 1470 box, which makes them wider than V1 ever was (1481.8 vs 1441,
//     1455.7 vs 1386). V1's own ink width is the target, so search the box width
//     for it - keeping the line count, which is the thing that must not change.
//
// Box width is searched, not guessed: for box text the wrap is a step function
// of the box, so one measurement per candidate is the only honest way to land it.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_es_connect_r2b_out.txt";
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
    function td(ly) { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) };
    }
    function setBox(ly, w) {
        var v = td(ly).value;
        v.boxTextSize = [w, v.boxTextSize[1]];
        td(ly).setValue(v);
    }
    // how many rendered lines, from ink height and the comp-space line pitch
    function nLines(ly, comp, t) {
        var v = td(ly).value;
        var sc = ly.property("ADBE Transform Group").property("ADBE Scale").valueAtTime(t, false)[0] / 100;
        var pitch = v.leading * sc;
        var h = rectC(ly, comp, t).h;
        return Math.max(1, Math.round((h - pitch * 0.62) / pitch) + 1);
    }
    function searchBox(ly, comp, t, targetW, wantLines, lo, hi, tag) {
        var best = null;
        for (var w = lo; w <= hi; w += 10) {
            setBox(ly, w);
            var r = rectC(ly, comp, t), n = nLines(ly, comp, t);
            if (n !== wantLines) continue;
            var d = Math.abs(r.w - targetW);
            if (best === null || d < best.d) best = { w: w, d: d, ink: r.w, h: r.h };
        }
        if (best === null) {
            log("    " + tag + " NO box width in [" + lo + "," + hi + "] gives " + wantLines + " lines");
            return false;
        }
        setBox(ly, best.w);
        var rf = rectC(ly, comp, t);
        log("    " + tag + " box=" + best.w + " ink=" + rf.w.toFixed(1) +
            " (target " + targetW + ") h=" + rf.h.toFixed(1) +
            " lines=" + nLines(ly, comp, t));
        return true;
    }

    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // --- 1. Range Analyzer_4 L4: caps must hold ONE line ---
        var c = findComp(P + "Range Analyzer_4"), t = 101 / 25;
        log("\n== Range Analyzer_4 L4: widen box so ALL CAPS holds one line ==");
        var r = rectC(c.layer(4), c, t);
        log("    before: ink w=" + r.w.toFixed(1) + " h=" + r.h.toFixed(1) +
            " lines=" + nLines(c.layer(4), c, t));
        setBox(c.layer(4), 1496.9);            // exactly its sibling L5's box
        r = rectC(c.layer(4), c, t);
        log("    after : box=1496.9 ink w=" + r.w.toFixed(1) + " h=" + r.h.toFixed(1) +
            " lines=" + nLines(c.layer(4), c, t));
        if (nLines(c.layer(4), c, t) > 1) {
            log("    still wrapping - widening further");
            searchBox(c.layer(4), c, t, 1400, 1, 1500, 1800, "L4");
        }
        var rl5 = rectC(c.layer(5), c, t);
        log("    sibling L5 ink w=" + rl5.w.toFixed(1) + " top=" + rl5.t.toFixed(1));

        // --- 2/3. TecDoc_5 white boxes: land on V1's ink width ---
        c = findComp(P + "TecDoc_5");
        log("\n== TecDoc_5 L9 @f128: search box for V1 ink 1441, keep 3 lines ==");
        searchBox(c.layer(9), c, 128 / 25, 1441, 3, 1330, 1500, "L9");

        log("\n== TecDoc_5 L8 @f297: search box for V1 ink 1386, keep 5 lines ==");
        searchBox(c.layer(8), c, 297 / 25, 1386, 5, 1300, 1480, "L8");

        app.project.save();
        log("\nSAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
