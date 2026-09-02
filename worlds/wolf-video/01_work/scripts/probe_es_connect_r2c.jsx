// probe_es_connect_r2c.jsx - ES pass 3: are these layers SETTLED at the frame
// the reviewer commented on?
//
// Pass 2 found Scale keyframed on every target layer (e.g. TecDoc_4 L4=103.01
// vs L5=109.62 at f188) while fontSize is identical. So the "different font
// size" in the comment may be the slide-in mid-flight rather than a real
// difference -- and editing fontSize to chase a transient would be wrong.
// Dump every Scale/Position key, then sample the comp rect across the clip so
// the settled value is a measurement, not an assumption.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_es_connect_r2c_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function keys(ly, nm) {
        var p;
        try { p = ly.property("ADBE Transform Group").property(nm); } catch (e) { return "?"; }
        if (!p) return "?";
        if (p.numKeys === 0) return "static " + p.value.toString();
        var a = [];
        for (var k = 1; k <= p.numKeys; k++) {
            var v = p.keyValue(k);
            a.push("t=" + p.keyTime(k).toFixed(2) + " v=[" +
                   (v.length ? v[0].toFixed(2) + "," + v[1].toFixed(2) : v.toFixed(2)) + "]");
        }
        return a.join("  |  ");
    }
    function rectAt(ly, comp, t) {
        try {
            comp.time = t;
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            var sc = ly.property("ADBE Transform Group").property("ADBE Scale").valueAtTime(t, false);
            return "t=" + t.toFixed(2) + " sc=" + sc[0].toFixed(2) +
                   " w=" + Math.abs(p2[0] - p1[0]).toFixed(1) +
                   " h=" + Math.abs(p2[1] - p1[1]).toFixed(1) +
                   " top=" + Math.min(p1[1], p2[1]).toFixed(1);
        } catch (e) { return "t=" + t.toFixed(2) + " ERR"; }
    }
    try {
        var P = "ES_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
        var jobs = [
            { c: "API Feed_3",       f: 74,  L: [4, 5] },
            { c: "Range Analyzer_4", f: 101, L: [4, 5] },
            { c: "TecDoc_4",         f: 188, L: [4, 5] },
            { c: "TecDoc_4",         f: 377, L: [9] },
            { c: "TecDoc_5",         f: 128, L: [4, 5, 9] },
            { c: "TecDoc_5",         f: 297, L: [8] }
        ];
        for (var i = 0; i < jobs.length; i++) {
            var j = jobs[i], comp = findComp(P + j.c);
            log("\n===== " + j.c + " @f" + j.f + "  (dur " + comp.duration.toFixed(2) + "s) =====");
            for (var k = 0; k < j.L.length; k++) {
                var ly = comp.layer(j.L[k]);
                log("  L" + j.L[k] + " '" + ly.name + "'  inPoint=" + ly.inPoint.toFixed(2) +
                    " outPoint=" + ly.outPoint.toFixed(2));
                log("     SCALE keys: " + keys(ly, "ADBE Scale"));
                log("     POS   keys: " + keys(ly, "ADBE Position"));
                var fr = j.f / comp.frameRate, samples = [];
                // around the comment frame, then well past it, to find settle
                var ts = [fr - 0.40, fr - 0.20, fr, fr + 0.20, fr + 0.60, fr + 1.20, fr + 2.00];
                for (var s = 0; s < ts.length; s++) {
                    var t = ts[s];
                    if (t < ly.inPoint || t > Math.min(ly.outPoint, comp.duration - 0.01)) continue;
                    samples.push(rectAt(ly, comp, t));
                }
                log("     " + samples.join("\n     "));
            }
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
