// probe_pass3.jsx - facts needed to author the pass-3 corrections.
// Dumps text layers (text, runs, fonts, box, rect, matte) for the comps whose
// rendered frames failed the visual gate.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var WANT = {
        IT: ["TecDoc_3", "Range Analyzer_1", "API Feed_2"],
        RU: ["TecDoc_1", "TecDoc_4", "Range Analyzer_3"],
        NL: ["Market Analyzer_1"],
        FR: ["Range Analyzer_4"]
    };
    var out = [];
    function log(s) { out.push(s); }
    $.evalFile(new File(REPO + "/01_work/scripts/r2_lib.jsx"));

    function dumpComp(pr, comp, L) {
        log("\n===== " + L + " :: " + comp.name + "  (" + comp.width + "x" + comp.height + " fps " + comp.frameRate + ")");
        for (var j = 1; j <= comp.numLayers; j++) {
            var ly = comp.layer(j), tdp = null;
            try { tdp = R2.td(ly); } catch (e) { }
            if (!tdp) {
                if (ly.isTrackMatte || /hide|matte|mask/i.test(ly.name)) {
                    var rm = R2.rectC(ly, comp, 1.0);
                    log("L" + j + " MATTE? [" + ly.name + "] en=" + ly.enabled +
                        " t=" + rm.t.toFixed(1) + " b=" + rm.b.toFixed(1) +
                        " l=" + rm.l.toFixed(1) + " r=" + rm.r.toFixed(1));
                }
                continue;
            }
            var d = tdp.value;
            var r = R2.rectC(ly, comp, 1.0);
            log("L" + j + " [" + ly.name + "] en=" + ly.enabled + " keys=" + tdp.numKeys +
                " matteRevealed=" + R2.isMatteRevealed(ly));
            log("   text=[" + String(d.text).replace(/\r/g, " / ").replace(/\x03/g, " ~ ") + "]");
            log("   size=" + d.fontSize.toFixed(1) + " lead=" + d.leading.toFixed(1) +
                " font=" + d.font + " caps=" + d.fontCapsOption +
                " box=" + (d.boxText ? (d.boxTextSize[0].toFixed(1) + "x" + d.boxTextSize[1].toFixed(1)) : "no") +
                " just=" + d.justification);
            log("   rect l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) +
                " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1));
            var runs = R2.captureRuns(tdp);
            var rs = [];
            for (var q = 0; q < runs.length; q++)
                rs.push(runs[q].start + "-" + runs[q].end + ":" + runs[q].font + "/" + runs[q].size.toFixed(0));
            log("   runs " + runs.length + " :: " + rs.join(" | "));
        }
    }

    for (var L in WANT) {
        try {
            app.open(new File(SRC + L + "_WL_AMF_2026_360 Tree_Connect pillar.aep"));
            var pr = app.project;
            for (var w = 0; w < WANT[L].length; w++) {
                var target = WANT[L][w], found = null;
                for (var i = 1; i <= pr.numItems; i++) {
                    var it = pr.item(i);
                    if (it instanceof CompItem && it.name.indexOf(L + "_") === 0 &&
                        it.name.indexOf(target) === it.name.length - target.length) { found = it; break; }
                }
                if (!found) { log("\n!! " + L + " " + target + " NOT FOUND"); continue; }
                dumpComp(pr, found, L);
            }
            pr.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        } catch (e3) { log("ERROR " + L + ": " + e3.toString()); }
    }

    var of = new File(REPO + "/01_work/probe_pass3.txt");
    of.encoding = "UTF-8"; of.open("w");
    of.write(out.join("\n") + "\nPROBE-DONE"); of.close();
})();
