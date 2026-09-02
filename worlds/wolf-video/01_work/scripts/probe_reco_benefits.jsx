// probe_reco_benefits.jsx - dump the Reco Tool_Benefits_EN precomp in RU and FR.
//
// alignBullets refused on both with "found 5 wheels, 4 bullets". DE paired 4/4,
// so something here differs: either a fifth gear ring exists, or one of the four
// bullets is not box text / is larger than the maxSize filter. Refusing was
// right - pairing 5 icons to 4 texts by position would silently mis-assign one -
// but the answer has to come from the project, not a guess.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var LANGS = ["DE", "FR"];
    var out = [];
    function log(s) { out.push(s); }

    $.evalFile(new File(REPO + "/01_work/scripts/r2_lib.jsx"));

    for (var li = 0; li < LANGS.length; li++) {
        var L = LANGS[li];
        log("\n==================== " + L + " ====================");
        try {
            app.open(new File(SRC + L + "_WL_AMF_2026_360 Tree_Connect pillar.aep"));
            var pr = app.project, pc = null, hostComp = null;
            for (var i = 1; i <= pr.numItems; i++) {
                var it = pr.item(i);
                if (it instanceof CompItem && it.name.indexOf("Reco Tool_Benefits") >= 0) { pc = it; log("precomp: " + it.name); }
                if (it instanceof CompItem && it.name.indexOf("Reco Tool_4") >= 0) hostComp = it;
            }
            if (!pc) { log("NO Reco Tool_Benefits precomp"); pr.close(CloseOptions.DO_NOT_SAVE_CHANGES); continue; }

            var users = R2.usedBy(pc);
            log("used by " + users.length + " comp(s):");
            for (var u = 0; u < users.length; u++) log("   " + users[u].name);

            for (var j = 1; j <= pc.numLayers; j++) {
                var ly = pc.layer(j), tdp = null;
                try { tdp = R2.td(ly); } catch (e) { }
                var r = { l: 0, r: 0, cy: 0, t: 0, b: 0 };
                try { r = R2.rectC(ly, pc, 0); } catch (e2) { }
                if (tdp) {
                    var d = tdp.value;
                    log("L" + j + " TEXT [" + ly.name + "] enabled=" + ly.enabled);
                    log("     text=[" + String(d.text).replace(/\r/g, " / ").replace(/\x03/g, " ~ ") + "]");
                    log("     size=" + d.fontSize.toFixed(1) + " boxText=" + (d.boxText ? "yes" : "no") +
                        " font=" + d.font);
                    log("     l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " cy=" + r.cy.toFixed(1));
                } else {
                    log("L" + j + " [" + ly.name + "] enabled=" + ly.enabled +
                        "  l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " cy=" + r.cy.toFixed(1) +
                        (ly.source && ly.source instanceof CompItem ? "  -> precomp " + ly.source.name : ""));
                }
            }
            pr.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        } catch (e3) {
            log("ERROR " + L + ": " + e3.toString());
        }
    }

    var of = new File(REPO + "/01_work/probe_reco_benefits.txt");
    of.encoding = "UTF-8";
    of.open("w");
    of.write(out.join("\n") + "\nPROBE-DONE");
    of.close();
})();
