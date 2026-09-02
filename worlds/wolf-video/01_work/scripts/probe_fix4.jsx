// probe_fix4.jsx - facts needed for Thomas's 2026-08-30 evening notes.
//   IT API Feed_2  : L5 wraps to 3 lines, so the headline reads as 4 not 3.
//   RU TecDoc_1    : revert to the DELIVERED (v2) headline, then shrink it a
//                    little so it clears the check circle. Needs the ORIGINAL
//                    text/size/box, which only survives in the frozen aep.
//   RU TecDoc_4    : the search-pill line overflows its white pill.
// Dumps EVERY layer's rect (not just text) so the pill art can be measured.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var JOBS = [
        { tag: "RU-FROZEN", lang: "RU",
          file: "RU_WL_AMF_2026_360 Tree_Connect pillar_0826frozen.aep",
          comps: ["TecDoc_1"] },
        { tag: "RU-LIVE", lang: "RU",
          file: "RU_WL_AMF_2026_360 Tree_Connect pillar.aep",
          comps: ["TecDoc_1", "TecDoc_4"] },
        { tag: "IT-LIVE", lang: "IT",
          file: "IT_WL_AMF_2026_360 Tree_Connect pillar.aep",
          comps: ["API Feed_2"] }
    ];
    var out = [];
    function log(s) { out.push(s); }
    $.evalFile(new File(REPO + "/01_work/scripts/r2_lib.jsx"));

    function dumpComp(comp, tag) {
        log("\n===== " + tag + " :: " + comp.name +
            "  (" + comp.width + "x" + comp.height + " fps " + comp.frameRate +
            " dur " + comp.duration.toFixed(2) + ")");
        for (var j = 1; j <= comp.numLayers; j++) {
            var ly = comp.layer(j), tdp = null;
            try { tdp = R2.td(ly); } catch (e) { }
            var r = null;
            try { r = R2.rectC(ly, comp, 1.0); } catch (e2) { }
            var geo = r ? (" rect l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) +
                           " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1)) : " rect n/a";
            if (!tdp) {
                // non-text layer: art, shapes, mattes, footage - all measured,
                // because the pill the text must fit inside is one of these.
                log("L" + j + " ART [" + ly.name + "] en=" + ly.enabled +
                    " matte=" + ly.isTrackMatte + geo);
                continue;
            }
            var d = tdp.value;
            log("L" + j + " TEXT [" + ly.name + "] en=" + ly.enabled +
                " keys=" + tdp.numKeys + " matteRevealed=" + R2.isMatteRevealed(ly));
            log("   text=[" + String(d.text).replace(/\r/g, " / ").replace(/\x03/g, " ~ ") + "]");
            log("   len=" + String(d.text).length +
                " size=" + d.fontSize.toFixed(1) + " lead=" + d.leading.toFixed(1) +
                " font=" + d.font + " caps=" + d.fontCapsOption +
                " box=" + (d.boxText ? (d.boxTextSize[0].toFixed(1) + "x" +
                                        d.boxTextSize[1].toFixed(1)) : "no") +
                " boxPos=" + (d.boxText ? (d.boxTextPos[0].toFixed(1) + "," +
                                           d.boxTextPos[1].toFixed(1)) : "no") +
                " just=" + d.justification);
            log("  " + geo);
            var runs = R2.captureRuns(tdp);
            var rs = [];
            for (var q = 0; q < runs.length; q++)
                rs.push(runs[q].start + "-" + runs[q].end + ":" + runs[q].font +
                        "/" + runs[q].size.toFixed(0));
            log("   runs " + runs.length + " :: " + rs.join(" | "));
        }
    }

    for (var k = 0; k < JOBS.length; k++) {
        var job = JOBS[k];
        try {
            app.open(new File(SRC + job.file));
            var pr = app.project;
            for (var w = 0; w < job.comps.length; w++) {
                var target = job.comps[w], found = null;
                for (var i = 1; i <= pr.numItems; i++) {
                    var it = pr.item(i);
                    if (it instanceof CompItem &&
                        it.name.indexOf(job.lang + "_") === 0 &&
                        it.name.indexOf(target) === it.name.length - target.length) {
                        found = it; break;
                    }
                }
                if (!found) { log("\n!! " + job.tag + " " + target + " NOT FOUND"); continue; }
                dumpComp(found, job.tag);
            }
            pr.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        } catch (e3) { log("ERROR " + job.tag + ": " + e3.toString()); }
    }

    var of = new File(REPO + "/01_work/probe_fix4.txt");
    of.encoding = "UTF-8"; of.open("w");
    of.write(out.join("\n") + "\nPROBE-DONE"); of.close();
})();
