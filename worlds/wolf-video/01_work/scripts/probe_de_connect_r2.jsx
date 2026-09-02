// probe_de_connect_r2.jsx - DE CONNECT round 2, pass 1: the top-left header block.
//
// 25 of DE's 48 round-2 comments are ONE instruction repeated per tool:
//   API Feed x6      "API-INTEGRATION ... in bold ... text needs to be bigger"
//   Range Analyzer x7 "Sortiments- (line 1) analysator (line 2), in bold,
//                      all text aligned to the middle of the icon"
//   Reco Tool x5     "Empfehlungs- (line 1) tool (line 2), bold, increase size"
//   Market Analyzer x6 "Markt- (1) analyse (2), bold, aligned to icon middle"
// Headers live in shared HEADER_{tool}_{Light|Dark}_EN precomps, so this is a
// handful of edits covering 24 comps -- but a shared precomp also means a fix
// can reach a comp nobody commented on. DE's only APPROVED files are
// TecDoc_2/5/6 and no TecDoc header change was asked for, so the cluster must
// be confirmed not to touch TecDoc's header precomp before anything is applied.
//
// Also dumps the ICON layer rect per header, because three of the four asks say
// "aligned to the middle of the icon" - which is a measurement, not a nudge.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_connect_r2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++)
            o += (i ? " / " : "") + parts[i].replace(/^\s+|\s+$/g, "");
        return o.replace(/^\s+|\s+$/g, "");
    }
    function runsOf(v) {
        var runs = [], n = v.text.length, i = 0;
        while (i < n) {
            var st = v.characterRange(i, i + 1), fs = st.fontSize, fn = st.font, j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                if (s2.fontSize !== fs || s2.font !== fn) break;
                j++;
            }
            runs.push(i + "-" + j + ":" + fs.toFixed(2) + "/" + fn);
            i = j;
        }
        return runs;
    }
    function rectIn(host, ly, t) {
        try {
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                     t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                     cy: (p1[1] + p2[1]) / 2, cx: (p1[0] + p2[0]) / 2 };
        } catch (e) { return null; }
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // ---- which comp uses which header precomp (the shared-precomp check) ----
        log("\n===== HEADER PRECOMP USAGE (comp -> precomp) =====");
        var usage = {};
        for (var ci = 1; ci <= app.project.numItems; ci++) {
            var item = app.project.item(ci);
            if (!(item instanceof CompItem)) continue;
            if (item.name.indexOf("DE_WL_AMF26_360Tree_HOME-CONNECT-") !== 0) continue;
            for (var li = 1; li <= item.numLayers; li++) {
                var lyr = item.layer(li);
                if (lyr.name.indexOf("HEADER_") !== 0) continue;
                var src = lyr.source;
                if (!(src instanceof CompItem)) continue;
                var shortName = item.name.replace("DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_", "");
                log("  " + shortName + "  ->  " + src.name);
                if (!usage[src.name]) usage[src.name] = [];
                usage[src.name].push(shortName);
            }
        }

        log("\n===== HEADER PRECOMP CONTENTS =====");
        for (var nm in usage) {
            var pc = null;
            for (var pi = 1; pi <= app.project.numItems; pi++) {
                var it2 = app.project.item(pi);
                if (it2 instanceof CompItem && it2.name === nm) { pc = it2; break; }
            }
            if (!pc) continue;
            log("\n-- " + nm + "   used by: " + usage[nm].join(", "));
            var t = pc.duration * 0.5;
            pc.time = t;
            for (var k = 1; k <= pc.numLayers; k++) {
                var L = pc.layer(k), tdp = null;
                try { tdp = L.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
                var r = rectIn(pc, L, t);
                var line = "   L" + k + " '" + L.name + "' en=" + L.enabled;
                if (tdp) {
                    var v = tdp.value;
                    line += "\n       text=\"" + canon(v.text) + "\"" +
                            "\n       runs=[" + runsOf(v).join(", ") + "] lead=" + v.leading.toFixed(2) +
                            " just=" + v.justification + " caps=" + v.fontCapsOption +
                            " box=" + v.boxText;
                    if (v.boxText) line += " boxSize=[" + v.boxTextSize[0].toFixed(1) + "," + v.boxTextSize[1].toFixed(1) + "]";
                }
                try {
                    var pp = L.property("ADBE Transform Group").property("ADBE Position");
                    line += "\n       pos=[" + pp.value[0].toFixed(1) + "," + pp.value[1].toFixed(1) +
                            "] keys=" + pp.numKeys;
                } catch (e2) {}
                if (r) line += "\n       rect l=" + r.l.toFixed(1) + " t=" + r.t.toFixed(1) +
                               " r=" + r.r.toFixed(1) + " b=" + r.b.toFixed(1) +
                               " cy=" + r.cy.toFixed(1) + " cx=" + r.cx.toFixed(1);
                log(line);
            }
        }
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
