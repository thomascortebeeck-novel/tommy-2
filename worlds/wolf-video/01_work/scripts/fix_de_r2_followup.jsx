// fix_de_r2_followup.jsx - the two DE items the main apply pass left short.
//
// Deliberately NOT a re-run of apply_r2_spec.jsx: `shift` is not idempotent, so
// re-running it would move the five outros and Reco Tool_3 a second time. This
// touches only the two layers that still need work.
//
// 1) Range Analyzer_4 L5 'higher coverage ' - the shift was refused by the
//    matte-revealed guard. Overriding it here is evidenced, not casual: the
//    matte (L6 'Hide text') is STATIC (pK=0, scale 100) and its reveal window
//    spans y 727.2..1234.9, while L5's ink is only ~140px tall at y 678..815.
//    Moving it down 70px puts the ink at ~748..885, comfortably inside that
//    window, so nothing can be revealed-away. The matte was widened to
//    226.6..1914.5 in the same pass, which now clears L5's ink (312.5..1904.7).
//
// 2) API Feed_1 L10 - widenForWord grew the box by only ~6 units because the
//    word measured 987px against a 995px box, i.e. it "already fit" by 8px.
//    That margin is too thin to explain away the mid-word break seen in the
//    render, so give it real headroom: there is room to x=1870 and the ink
//    currently ends at 1764.6.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var SRC = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/";
    var out = REPO + "/01_work/fix_de_r2_followup_out.txt";
    $.evalFile(new File(REPO + "/01_work/scripts/r2_lib.jsx"));
    var res = [];
    function log(s) { res.push(s); }

    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(SRC + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";

        // ---- 1. Range Analyzer_4: move the matte-revealed line down --------
        var c1 = R2.findComp(P + "Range Analyzer_4");
        if (!c1) log("Range Analyzer_4 NOT FOUND");
        else {
            var t1 = 232 / c1.frameRate;
            c1.time = t1;
            var L5 = R2.layerByName(c1, "higher coverage ");
            var L6 = R2.layerByName(c1, "Hide text");
            if (!L5) log("L5 not found");
            else {
                var b = R2.rectC(L5, c1, t1);
                var mb = L6 ? R2.rectC(L6, c1, t1) : null;
                log("\nRange Analyzer_4 L5 before: x " + b.l.toFixed(1) + ".." + b.r.toFixed(1) +
                    " y " + b.t.toFixed(1) + ".." + b.b.toFixed(1));
                if (mb) log("  matte window:            x " + mb.l.toFixed(1) + ".." + mb.r.toFixed(1) +
                            " y " + mb.t.toFixed(1) + ".." + mb.b.toFixed(1));
                R2.shift(L5, c1, t1, 0, 70, function (s) { log("  " + s); });
                var a = R2.rectC(L5, c1, t1);
                log("Range Analyzer_4 L5 after:  x " + a.l.toFixed(1) + ".." + a.r.toFixed(1) +
                    " y " + a.t.toFixed(1) + ".." + a.b.toFixed(1));
                if (mb) {
                    var insideY = (a.t >= mb.t && a.b <= mb.b);
                    var insideX = (a.l >= mb.l && a.r <= mb.r);
                    log("  contained by matte? y=" + insideY + "  x=" + insideX +
                        (insideX && insideY ? "  OK" : "  <-- STILL CLIPPED"));
                }
                // and confirm it now clears the layer above it
                var L4 = R2.layerByName(c1, "Weniger Artikelnummern,");
                if (L4) {
                    var r4 = R2.rectC(L4, c1, t1);
                    log("  L4 bottom " + r4.b.toFixed(1) + " vs L5 top " + a.t.toFixed(1) +
                        "  gap=" + (a.t - r4.b).toFixed(1) + (a.t > r4.b ? "  OK" : "  <-- STILL OVERLAPPING"));
                }
            }
        }

        // ---- 2. API Feed_1: give the long word real headroom ---------------
        var c2 = R2.findComp(P + "API Feed_1");
        if (!c2) log("API Feed_1 NOT FOUND");
        else {
            var t2 = 160 / c2.frameRate;
            c2.time = t2;
            var tgt = null;
            for (var i = 1; i <= c2.numLayers; i++) {
                var ly = c2.layer(i), tdp = null;
                try { tdp = R2.td(ly); } catch (e) { continue; }
                if (tdp && String(tdp.value.text).indexOf("Fahrzeugkompatibilit") >= 0) { tgt = ly; break; }
            }
            if (!tgt) log("\nAPI Feed_1 target layer NOT FOUND");
            else {
                var d = R2.td(tgt).value;
                var k = R2.kFactor(tgt, c2, t2);
                var r0 = R2.rectC(tgt, c2, t2);
                log("\nAPI Feed_1 before: boxW=" + d.boxTextSize[0].toFixed(1) +
                    " ink x " + r0.l.toFixed(1) + ".." + r0.r.toFixed(1) + " h=" + r0.h.toFixed(1));
                // grow the box so the ink may reach 1830, well inside the card
                // (Rounded box shape 2 ends at 1968.6) and inside maxRight 1870
                var roomPx = 1830 - r0.l;
                var newUnits = roomPx / k;
                if (newUnits > d.boxTextSize[0]) {
                    R2.setBoxW(tgt, newUnits);
                    var r1 = R2.rectC(tgt, c2, t2);
                    log("API Feed_1 after:  boxW=" + newUnits.toFixed(1) +
                        " ink x " + r1.l.toFixed(1) + ".." + r1.r.toFixed(1) + " h=" + r1.h.toFixed(1));
                    log("  height change " + (r1.h - r0.h).toFixed(1) +
                        " px (negative means a line was recovered)");
                } else log("API Feed_1: box already wider than target");
            }
        }

        app.project.save();
        log("\nSAVED");
    } catch (e) {
        log("EXCEPTION: " + e.toString() + " line " + (e.line || "?"));
    }
    var fo = new File(out);
    fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var dd = new File(out + ".done"); dd.open("w"); dd.write("1"); dd.close();
})();
