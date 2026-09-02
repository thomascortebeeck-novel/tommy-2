// probe_de_percomp_r2.jsx - state for DE's 18 per-comp round-2 items.
// Dumps every text layer (runs incl. fill colour, leading, caps, box size,
// SCALE, position keys, comp rect) at each comment's own frame, one level into
// precomps.
//
// Scale is included because the ES pass proved it, not fontSize, carries the
// visible size on these headline pairs (the L5 layers are keyed 106.44 against
// L4's 100), and because "reduce the font size" can mean either property here.
// Fill colour is included for Reco Tool_1, where a line has to become cyan.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_percomp_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    var JOBS = [
        { c: "API Feed_1", f: [160] }, { c: "API Feed_3", f: [310] },
        { c: "API Feed_4", f: [369] },
        { c: "Market Analyzer_3", f: [32, 65] }, { c: "Market Analyzer_4", f: [123] },
        { c: "Range Analyzer_4", f: [232] }, { c: "Range Analyzer_6", f: [328] },
        { c: "Reco Tool_1", f: [250] }, { c: "Reco Tool_2", f: [608] },
        { c: "Reco Tool_3", f: [73] }, { c: "Reco Tool_4", f: [348] },
        { c: "TecDoc_1", f: [41] }, { c: "TecDoc_3", f: [86] }, { c: "TecDoc_4", f: [352] }
    ];
    function canon(s) {
        var o = "", p = String(s || "").replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < p.length; i++) o += (i ? " / " : "") + p[i].replace(/^\s+|\s+$/g, "");
        return o;
    }
    function runsOf(v) {
        var r = [], n = v.text.length, i = 0;
        while (i < n) {
            var st = v.characterRange(i, i + 1), fs = st.fontSize, fn = st.font;
            var fc = null;
            try { fc = st.fillColor; } catch (e) {}
            var j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                var c2 = null; try { c2 = s2.fillColor; } catch (e2) {}
                if (s2.fontSize !== fs || s2.font !== fn ||
                    (fc && c2 && (Math.abs(fc[0] - c2[0]) > 0.01 || Math.abs(fc[2] - c2[2]) > 0.01))) break;
                j++;
            }
            var col = fc ? ("rgb" + Math.round(fc[0] * 255) + "_" + Math.round(fc[1] * 255) + "_" + Math.round(fc[2] * 255)) : "?";
            r.push(i + "-" + j + ":" + fs.toFixed(1) + "/" + fn + "/" + col);
            i = j;
        }
        return r.join(", ");
    }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function dump(host, i, t, pad) {
        var ly = host.layer(i), tdp = null;
        try { tdp = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
        var isShape = false;
        try { isShape = (ly.property("ADBE Root Vectors Group") !== null); } catch (e0) {}
        if (!tdp && !isShape && !(ly.source instanceof CompItem)) return;
        var line = pad + "L" + i + " '" + ly.name + "' en=" + ly.enabled +
                   (ly.source instanceof CompItem ? " [PC " + ly.source.name + "]" : (isShape ? " [SHAPE]" : ""));
        if (tdp) {
            var v = tdp.value;
            line += "\n" + pad + "   text=\"" + canon(v.text) + "\"" +
                    "\n" + pad + "   runs=[" + runsOf(v) + "] lead=" + v.leading.toFixed(2) +
                    " caps=" + v.fontCapsOption + " just=" + v.justification + " box=" + v.boxText;
            if (v.boxText) line += " boxSize=[" + v.boxTextSize[0].toFixed(1) + "," + v.boxTextSize[1].toFixed(1) + "]";
        }
        try {
            var tr = ly.property("ADBE Transform Group");
            var pp = tr.property("ADBE Position"), sc = tr.property("ADBE Scale");
            line += "\n" + pad + "   pos=[" + pp.value[0].toFixed(1) + "," + pp.value[1].toFixed(1) +
                    "] pKeys=" + pp.numKeys + " scale=" + sc.value[0].toFixed(2) + " sKeys=" + sc.numKeys;
        } catch (e2) {}
        try {
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            line += "\n" + pad + "   rect l=" + Math.min(p1[0], p2[0]).toFixed(1) +
                    " t=" + Math.min(p1[1], p2[1]).toFixed(1) +
                    " r=" + Math.max(p1[0], p2[0]).toFixed(1) +
                    " b=" + Math.max(p1[1], p2[1]).toFixed(1) +
                    " w=" + Math.abs(p2[0] - p1[0]).toFixed(1) +
                    " h=" + Math.abs(p2[1] - p1[1]).toFixed(1);
        } catch (e3) {}
        log(line);
        if (ly.source instanceof CompItem) {
            var sub = ly.source;
            for (var si = 1; si <= sub.numLayers; si++) {
                var sl = sub.layer(si), st2 = null;
                try { st2 = sl.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e4) {}
                if (st2) dump(sub, si, Math.min(t, sub.duration - 0.01), pad + "      ");
            }
        }
    }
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
            log("\n########## " + job.c + " ##########");
            if (!comp) { log("NOT FOUND"); continue; }
            for (var k = 0; k < job.f.length; k++) {
                var t = Math.min(job.f[k] / comp.frameRate, comp.duration - 0.02);
                comp.time = t;
                log("--- f" + job.f[k] + " (t=" + t.toFixed(2) + " of " + comp.duration.toFixed(2) + ") ---");
                for (var li = 1; li <= comp.numLayers; li++) dump(comp, li, t, "  ");
            }
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
