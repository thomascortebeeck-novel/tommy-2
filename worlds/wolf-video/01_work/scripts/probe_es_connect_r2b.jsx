// probe_es_connect_r2b.jsx - second ES pass: SCALE and caps styling.
// The first probe showed TecDoc_4 L4/L5 at the SAME fontSize (85.61) rendering
// at different cap heights (62.9 vs 67.7) - which is exactly the difference
// Julissa asked to remove. A fontSize dump alone cannot explain that, so the
// size must be carried by the layer Scale (or a caps style). Read both before
// touching either, or the edit is aimed at the wrong property.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_es_connect_r2b_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function info(comp, idx, t) {
        var ly = comp.layer(idx);
        var s = "  L" + idx + " '" + ly.name + "'";
        try {
            var sc = ly.property("ADBE Transform Group").property("ADBE Scale");
            s += " scale=[" + sc.value[0].toFixed(3) + "," + sc.value[1].toFixed(3) +
                 "] scaleKeys=" + sc.numKeys;
        } catch (e) { s += " scale=?"; }
        try {
            var an = ly.property("ADBE Transform Group").property("ADBE Anchor Point");
            s += " anchor=[" + an.value[0].toFixed(1) + "," + an.value[1].toFixed(1) + "]";
        } catch (e2) {}
        try {
            var td = ly.property("ADBE Text Properties").property("ADBE Text Document");
            var v = td.value;
            s += "\n     fontSize=" + v.fontSize.toFixed(2) + " leading=" + v.leading.toFixed(2) +
                 " font=" + v.font;
            var caps = "n/a";
            try { caps = String(v.fontCapsOption); } catch (e3) {}
            var base = "n/a";
            try { base = String(v.baselineShift); } catch (e4) {}
            s += " caps=" + caps + " baselineShift=" + base;
            s += "\n     tracking=" + (function () { try { return v.tracking.toFixed(2); } catch (e5) { return "?"; } })();
        } catch (e6) {}
        var r = null;
        try {
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            s += "\n     compRect w=" + Math.abs(p2[0] - p1[0]).toFixed(1) +
                 " h=" + Math.abs(p2[1] - p1[1]).toFixed(1) +
                 " top=" + Math.min(p1[1], p2[1]).toFixed(1) +
                 " bot=" + Math.max(p1[1], p2[1]).toFixed(1);
        } catch (e7) {}
        return s;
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
            log("\n===== " + j.c + " @f" + j.f + " =====");
            if (!comp) { log("NOT FOUND"); continue; }
            var t = Math.min(j.f / comp.frameRate, comp.duration - 0.01);
            comp.time = t;
            for (var k = 0; k < j.L.length; k++) log(info(comp, j.L[k], t));
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
