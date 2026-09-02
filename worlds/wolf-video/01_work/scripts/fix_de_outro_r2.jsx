// fix_de_outro_r2.jsx - DE round 2, the outro "menu return" line, 5 comps.
//
// Julissa, on all five outros: "The text TIPPEN SIE HIER, UM ZUM HAUPTMENÜ
// ZURÜCKZUKEHREN shouldn't have any line spacing between them, adjust".
//
// The probe shows the sentence is TWO layers, not one wrapping layer:
//   L5 'tap here'  = "tippen Sie hier,"                 (static position)
//   L4             = "um zum Hauptmenü / zurückzukehren" (2 lines, position keyed)
// so this is a gap between layers, not a leading value - opposite fixes, and the
// comment text alone could not tell them apart.
//
// Measured on the delivered frames: EN runs the three lines at pitch 153/161
// (even). DE runs 150 then 124 - the FIRST gap is the extra one, and 124 is
// simply L4's own line pitch. So the target is to bring L5 down until the
// L5 -> L4 pitch equals L4's internal pitch, i.e. the sentence reads as one
// evenly-set block, exactly as EN does.
//
// L5 is moved (static position) rather than L4 (which carries the slide-in
// keys), and DOWNWARD - the ES pass lost a line by pushing a layer UP out of its
// matte band, so direction matters. Verify on the render regardless.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_outro_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    var JOBS = [
        { c: "API Feed_6", f: 395 }, { c: "Market Analyzer_6", f: 300 },
        { c: "Range Analyzer_7", f: 300 }, { c: "Reco Tool_5", f: 248 },
        { c: "TecDoc_7", f: 448 }
    ];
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
                 h: Math.abs(p2[1] - p1[1]) };
    }
    function shiftY(ly, comp, t, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var before = rectC(ly, comp, t).t, probe = 100;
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
        var per = (rectC(ly, comp, t).t - before) / probe;
        if (Math.abs(per) < 1e-6) { bump(-probe); return "CALIB-FAIL"; }
        bump(dy / per - probe);
        return "per=" + per.toFixed(3);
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
            log("\n== " + job.c + " ==");
            if (!comp) { log("   NOT FOUND"); continue; }
            var t = Math.min(job.f / comp.frameRate, comp.duration - 0.01);
            comp.time = t;

            // find the two layers by their TEXT, never by name (names are stale copies)
            var lTap = null, lRest = null;
            for (var i = 1; i <= comp.numLayers; i++) {
                var L = comp.layer(i), tdp = null;
                try { tdp = L.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
                if (!tdp) continue;
                var tx = String(tdp.value.text || "");
                if (/tippen Sie hier/i.test(tx)) lTap = L;
                else if (/zur.ckzukehren/i.test(tx)) lRest = L;
            }
            if (!lTap || !lRest) { log("   layers not found (tap=" + !!lTap + " rest=" + !!lRest + ")"); continue; }

            var rT = rectC(lTap, comp, t), rR = rectC(lRest, comp, t);
            var vd = lRest.property("ADBE Text Properties").property("ADBE Text Document").value;
            var scY = lRest.property("ADBE Transform Group").property("ADBE Scale").valueAtTime(t, false)[1] / 100;
            var innerPitch = vd.leading * scY;
            var pitchNow = rR.t - rT.t;
            var want2 = rR.t - innerPitch;
            log("   L'tap' top=" + rT.t.toFixed(1) + "  L'rest' top=" + rR.t.toFixed(1) +
                "  pitch=" + pitchNow.toFixed(1) + "  innerPitch=" + innerPitch.toFixed(1));
            var dy = want2 - rT.t;
            if (Math.abs(dy) < 2) { log("   already even - no change"); continue; }
            var st = shiftY(lTap, comp, t, dy);
            var rT2 = rectC(lTap, comp, t);
            log("   moved tap by " + dy.toFixed(1) + " (" + st + ") -> top=" + rT2.t.toFixed(1) +
                "  new pitch=" + (rR.t - rT2.t).toFixed(1));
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
