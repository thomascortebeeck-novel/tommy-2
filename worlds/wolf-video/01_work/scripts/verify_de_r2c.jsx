// verify_de_r2c.jsx - read back every layer this pass touched and report its
// rendered line count, measured rather than assumed.
//
// Line count comes from a leading probe: bump leading by +100 source units,
// measure how much the rect grew, divide by 100 * (comp px per source unit).
// That is (lines - 1) exactly, with the unknown ascender/descender padding
// cancelling out. Leading is restored and the character runs re-applied, so the
// probe leaves the project as it found it.
//
// This exists because rect WIDTH cannot answer the question: a box-text layer
// that wraps reports the BOX width, which is how "one line: w=1665.9" was read
// as a one-liner when the text was still wrapping.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/verify_de_r2c_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";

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
    function kFactor(ly, comp, t) {
        comp.time = t;
        var a = ly.sourcePointToComp([0, 0]), b = ly.sourcePointToComp([100, 0]);
        return Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / 100;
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
    function applyRuns(tdp, runs, newLen) {
        var d = tdp.value;
        for (var i = 0; i < runs.length; i++) {
            var a = runs[i].start, b = (i === runs.length - 1) ? newLen : runs[i].end;
            if (b > newLen) b = newLen;
            if (a >= b) continue;
            var cr = d.characterRange(a, b);
            try { cr.font = runs[i].font; } catch (e) {}
            try { cr.fontSize = runs[i].size; } catch (e2) {}
            try { if (runs[i].leading) cr.leading = runs[i].leading; } catch (e3) {}
            try { if (runs[i].color) cr.fillColor = runs[i].color; } catch (e4) {}
        }
        tdp.setValue(d);
    }
    function nLines(ly, comp, t) {
        var tdp = td(ly), runs = captureRuns(tdp);
        var k = kFactor(ly, comp, t);
        var h0 = rectC(ly, comp, t).h;
        var d = tdp.value, base = d.leading;
        d.leading = base + 100; tdp.setValue(d);
        var h1 = rectC(ly, comp, t).h;
        applyRuns(tdp, runs, String(tdp.value.text).length);   // restores leading too
        var back = td(ly).value.leading;
        return { n: 1 + Math.round((h1 - h0) / (100 * k)),
                 restored: Math.abs(back - base) < 0.01, h: h0 };
    }
    function report(label, ly, comp, t, expect) {
        var r = rectC(ly, comp, t), L = nLines(ly, comp, t);
        var ok = (expect === null) ? "" : (L.n === expect ? "  OK" : "  ** EXPECTED " + expect + " **");
        log("   " + label + ": lines=" + L.n + ok +
            " size=" + td(ly).value.fontSize.toFixed(1) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) +
            " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1) + " h=" + r.h.toFixed(1) +
            (L.restored ? "" : "  ** LEADING NOT RESTORED **"));
        log("        text=\"" + canon(String(td(ly).value.text)) + "\"");
    }
    function subComp(comp, re) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L.source instanceof CompItem && re.test(L.source.name)) return L.source;
        }
        return null;
    }

    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        var c, t;

        c = findComp(P + "Reco Tool_2"); t = 180 / c.frameRate;
        log("\n== Reco Tool_2 @f180  (VIN must be 1 line) ==");
        report("L33 VIN", c.layer(33), c, t, 1);
        report("L34 sibling", c.layer(34), c, t, 1);

        c = findComp(P + "TecDoc_1"); t = 41 / c.frameRate;
        log("\n== TecDoc_1 @f41  (headline must be the 4 authored lines) ==");
        report("L5 headline", c.layer(5), c, t, 4);

        c = findComp(P + "TecDoc_3"); t = 86 / c.frameRate;
        log("\n== TecDoc_3 @f86  (1 + 2 = the 3 lines she specified) ==");
        report("L5", c.layer(5), c, t, 1);
        report("L6", c.layer(6), c, t, 2);

        c = findComp(P + "Market Analyzer_4"); t = 123 / c.frameRate;
        log("\n== Market Analyzer_4 @f123 ==");
        report("L12", c.layer(12), c, t, 1);
        report("L13", c.layer(13), c, t, 3);
        log("   card top=" + rectC(c.layer(19), c, t).t.toFixed(1) +
            "  headline bottom=" + rectC(c.layer(13), c, t).b.toFixed(1));

        c = findComp(P + "API Feed_3"); t = 310 / c.frameRate;
        log("\n== API Feed_3 @f310 ==");
        report("L14 Produktspezifikationen", c.layer(14), c, t, 1);

        c = findComp(P + "Range Analyzer_6"); t = 328 / c.frameRate;
        var ben = subComp(c, /Range analyzer_Benefits/i);
        var tb = Math.min(t, ben.duration - 0.01);
        log("\n== Range Analyzer_6 @f328 benefits ==");
        report("L14 bullet3", ben.layer(14), ben, tb, 2);
        report("L22 bullet5", ben.layer(22), ben, tb, 3);

        c = findComp(P + "Reco Tool_4"); t = 348 / c.frameRate;
        var rb = subComp(c, /Reco Tool_Benefits/i);
        var rt = Math.min(t, rb.duration - 0.01);
        log("\n== Reco Tool_4 @f348 benefits ==");
        report("L6 bullet1", rb.layer(6), rb, rt, 3);
        report("L10 bullet2", rb.layer(10), rb, rt, 2);
        report("L14 bullet3", rb.layer(14), rb, rt, 2);
        report("L18 bullet4", rb.layer(18), rb, rt, 2);

        c = findComp(P + "Reco Tool_3"); t = 73 / c.frameRate;
        log("\n== Reco Tool_3 @f73 ==");
        report("L4", c.layer(4), c, t, 1);
        report("L5", c.layer(5), c, t, 2);

        c = findComp(P + "Market Analyzer_3"); t = 65 / c.frameRate;
        log("\n== Market Analyzer_3 @f65 ==");
        report("L18 SEGMENT", c.layer(18), c, t, 1);
        log("   pill cy=" + rectC(c.layer(19), c, t).cy.toFixed(1) +
            "  SEGMENT cy=" + rectC(c.layer(18), c, t).cy.toFixed(1));

        app.project.save();
        log("\nSAVED (leading probes restored)");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d2 = new File(out + ".done"); d2.open("w"); d2.write("1"); d2.close();
})();
