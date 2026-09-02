// fix_de_outro_r2b.jsx - DE outro spacing, corrected.
//
// The first attempt read the pitch from AE and concluded "already even" on four
// of five comps. It was comparing the wrong two numbers: `sourceRectAtTime` on
// the 2-line box layer returns the BOX top, which sits ~23 px above the first
// line's ink (the ascender/leading padding), while the 1-line layer's rect IS
// its ink. Ink-to-box is not a pitch. This is the playbook's "compare like with
// like" rule, in its box-text form.
//
// Measured on the delivered frames instead, ink on both sides, all five comps:
//     gap after line 1 = 52-53 px      gap after line 2 = 40-41 px
// so the first gap carries ~12 px of extra space. Equalising the two visible
// gaps is the literal reading of "shouldn't have any line spacing between them",
// and 12 px is consistent across all five - that agreement is what makes it a
// measurement rather than a guess.
//
// Reco Tool_5 already received +2.2 px from the first pass, so it gets the
// remainder only.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_outro_r2b_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    var JOBS = [
        { c: "API Feed_6",        f: 395, dy: 12.0 },
        { c: "Market Analyzer_6", f: 300, dy: 12.0 },
        { c: "Range Analyzer_7",  f: 300, dy: 12.0 },
        { c: "Reco Tool_5",       f: 248, dy: 9.8 },   // +2.2 already applied
        { c: "TecDoc_7",          f: 448, dy: 12.0 }
    ];
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function topOf(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return Math.min(p1[1], p2[1]);
    }
    function shiftY(ly, comp, t, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var before = topOf(ly, comp, t), probe = 100;
        function bump(d) {
            var v = pos.value;
            pos.setValue([v[0], v[1] + d, v[2] === undefined ? 0 : v[2]]);
        }
        bump(probe);
        var per = (topOf(ly, comp, t) - before) / probe;
        if (Math.abs(per) < 1e-6) { bump(-probe); return "CALIB-FAIL"; }
        bump(dy / per - probe);
        return "per=" + per.toFixed(3) + " moved=" + (topOf(ly, comp, t) - before).toFixed(1);
    }
    var touched = [];
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        for (var j = 0; j < JOBS.length; j++) {
            var job = JOBS[j], comp = findComp(P + job.c);
            log("\n== " + job.c + "  dy=" + job.dy + " ==");
            if (!comp) { log("   NOT FOUND"); continue; }
            var t = Math.min(job.f / comp.frameRate, comp.duration - 0.01);
            comp.time = t;
            var lTap = null;
            for (var i = 1; i <= comp.numLayers; i++) {
                var L = comp.layer(i), tdp = null;
                try { tdp = L.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
                if (tdp && /tippen Sie hier/i.test(String(tdp.value.text || ""))) { lTap = L; break; }
            }
            if (!lTap) { log("   'tippen Sie hier' layer not found"); continue; }
            var b = topOf(lTap, comp, t);
            var st = shiftY(lTap, comp, t, job.dy);
            log("   top " + b.toFixed(1) + " -> " + topOf(lTap, comp, t).toFixed(1) + "  (" + st + ")");
            touched.push(job.c);
        }
        app.project.save();
        log("\nSAVED. comps changed: " + touched.join(", "));
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
