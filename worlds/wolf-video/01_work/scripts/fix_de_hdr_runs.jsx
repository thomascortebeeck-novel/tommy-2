// fix_de_hdr_runs.jsx - re-apply the DE header RUN styling, the right way.
//
// The first attempt did:
//     var full = tdp.value;                 // <- a COPY of the TextDocument
//     full.characterRange(0, cut).fontSize = 70; ...
// and the render came back with the split correct but the service name still
// Light 70 - i.e. the same weight and size as the pillar word, which is exactly
// what Julissa asked to change. `tdp.value` hands back a snapshot; styling a
// characterRange on the snapshot never reaches the layer. The range has to be
// taken from the LIVE property (tdp.characterRange...) or, failing that, the
// mutated document has to be written back with setValue.
//
// This probes which of the two actually works, applies it, and PROVES it by
// reading the runs back - a run dump that still shows one run means the write
// silently did nothing again.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_hdr_runs_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var PILLAR_LEN = "Vernetzen\r".length;
    var A_SIZE = 70, A_FONT = "Titillium-Light";
    var B_SIZE = 90, B_FONT = "Titillium-Semibold";
    var PCS = ["HEADER_API Feed_Light_EN", "HEADER_API Feed_Dark_EN",
               "HEADER_Market analyzer_Light_EN", "HEADER_Market analyzer_Dark_EN",
               "HEADER_Range analyzer_Light_EN", "HEADER_Range analyzer_Dark_EN",
               "HEADER_Reco Tool_Light_EN", "HEADER_Reco Tool_Dark_EN"];
    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function runsOf(v) {
        var r = [], n = v.text.length, i = 0;
        while (i < n) {
            var st = v.characterRange(i, i + 1), fs = st.fontSize, fn = st.font, j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                if (s2.fontSize !== fs || s2.font !== fn) break;
                j++;
            }
            r.push(i + "-" + j + ":" + fs.toFixed(1) + "/" + fn);
            i = j;
        }
        return r.join(", ");
    }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 r: Math.max(p1[0], p2[0]),
                 cy: (Math.min(p1[1], p2[1]) + Math.max(p1[1], p2[1])) / 2 };
    }
    function shiftY(ly, comp, t, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        var before = rectC(ly, comp, t).cy, probe = 100;
        function bump(d) {
            var v = pos.value;
            pos.setValue([v[0], v[1] + d, v[2] === undefined ? 0 : v[2]]);
        }
        bump(probe);
        var per = (rectC(ly, comp, t).cy - before) / probe;
        if (Math.abs(per) < 1e-6) { bump(-probe); return false; }
        bump(dy / per - probe);
        return true;
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        for (var p = 0; p < PCS.length; p++) {
            var pc = findComp(PCS[p]);
            log("\n== " + PCS[p] + " ==");
            if (!pc) { log("   NOT FOUND"); continue; }
            var t = pc.duration * 0.5;
            var tl = null, tdp = null, icon = null;
            for (var k = 1; k <= pc.numLayers; k++) {
                var L = pc.layer(k);
                try {
                    var q = L.property("ADBE Text Properties").property("ADBE Text Document");
                    if (q && !tl) { tl = L; tdp = q; }
                } catch (e) {}
                if (/Circle/i.test(L.name)) icon = L;
            }
            if (!tl) { log("   no text layer"); continue; }
            log("   runs BEFORE: [" + runsOf(tdp.value) + "]");

            // Route 1: mutate a copy, then WRITE IT BACK with setValue.
            var doc = tdp.value;
            var n = doc.text.length;
            doc.characterRange(0, PILLAR_LEN).fontSize = A_SIZE;
            doc.characterRange(0, PILLAR_LEN).font = A_FONT;
            doc.characterRange(PILLAR_LEN, n).fontSize = B_SIZE;
            doc.characterRange(PILLAR_LEN, n).font = B_FONT;
            tdp.setValue(doc);
            log("   runs after setValue: [" + runsOf(tdp.value) + "]");

            // Route 2: style through the LIVE property if route 1 did nothing.
            if (runsOf(tdp.value).indexOf(B_FONT) < 0) {
                var live = tdp.value;   // re-read
                var cr1 = tdp.value.characterRange(0, PILLAR_LEN);
                cr1.fontSize = A_SIZE; cr1.font = A_FONT;
                var cr2 = tdp.value.characterRange(PILLAR_LEN, n);
                cr2.fontSize = B_SIZE; cr2.font = B_FONT;
                log("   runs after live-range: [" + runsOf(tdp.value) + "]");
            }

            // re-centre on the icon: the taller Semibold run changes the block height
            if (icon) {
                var ic = rectC(icon, pc, t).cy, tc = rectC(tl, pc, t).cy;
                if (Math.abs(ic - tc) > 1) shiftY(tl, pc, t, ic - tc);
                var f2 = rectC(tl, pc, t);
                log("   centred: cy=" + f2.cy.toFixed(1) + " (icon " + ic.toFixed(1) +
                    ") top=" + f2.t.toFixed(1) + " bot=" + f2.b.toFixed(1) +
                    " right=" + f2.r.toFixed(1));
            }
            log("   runs FINAL: [" + runsOf(tdp.value) + "]");
        }
        app.project.save();
        log("\nSAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
