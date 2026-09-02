// probe_nl_ma4.jsx - dump NL Market Analyzer_4's text layers with line counts
// and box geometry.
//
// Thomas authorised the two APPROVED-file comments on this comp (frames 132 and
// 286): increase the bullet font size, but it must stay ONE paragraph and stay
// inside its box. So the two numbers that decide the growth are the layer's
// current line count and its box width - not a chosen ratio.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var out = [];
    function log(s) { out.push(s); }
    $.evalFile(new File(REPO + "/01_work/scripts/r2_lib.jsx"));

    try {
        app.open(new File(SRC + "NL_WL_AMF_2026_360 Tree_Connect pillar.aep"));
        var pr = app.project, comp = null;
        for (var i = 1; i <= pr.numItems; i++) {
            var it = pr.item(i);
            if (it instanceof CompItem && it.name.indexOf("NL_") === 0 && it.name.indexOf("Market Analyzer_4") >= 0) { comp = it; break; }
        }
        if (!comp) throw new Error("no NL Market Analyzer_4");
        log("COMP " + comp.name + "  fps=" + comp.frameRate);

        // her two notes sit at different times, so measure at both
        var frames = [132, 286];
        for (var fi = 0; fi < frames.length; fi++) {
            var t = frames[fi] / comp.frameRate;
            log("\n---- frame " + frames[fi] + " (t=" + t.toFixed(2) + ") ----");
            for (var j = 1; j <= comp.numLayers; j++) {
                var ly = comp.layer(j), tdp = null;
                try { tdp = R2.td(ly); } catch (e) { }
                if (!tdp) continue;
                var d = tdp.value;
                var r = R2.rectC(ly, comp, t);
                var m = R2.modelFor(ly, comp, t, null);
                var n = R2.linesNow(ly, comp, t, m);
                log("L" + j + " [" + ly.name + "] enabled=" + ly.enabled + " keys=" + tdp.numKeys);
                log("     text=[" + String(d.text).replace(/\r/g, " / ").replace(/\x03/g, " ~ ") + "]");
                log("     size=" + d.fontSize.toFixed(1) + " leading=" + d.leading.toFixed(1) +
                    " font=" + d.font + " boxText=" + (d.boxText ? "yes" : "no") +
                    (d.boxText ? (" box=" + d.boxTextSize[0].toFixed(1) + "x" + d.boxTextSize[1].toFixed(1)) : "") +
                    "  lines=" + n);
                log("     l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) +
                    " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1) +
                    "  matteRevealed=" + R2.isMatteRevealed(ly));
            }
            // the shapes behind them, so "fits the box around it" can be checked
            for (var k = 1; k <= comp.numLayers; k++) {
                var sl = comp.layer(k);
                var td2 = null;
                try { td2 = R2.td(sl); } catch (e2) { }
                if (td2) continue;
                if (!/box|shape|rounded|card|button/i.test(sl.name)) continue;
                var r2 = R2.rectC(sl, comp, t);
                log("SHAPE [" + sl.name + "] enabled=" + sl.enabled +
                    "  l=" + r2.l.toFixed(1) + " r=" + r2.r.toFixed(1) +
                    " t=" + r2.t.toFixed(1) + " b=" + r2.b.toFixed(1));
            }
        }
        pr.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e3) {
        log("ERROR: " + e3.toString());
    }

    var of = new File(REPO + "/01_work/probe_nl_ma4.txt");
    of.encoding = "UTF-8";
    of.open("w");
    of.write(out.join("\n") + "\nPROBE-DONE");
    of.close();
})();
