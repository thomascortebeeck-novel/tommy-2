// fix_de_percomp_r2d.jsx - the last DE round-2 item plus two follow-ups.
//
// 1. Reco Tool_2 @f180: "FAHRZEUG-IDENTIFIKATIONSNUMMER must fit in one line,
//    extend the cyan shape to fully cover it, reduce font size if needed."
//    The pill's width is KEYFRAMED (4 keys on ADBE Vector Rect Size), which
//    CLAUDE.md flags as the known-hard case, and sourceRectAtTime returns STALE
//    bounds for it - it reported the same rect at f150 and f180 while the keys
//    differ by 44%. So the pill is driven analytically instead, from constants
//    measured on the DELIVERED FRAMES:
//        rendered width  = SizeX * 0.5091   (f250: 2780.8 -> 1415 px)
//        rendered height = SizeY * 0.6653   (f250:  302.1 ->  201 px)
//    Both were cross-checked against f180 (3057.1 -> 1557, 514.7 -> 343) and
//    agree to within a pixel, so the model is the frame's, not a guess.
//    Only keys 2 and 3 are touched - they are the ones spanning f156..f216, the
//    VIN window. Keys 1 and 4 belong to KENNZEICHEN and MANUELLER AUSWAHL and
//    must not move.
// 2. Market Analyzer_4: shrinking the headline grew the gap between its two
//    layers from 57.8 to 72.3. She asked for a smaller headline, not a looser
//    one - put the delivered gap back.
// 3. Audit every layer this pass moved for a track matte. Moving a
//    matte-revealed layer is what sheared the top off ES TecDoc_4's headline
//    earlier in this feedback round.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_percomp_r2d_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";

    var CX = 0.5091;      // rendered pill px per unit of Rect Size X
    var CY = 0.6653;      // ... and Y
    var PAD_X = 109;      // sibling label padding inside the pill (measured f250)
    var SIZE_Y_1LINE = 302.1;   // the Size Y the 1-line siblings use
    var MAX_PILL = 1778;  // safe zone is 191..1969

    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function td(ly) { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
    function canon(s) {
        var o = "", p = String(s || "").replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < p.length; i++) o += (i ? " / " : "") + p[i].replace(/^\s+|\s+$/g, "");
        return o;
    }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]),
                 cx: (p1[0] + p2[0]) / 2, cy: (p1[1] + p2[1]) / 2 };
    }
    function captureRuns(tdp) {
        var d = tdp.value, n = String(d.text).length, runs = [];
        for (var i = 0; i < n; i++) {
            var cr = d.characterRange(i, i + 1);
            var f = "", s = 0, c = null, ld = 0;
            try { f = cr.font; } catch (e) {}
            try { s = cr.fontSize; } catch (e) {}
            try { ld = cr.leading; } catch (e) {}
            try { c = cr.fillColor; } catch (e) {}
            var key = f + "|" + s + "|" + ld + "|" + (c ? c.join(",") : "");
            if (runs.length && runs[runs.length - 1].key === key) runs[runs.length - 1].end = i + 1;
            else runs.push({ start: i, end: i + 1, key: key, font: f, size: s, leading: ld, color: c });
        }
        return runs;
    }
    function runsLabel(runs) {
        var o = [];
        for (var i = 0; i < runs.length; i++)
            o.push(runs[i].start + "-" + runs[i].end + ":" + runs[i].size.toFixed(1) + "/" + runs[i].font);
        return "[" + o.join(", ") + "]";
    }
    function applyRuns(tdp, runs, newLen, ratio) {
        var d = tdp.value;
        for (var i = 0; i < runs.length; i++) {
            var a = runs[i].start, b = (i === runs.length - 1) ? newLen : runs[i].end;
            if (b > newLen) b = newLen;
            if (a >= b) continue;
            var cr = d.characterRange(a, b);
            try { cr.font = runs[i].font; } catch (e) {}
            try { cr.fontSize = runs[i].size * ratio; } catch (e2) {}
            try { if (runs[i].leading) cr.leading = runs[i].leading * ratio; } catch (e3) {}
            try { if (runs[i].color) cr.fillColor = runs[i].color; } catch (e4) {}
        }
        tdp.setValue(d);
    }
    function setText(ly, newText) {
        var tdp = td(ly), runs = captureRuns(tdp);
        var d = tdp.value; d.text = newText; tdp.setValue(d);
        applyRuns(tdp, runs, newText.length, 1.0);
    }
    function scaleSize(ly, ratio) {
        var tdp = td(ly), runs = captureRuns(tdp);
        applyRuns(tdp, runs, String(tdp.value.text).length, ratio);
    }
    function shift(ly, comp, t, dx, dy) {
        var pos = ly.property("ADBE Transform Group").property("ADBE Position");
        function bump(ax, delta) {
            if (pos.numKeys === 0) {
                var v = pos.value;
                var nv = [v[0], v[1], v[2] === undefined ? 0 : v[2]];
                nv[ax] += delta; pos.setValue(nv);
            } else {
                for (var k = 1; k <= pos.numKeys; k++) {
                    var kv = pos.keyValue(k);
                    var n2 = [kv[0], kv[1], kv[2] === undefined ? 0 : kv[2]];
                    n2[ax] += delta; pos.setValueAtTime(pos.keyTime(k), n2);
                }
            }
        }
        if (dx) {
            var b0 = rectC(ly, comp, t);
            bump(0, 100);
            var per = (rectC(ly, comp, t).l - b0.l) / 100;
            if (Math.abs(per) < 1e-6) { bump(0, -100); log("      x calib FAIL"); }
            else bump(0, dx / per - 100);
        }
        if (dy) {
            var b1 = rectC(ly, comp, t);
            bump(1, 100);
            var per2 = (rectC(ly, comp, t).t - b1.t) / 100;
            if (Math.abs(per2) < 1e-6) { bump(1, -100); log("      y calib FAIL"); }
            else bump(1, dy / per2 - 100);
        }
    }
    function subComp(comp, re) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L.source instanceof CompItem && re.test(L.source.name)) return L.source;
        }
        return null;
    }
    function matteWord(v) {
        if (v === TrackMatteType.NO_TRACK_MATTE) return "none";
        if (v === TrackMatteType.ALPHA) return "ALPHA";
        if (v === TrackMatteType.ALPHA_INVERTED) return "ALPHA_INV";
        if (v === TrackMatteType.LUMA) return "LUMA";
        if (v === TrackMatteType.LUMA_INVERTED) return "LUMA_INV";
        return String(v);
    }

    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        var c, t, r, i;

        // ---------- 1. Reco Tool_2: VIN label on one line + pill -------------
        log("\n===== Reco Tool_2 @f180  VIN label -> one line, pill re-fitted =====");
        c = findComp(P + "Reco Tool_2"); t = 180 / c.frameRate;
        var vin = c.layer(33), sib = c.layer(34), shape = c.layer(36);
        var sibR = rectC(sib, c, t);
        r = rectC(vin, c, t);
        log("   before: text=\"" + canon(String(td(vin).value.text)) + "\"");
        log("           size=" + td(vin).value.fontSize.toFixed(1) + " w=" + r.w.toFixed(1) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " cy=" + r.cy.toFixed(1));
        log("           sibling MANUELLER AUSWAHL cy=" + sibR.cy.toFixed(1) +
            " w=" + sibR.w.toFixed(1) + " size=" + td(sib).value.fontSize.toFixed(1));
        log("   runs before " + runsLabel(captureRuns(td(vin))));

        setText(vin, "Fahrzeug-Identifikationsnummer");
        r = rectC(vin, c, t);
        log("   one line: w=" + r.w.toFixed(1) + " (needs <= " + (MAX_PILL - 2 * PAD_X) + ")");
        var maxText = MAX_PILL - 2 * PAD_X, ratio = 1.0;
        for (i = 0; i < 40; i++) {
            if (rectC(vin, c, t).w <= maxText) break;
            scaleSize(vin, 0.98); ratio *= 0.98;
        }
        r = rectC(vin, c, t);
        log("   shrunk  : ratio=" + ratio.toFixed(3) + " size=" + td(vin).value.fontSize.toFixed(1) +
            " (siblings " + td(sib).value.fontSize.toFixed(1) + ") w=" + r.w.toFixed(1));
        // sit it exactly where the sibling labels sit
        shift(vin, c, t, 1080 - r.cx, sibR.cy - r.cy);
        r = rectC(vin, c, t);
        log("   placed  : l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " cx=" + r.cx.toFixed(1) +
            " cy=" + r.cy.toFixed(1) + " (target cy " + sibR.cy.toFixed(1) + ")");
        log("   runs after  " + runsLabel(captureRuns(td(vin))));

        // pill: keys 2 and 3 only
        var sz = shape.property("ADBE Root Vectors Group").property(1)
                      .property("ADBE Vectors Group").property(1)
                      .property("ADBE Vector Rect Size");
        log("   pill Size keys before:");
        for (i = 1; i <= sz.numKeys; i++)
            log("      key" + i + " f=" + Math.round(sz.keyTime(i) * c.frameRate) +
                " [" + sz.keyValue(i)[0].toFixed(1) + "," + sz.keyValue(i)[1].toFixed(1) + "]" +
                "  -> renders " + (sz.keyValue(i)[0] * CX).toFixed(0) + "x" + (sz.keyValue(i)[1] * CY).toFixed(0));
        var wantPill = r.w + 2 * PAD_X;
        if (wantPill > MAX_PILL) wantPill = MAX_PILL;
        var newX = wantPill / CX;
        for (i = 2; i <= 3; i++) sz.setValueAtTime(sz.keyTime(i), [newX, SIZE_Y_1LINE]);
        log("   pill Size keys after:");
        for (i = 1; i <= sz.numKeys; i++)
            log("      key" + i + " f=" + Math.round(sz.keyTime(i) * c.frameRate) +
                " [" + sz.keyValue(i)[0].toFixed(1) + "," + sz.keyValue(i)[1].toFixed(1) + "]" +
                "  -> renders " + (sz.keyValue(i)[0] * CX).toFixed(0) + "x" + (sz.keyValue(i)[1] * CY).toFixed(0));
        log("   predicted pill " + wantPill.toFixed(0) + " px wide, centred 1080 -> " +
            (1080 - wantPill / 2).toFixed(0) + ".." + (1080 + wantPill / 2).toFixed(0) +
            "   text " + r.l.toFixed(0) + ".." + r.r.toFixed(0) +
            "   padX " + ((wantPill - r.w) / 2).toFixed(0));
        log("   NB pill geometry is analytic (sourceRectAtTime is stale on this");
        log("      shape layer) - it MUST be confirmed on a rendered frame.");

        // ---------- 2. Market Analyzer_4: put the headline gap back ----------
        log("\n===== Market Analyzer_4 @f123  restore the delivered inter-line gap =====");
        c = findComp(P + "Market Analyzer_4"); t = 123 / c.frameRate;
        var a4 = c.layer(12), b4 = c.layer(13);
        var ra = rectC(a4, c, t), rb = rectC(b4, c, t);
        log("   gap now " + (rb.t - ra.b).toFixed(1) + ", delivered was 57.8");
        shift(a4, c, t, 0, (rb.t - ra.b) - 57.8);
        ra = rectC(a4, c, t);
        log("   after: L12 t=" + ra.t.toFixed(1) + " b=" + ra.b.toFixed(1) +
            "  gap=" + (rb.t - ra.b).toFixed(1));

        // ---------- 3. track-matte audit on everything moved this pass -------
        log("\n===== track-matte audit (a moved matte-revealed layer loses lines) =====");
        var MOVED = [["Market Analyzer_3", [18]], ["Market Analyzer_4", [12]],
                     ["Reco Tool_3", [4]], ["TecDoc_3", [5, 6]], ["Reco Tool_2", [33]]];
        for (i = 0; i < MOVED.length; i++) {
            var cc = findComp(P + MOVED[i][0]);
            for (var k = 0; k < MOVED[i][1].length; k++) {
                var ly = cc.layer(MOVED[i][1][k]);
                log("   " + MOVED[i][0] + " L" + MOVED[i][1][k] + " '" + ly.name + "' matte=" +
                    matteWord(ly.trackMatteType) + " parent=" + (ly.parent ? ly.parent.name : "none"));
            }
        }
        var rben = subComp(findComp(P + "Reco Tool_4"), /Reco Tool_Benefits/i);
        var LS = [6, 10, 14, 18];
        for (i = 0; i < LS.length; i++) {
            var pl = rben.layer(LS[i]);
            log("   Reco Tool_Benefits L" + LS[i] + " '" + pl.name + "' matte=" +
                matteWord(pl.trackMatteType) + " parent=" + (pl.parent ? pl.parent.name : "none"));
        }

        app.project.save();
        log("\nSAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d2 = new File(out + ".done"); d2.open("w"); d2.write("1"); d2.close();
})();
