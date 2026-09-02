// probe_r2_rest.jsx - one read-only dump covering IT, RU, FR and NL round-2.
//
// Getting AE up is the fragile step on this machine, so the four remaining
// languages are probed in a SINGLE session rather than one session each. Every
// comp carrying an actionable comment is dumped at that comment's own frame,
// all layers (shapes and solids included - four of the asks are "align to the
// cyan shape" / "centre it in the block", which text layers alone cannot answer).
//
// Read-only: opens each project, reads, and closes WITHOUT saving.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var out = REPO + "/01_work/probe_r2_rest_out.txt";
    var res = [];
    function log(s) { res.push(s); }

    // comp -> the frames its comments were left on. A comp with two comments at
    // different timestamps is dumped at BOTH: these are animated reveals and a
    // layer parked off-comp at one time is on screen at the other (that is what
    // made DE's Reco Tool_2 look empty at the frame its own comment carried).
    var JOBS = {
        "IT": [["API Feed_2", [146]], ["API Feed_4", [54]],
               ["Market Analyzer_4", [89]], ["Range Analyzer_1", [226]],
               ["Range Analyzer_2", [147]], ["Range Analyzer_4", [127]],
               ["Reco Tool_3", [145]], ["Reco Tool_4", [216]],
               ["TecDoc_3", [188]], ["TecDoc_5", [170, 326]]],
        "RU": [["API Feed_2", [51]], ["Market Analyzer_2", [161]],
               ["Market Analyzer_3", [91]], ["Range Analyzer_3", [216]],
               ["Range Analyzer_4", [69]], ["Reco Tool_4", [375]],
               ["TecDoc_1", [242]], ["TecDoc_4", [158, 276]],
               ["TecDoc_5", [448, 451]]],
        "FR": [["API Feed_2", [49]], ["API Feed_4", [72, 393]],
               ["Market Analyzer_3", [25, 180, 286]],
               // frame 97 carries a QUESTION to Julissa, not an instruction -
               // dumped only so the data exists if she answers.
               // NB: never write an at-sign inside a comment in ExtendScript.
               // It is parsed as a preprocessor directive and the WHOLE FILE
               // fails with "Unable to execute script at line N. Syntax error",
               // which the script's own try/catch cannot trap because nothing
               // parsed. The resulting modal then blocks every later
               // AfterFX.exe -r dispatch, so it presents as "AE has hung".
               ["Market Analyzer_4", [97]],
               ["Range Analyzer_2", [160]], ["Range Analyzer_4", [31]],
               ["Reco Tool_4", [262]], ["TecDoc_3", [40]]],
        "NL": [["API Feed_3", [269]], ["API Feed_4", [175, 351]],
               ["Market Analyzer_1", [120]], ["Market Analyzer_3", [46]],
               ["Range Analyzer_2", [707]], ["Range Analyzer_4", [350]],
               ["Reco Tool_2", [56]]]
    };
    // DE is already edited and rendered, but frame verification found two
    // misses and one partial, so its fix-queue comps are probed here too rather
    // than paying a second AE startup for them.
    JOBS["DE"] = [
        ["API Feed_1", [160, 220]],        // Fahrzeugkompatibilitaetsdaten broken mid-word
        ["Range Analyzer_4", [232, 300]],  // cyan over navy, and GROESSERE ABDECKUNG clipped
        // outro pitch: gap1 must equal gap2. All five outros are 500 frames and
        // the block is settled by f470 - probe where the text is actually on
        // screen, not at the frame the comment happens to carry.
        ["API Feed_6", [470]],
        ["Market Analyzer_6", [470]],
        ["Range Analyzer_7", [470]],
        ["Reco Tool_5", [470]],
        ["TecDoc_7", [470]]
    ];
    var ORDER = ["DE", "IT", "RU", "FR", "NL"];

    // Comps whose target text is NOT a top-level layer. On DE the Reco Tool_4
    // bullets and their icons lived in Benefits precomps, and the chart labels
    // are the same shape - a top-level-only dump reports the comp as having no
    // such text, which reads as "not editable" when it is simply nested.
    var DEEP = {
        "IT": { "Reco Tool_4": 1, "Range Analyzer_2": 1, "TecDoc_5": 1 },
        "RU": { "Reco Tool_4": 1, "Range Analyzer_3": 1, "TecDoc_4": 1 },
        "FR": { "Reco Tool_4": 1, "API Feed_4": 1, "Range Analyzer_2": 1 },
        "NL": { "Reco Tool_2": 1, "API Feed_3": 1, "API Feed_4": 1, "Range Analyzer_2": 1 }
    };

    function canon(s) {
        var o = "", p = String(s || "").replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < p.length; i++) o += (i ? " / " : "") + p[i].replace(/^\s+|\s+$/g, "");
        return o;
    }
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function R(ly, comp, t) {
        try {
            comp.time = t;
            var rr = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([rr.left, rr.top]);
            var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                     t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                     cx: (p1[0] + p2[0]) / 2, cy: (p1[1] + p2[1]) / 2,
                     h: Math.abs(p2[1] - p1[1]), w: Math.abs(p2[0] - p1[0]) };
        } catch (e) { return null; }
    }
    // comp px per source unit - needed to turn a leading value into a pixel
    // pitch, which is how line count is derived without font metrics.
    function kFac(ly, comp, t) {
        try {
            comp.time = t;
            var a = ly.sourcePointToComp([0, 0]), b = ly.sourcePointToComp([100, 0]);
            return Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / 100;
        } catch (e) { return 0; }
    }
    // Per-character runs matter: several asks are "make this bold" / "this word
    // bold", and a layer that is already one flat run needs a different edit
    // from one that carries distinct styles.
    function runs(tdp, len) {
        var segs = [], cur = null;
        for (var i = 0; i < len; i++) {
            var f, sz;
            try { f = tdp.value.font; sz = tdp.value.fontSize; } catch (e) { break; }
            try {
                var ch = tdp.getCharacterStyle ? tdp.getCharacterStyle(i) : null;
                if (ch) { f = ch.font; sz = ch.fontSize; }
            } catch (e2) {}
            var key = f + "|" + sz;
            if (!cur || cur.key !== key) { cur = { key: key, f: f, sz: sz, a: i, b: i }; segs.push(cur); }
            else cur.b = i;
        }
        return segs;
    }
    function line(host, i, t, pad) {
        var ly = host.layer(i), tdp = null;
        try { tdp = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
        var s = pad + "L" + i + " '" + ly.name + "' en=" + ly.enabled +
                " matte=" + (ly.trackMatteType === TrackMatteType.NO_TRACK_MATTE ? "none" : ly.trackMatteType);
        try { if (ly.parent) s += " parent=L" + ly.parent.index; } catch (eP) {}
        if (tdp) {
            var v = tdp.value;
            s += "\n" + pad + "   text=\"" + canon(v.text) + "\" size=" + v.fontSize.toFixed(1) +
                 " lead=" + v.leading.toFixed(1) + " caps=" + v.fontCapsOption +
                 " just=" + v.justification + " box=" + v.boxText + " font=" + v.font;
            if (v.boxText) s += " boxW=" + v.boxTextSize[0].toFixed(1) + " boxH=" + v.boxTextSize[1].toFixed(1);
            var k = kFac(ly, host, t);
            var rr = R(ly, host, t);
            if (k && rr) {
                // lines-1 = (h - E)/pitch; E is unknown here, so report the raw
                // inputs and let the caller reason. pitch is the useful number.
                s += "\n" + pad + "   k=" + k.toFixed(4) + " pitch=" + (v.leading * k).toFixed(1) +
                     " h=" + rr.h.toFixed(1) + " ~lines=" + (1 + Math.round((rr.h - v.fontSize * k * 0.72) / (v.leading * k)));
            }
            var sg = runs(tdp, String(v.text).length);
            if (sg.length > 1) {
                var t2 = pad + "   runs:";
                for (var q = 0; q < sg.length; q++)
                    t2 += " [" + sg[q].a + ".." + sg[q].b + " " + sg[q].f + " " + sg[q].sz.toFixed(0) + "]";
                s += "\n" + t2;
            } else if (sg.length === 1) {
                s += "\n" + pad + "   runs: SINGLE (" + sg[0].f + " " + sg[0].sz.toFixed(0) + ")";
            }
        }
        try {
            var tr = ly.property("ADBE Transform Group");
            s += "\n" + pad + "   pos=[" + tr.property("ADBE Position").value[0].toFixed(1) + "," +
                 tr.property("ADBE Position").value[1].toFixed(1) + "] pK=" +
                 tr.property("ADBE Position").numKeys +
                 " scale=" + tr.property("ADBE Scale").value[0].toFixed(2) +
                 " opacity=" + tr.property("ADBE Opacity").value.toFixed(0);
        } catch (e2) {}
        var r = R(ly, host, t);
        if (r) s += "\n" + pad + "   rect l=" + r.l.toFixed(1) + " t=" + r.t.toFixed(1) +
                    " r=" + r.r.toFixed(1) + " b=" + r.b.toFixed(1) +
                    " cx=" + r.cx.toFixed(1) + " cy=" + r.cy.toFixed(1);
        log(s);
    }

    try {
        for (var li = 0; li < ORDER.length; li++) {
            var L = ORDER[li];
            var want = L + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
            log("\n\n==================== " + L + " ====================");
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            var f = new File(SRC + want);
            if (!f.exists) { log("AEP NOT FOUND: " + want); continue; }
            app.open(f);
            log("project=" + decodeURI(app.project.file.name));
            var P = L + "_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
            var jobs = JOBS[L];
            for (var i = 0; i < jobs.length; i++) {
                var comp = findComp(P + jobs[i][0]);
                var frames = jobs[i][1];
                for (var fi = 0; fi < frames.length; fi++) {
                    log("\n########## " + L + " " + jobs[i][0] + " @f" + frames[fi] + " ##########");
                    if (!comp) { log("COMP NOT FOUND"); break; }
                    var t = Math.min(frames[fi] / comp.frameRate, comp.duration - 0.02);
                    comp.time = t;
                    log("  comp " + comp.width + "x" + comp.height + " dur=" + comp.duration.toFixed(2) +
                        " fps=" + comp.frameRate + " t=" + t.toFixed(3));
                    for (var k = 1; k <= comp.numLayers; k++) line(comp, k, t, "  ");

                    if (DEEP[L] && DEEP[L][jobs[i][0]]) {
                        for (var s = 1; s <= comp.numLayers; s++) {
                            var sl = comp.layer(s);
                            if (!(sl.source instanceof CompItem)) continue;
                            var sc = sl.source;
                            // map the parent's time into the precomp's own
                            // timebase, or every rect is read at the wrong frame
                            var st = t - sl.startTime;
                            if (st < 0) st = 0;
                            if (st > sc.duration - 0.02) st = Math.max(0, sc.duration - 0.02);
                            log("  >>> precomp L" + s + " '" + sl.name + "' -> '" + sc.name +
                                "' (" + sc.width + "x" + sc.height + ") at t=" + st.toFixed(3));
                            sc.time = st;
                            for (var q = 1; q <= sc.numLayers; q++) line(sc, q, st, "      ");
                        }
                    }
                }
            }
        }
        // ---- DE shared-precomp audit -------------------------------------
        // verify_renders.sh reports TecDoc_2/5/6 as STALE: their MP4s predate
        // the re-saved aep because they carry no round-2 comment and were
        // deliberately not re-rendered. That is only safe if nothing edited in
        // TecDoc_1/3/4/7 lives in a precomp those three also use - a shared
        // precomp edit silently changes comps nobody commented on (it has happened
        // on ENABLE, where a Co-Visits header fix re-opened 7 approved files).
        // Assert it rather than assume it.
        try {
            var want2 = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e0) {}
            app.open(new File(SRC + want2));
            log("\n\n========== DE shared-precomp audit ==========");
            var PD = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
            var names = ["TecDoc_1", "TecDoc_2", "TecDoc_3", "TecDoc_4",
                         "TecDoc_5", "TecDoc_6", "TecDoc_7"];
            for (var a = 0; a < names.length; a++) {
                var cc = findComp(PD + names[a]);
                if (!cc) { log(names[a] + ": NOT FOUND"); continue; }
                var subs = [];
                for (var b = 1; b <= cc.numLayers; b++) {
                    var sl2 = cc.layer(b);
                    if (sl2.source instanceof CompItem) subs.push(sl2.source.name);
                }
                log(names[a] + " uses precomps: " + (subs.length ? subs.join(" | ") : "(none)"));
            }
        } catch (eA) { log("audit EXCEPTION: " + eA.toString()); }

        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC2) {}
        log("\nPROBE-OK");
    } catch (e) {
        log("EXCEPTION: " + e.toString() + " @line " + (e.line || "?"));
    }
    // Always write the file: an uncaught exception opens a modal alert that
    // silently blocks every later script, so failures must land on disk.
    var fo = new File(out);
    fo.encoding = "UTF-8";
    fo.open("w");
    fo.write(res.join("\n"));
    fo.close();
    var d = new File(out + ".done");
    d.open("w"); d.write("done"); d.close();
})();
