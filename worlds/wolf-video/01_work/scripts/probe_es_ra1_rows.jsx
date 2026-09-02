// Probe ES Range Analyzer_1 - what actually moved the three bullet ROWS.
//
// Wolf's note: the gap between bullet 1 and 2 is roughly double the gap between
// 2 and 3. Measured on the rendered frames, it is the whole ROW that moved, not
// just the text - the checkmark ICONS moved too:
//
//   icon centres   delivered  1956 / 2324 / 2690   pitch 368, 366  (even)
//   icon centres   current    1894 / 2322 / 2635   pitch 428, 313  (uneven)
//
// so the rows need +62 / +2 / +55 comp px to sit where the client approved them.
// This probe finds WHICH layers carry each row (icon and text are separate
// layers, and a _reflow pass may have shifted dependents), so the fix moves the
// right things by the right amount instead of nudging text over a static icon.
//
// Read-only: it writes a report and changes nothing.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_es_ra1_out.txt";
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
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File("C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        var c = findComp("CAT+DATA_Range Analyzer_1");
        if (!c) throw new Error("Range Analyzer_1 not found");
        c.time = 18.6;   // the settled frame the measurements were taken on
        log("comp " + c.name + "  " + c.width + "x" + c.height + "  t=" + c.time);

        for (var i = 1; i <= c.numLayers; i++) {
            var ly = c.layer(i);
            var p = ly.property("ADBE Transform Group").property("ADBE Position");
            var pos = p.value;
            var r = null;
            try { r = ly.sourceRectAtTime(c.time, false); } catch (e) {}
            var cy = r ? (pos[1] + r.top + r.height / 2) : pos[1];
            var isTxt = (ly.property("ADBE Text Properties") != null);
            log("L" + i + "  " + (ly.enabled ? "on " : "OFF") +
                "  y=" + pos[1].toFixed(1) +
                "  keys=" + p.numKeys +
                "  inkCy=" + cy.toFixed(0) +
                (r ? "  h=" + r.height.toFixed(0) : "") +
                (isTxt ? "  TEXT" : "") +
                "  parent=" + (ly.parent ? ly.parent.index : "-") +
                "  | " + ly.name);
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
