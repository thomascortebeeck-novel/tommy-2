// fix_de_percomp_r2c.jsx - DE round-2, the 11 remaining per-comp items that do
// not need shape surgery. Reco Tool_2's cyan pill is deliberately NOT here: its
// width is keyframed, so it gets its own pass once this one is verified.
//
// Two measurement primitives do the work, because guessing at AE's box-text
// metrics is what produced the errors earlier in this pass:
//
//  * kFactor(layer) - comp px per source unit, read straight off the transform
//    chain via sourcePointToComp. No modelling of parent scales.
//  * lineModel/linesNow - line count from rect height. Calibrated ONCE per layer
//    against the line count read off the DELIVERED frame, so the unknown
//    ascender/descender padding cancels instead of being estimated.
//
// Every text rewrite goes through captureRuns/applyRuns: setting .text or
// .fontSize on the whole document flattens per-character styling, and half these
// layers carry bold emphasis segments.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_percomp_r2c_out.txt";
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
    // comp px per source unit - the whole parent chain, measured not modelled
    function kFactor(ly, comp, t) {
        comp.time = t;
        var a = ly.sourcePointToComp([0, 0]), b = ly.sourcePointToComp([100, 0]);
        return Math.sqrt((b[0] - a[0]) * (b[0] - a[0]) + (b[1] - a[1]) * (b[1] - a[1])) / 100;
    }
    // calibrate on the line count seen in the delivered frame
    function lineModel(ly, comp, t, nNow) {
        var k = kFactor(ly, comp, t), d = td(ly).value;
        var pitch = d.leading * k;
        var h = rectC(ly, comp, t).h;
        return { k: k, size0: d.fontSize, E: h - (nNow - 1) * pitch };
    }
    function linesNow(ly, comp, t, m) {
        var d = td(ly).value;
        var pitch = d.leading * m.k;
        var E = m.E * (d.fontSize / m.size0);
        return Math.round((rectC(ly, comp, t).h - E) / pitch) + 1;
    }
    function pitchOf(ly, comp, t, m) { return td(ly).value.leading * m.k; }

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
    // re-apply captured runs; sizeRatio scales every run's size and leading
    function applyRuns(tdp, runs, newLen, sizeRatio) {
        var d = tdp.value;
        for (var i = 0; i < runs.length; i++) {
            var a = runs[i].start, b = (i === runs.length - 1) ? newLen : runs[i].end;
            if (b > newLen) b = newLen;
            if (a >= b) continue;
            var cr = d.characterRange(a, b);
            try { cr.font = runs[i].font; } catch (e) {}
            try { cr.fontSize = runs[i].size * sizeRatio; } catch (e2) {}
            try { if (runs[i].leading) cr.leading = runs[i].leading * sizeRatio; } catch (e3) {}
            try { if (runs[i].color) cr.fillColor = runs[i].color; } catch (e4) {}
        }
        tdp.setValue(d);
    }
    function setText(ly, newText) {
        var tdp = td(ly), runs = captureRuns(tdp);
        var d = tdp.value; d.text = newText; tdp.setValue(d);
        applyRuns(tdp, runs, newText.length, 1.0);
        return runs;
    }
    function scaleSize(ly, ratio) {
        var tdp = td(ly), runs = captureRuns(tdp);
        applyRuns(tdp, runs, String(tdp.value.text).length, ratio);
    }
    function setBoxW(ly, w) {
        var tdp = td(ly), d = tdp.value;
        d.boxTextSize = [w, d.boxTextSize[1]];
        tdp.setValue(d);
    }
    // calibrated move: probe +100, measure what that was worth, apply the rest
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
    function subComp(comp, nameRe) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i);
            if (L.source instanceof CompItem && nameRe.test(L.source.name)) return L.source;
        }
        return null;
    }
    function usedBy(item) {
        var o = [];
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var k = 1; k <= it.numLayers; k++)
                if (it.layer(k).source === item) { o.push(it.name); break; }
        }
        return o;
    }

    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        var c, t, m, r, r2, i, n;

        // ================= 1. Market Analyzer_3 @f65 =================
        // "Align the word SEGMENT to the middle of the cyan shape"
        log("\n===== 1. Market Analyzer_3 @f65  SEGMENT -> pill centre =====");
        c = findComp(P + "Market Analyzer_3"); t = 65 / c.frameRate;
        var seg = c.layer(18), pill = c.layer(19);
        r = rectC(seg, c, t); r2 = rectC(pill, c, t);
        log("   before: SEGMENT cy=" + r.cy.toFixed(1) + "  pill cy=" + r2.cy.toFixed(1) +
            "  delta=" + (r2.cy - r.cy).toFixed(1));
        shift(seg, c, t, 0, r2.cy - r.cy);
        r = rectC(seg, c, t);
        log("   after : SEGMENT cy=" + r.cy.toFixed(1) + " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) +
            "  (pill l=" + r2.l.toFixed(1) + " r=" + r2.r.toFixed(1) + ")");

        // ================= 2. Market Analyzer_4 @f123 =================
        // "MARKTPOTENTIAL is overlapping the white box, reduce font size of the
        //  whole headline" - headline is TWO layers, so both scale together.
        log("\n===== 2. Market Analyzer_4 @f123  headline down until it clears the card =====");
        c = findComp(P + "Market Analyzer_4"); t = 123 / c.frameRate;
        var h1 = c.layer(12), h2 = c.layer(13), card = c.layer(19);
        var cardTop = rectC(card, c, t).t;
        m = lineModel(h2, c, t, 3);                       // 3 lines in the delivered frame
        r = rectC(h2, c, t);
        log("   before: L13 t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1) + " lines=" + linesNow(h2, c, t, m) +
            "   card top=" + cardTop.toFixed(1) + "  overlap=" + (r.b - cardTop).toFixed(1));
        log("   runs L12 " + runsLabel(captureRuns(td(h1))));
        log("   runs L13 " + runsLabel(captureRuns(td(h2))));
        var target = cardTop - 15, applied = 1.0;
        for (i = 0; i < 22; i++) {
            if (rectC(h2, c, t).b <= target) break;
            scaleSize(h1, 0.98); scaleSize(h2, 0.98); applied *= 0.98;
        }
        r = rectC(h2, c, t);
        log("   after : ratio=" + applied.toFixed(3) + " L13 t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1) +
            " lines=" + linesNow(h2, c, t, m) + " clear by " + (cardTop - r.b).toFixed(1) +
            "  size=" + td(h2).value.fontSize.toFixed(1));
        r2 = rectC(h1, c, t);
        log("           L12 t=" + r2.t.toFixed(1) + " b=" + r2.b.toFixed(1) + " size=" +
            td(h1).value.fontSize.toFixed(1) + "  gap L12->L13 " + (r.t - r2.b).toFixed(1));
        log("   runs L13 after " + runsLabel(captureRuns(td(h2))));

        // ================= 3. Reco Tool_3 @f73 =================
        // "There shouldn't be line breaks in the 3 line headline, move ALLES, WAS
        //  DIE WERKSTATT lower" - the headline is one layer of 1 line above a
        //  layer of 2, and the gap between them is bigger than the leading, so it
        //  reads as two blocks. Close it to the leading.
        log("\n===== 3. Reco Tool_3 @f73  even the headline pitch =====");
        c = findComp(P + "Reco Tool_3"); t = 73 / c.frameRate;
        var t3a = c.layer(4), t3b = c.layer(5);
        m = lineModel(t3b, c, t, 2);
        var pitch3 = pitchOf(t3b, c, t, m);
        r = rectC(t3a, c, t); r2 = rectC(t3b, c, t);
        log("   pitch=" + pitch3.toFixed(1) + "   L4 baseline=" + r.b.toFixed(1) +
            "   L5 last baseline=" + r2.b.toFixed(1) + "  L5 line1 baseline=" + (r2.b - pitch3).toFixed(1));
        var want3 = r2.b - 2 * pitch3;
        log("   L4 should sit at " + want3.toFixed(1) + " -> move down " + (want3 - r.b).toFixed(1));
        shift(t3a, c, t, 0, want3 - r.b);
        r = rectC(t3a, c, t);
        log("   after : L4 t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1) +
            "  gap to L5 line1 top=" + (r2.t - r.b).toFixed(1));

        // ================= 4. TecDoc_1 @f41 =================
        // "PRODUKTKATALOGISIERUNG needs to be in one line, reduce font size of the
        //  whole headline text to ensure it fits" - AE broke the word mid-way
        //  ("PRODUKTKATALOGISIERU / NG"), 6 rendered lines against 4 authored.
        log("\n===== 4. TecDoc_1 @f41  headline down until the 4 authored lines fit =====");
        c = findComp(P + "TecDoc_1"); t = 41 / c.frameRate;
        var td1 = c.layer(5);
        m = lineModel(td1, c, t, 6);                       // 6 in the delivered frame
        r = rectC(td1, c, t);
        log("   before: size=" + td(td1).value.fontSize.toFixed(1) + " lines=" + linesNow(td1, c, t, m) +
            " w=" + r.w.toFixed(1) + " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1));
        log("   runs " + runsLabel(captureRuns(td(td1))));
        applied = 1.0;
        for (i = 0; i < 30; i++) {
            if (linesNow(td1, c, t, m) <= 4) break;
            scaleSize(td1, 0.98); applied *= 0.98;
        }
        r = rectC(td1, c, t);
        log("   after : ratio=" + applied.toFixed(3) + " size=" + td(td1).value.fontSize.toFixed(1) +
            " lines=" + linesNow(td1, c, t, m) + " w=" + r.w.toFixed(1) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1));
        log("   runs after " + runsLabel(captureRuns(td(td1))));

        // ================= 5. TecDoc_3 @f86 =================
        // "adjust headline to the following: VORTEILE DES AUFBAUS (1) AUF EINER
        //  EINHEITLICHEN (2) DATENGRUNDLAGE (3)" - both layers over-wrap and
        //  collide. Widen the boxes rather than shrink: she asked for a line
        //  structure, not a smaller headline. Centre-justified, so re-centre.
        log("\n===== 5. TecDoc_3 @f86  headline to the 3 lines she specified =====");
        c = findComp(P + "TecDoc_3"); t = 86 / c.frameRate;
        var a5 = c.layer(5), b5 = c.layer(6);
        var mA = lineModel(a5, c, t, 2), mB = lineModel(b5, c, t, 3);
        r = rectC(a5, c, t); r2 = rectC(b5, c, t);
        log("   before: L5 lines=" + linesNow(a5, c, t, mA) + " box=" + td(a5).value.boxTextSize[0].toFixed(1) +
            " t=" + r.t.toFixed(1) + " b=" + r.b.toFixed(1) + " cx=" + r.cx.toFixed(1));
        log("           L6 lines=" + linesNow(b5, c, t, mB) + " box=" + td(b5).value.boxTextSize[0].toFixed(1) +
            " t=" + r2.t.toFixed(1) + " b=" + r2.b.toFixed(1) + " cx=" + r2.cx.toFixed(1));
        var cxA = r.cx, cxB = r2.cx;
        var wA = td(a5).value.boxTextSize[0];
        for (i = 0; i < 40; i++) {
            if (linesNow(a5, c, t, mA) <= 1) break;
            wA += 40; setBoxW(a5, wA);
        }
        var wB = td(b5).value.boxTextSize[0];
        for (i = 0; i < 40; i++) {
            if (linesNow(b5, c, t, mB) <= 2) break;
            wB += 40; setBoxW(b5, wB);
        }
        // widening a centre-justified box grows it rightward - put the ink back
        r = rectC(a5, c, t); shift(a5, c, t, cxA - r.cx, 0);
        r2 = rectC(b5, c, t); shift(b5, c, t, cxB - r2.cx, 0);
        // then even the three lines: L5 baseline = L6 line1 baseline - pitch
        var pitch5 = pitchOf(b5, c, t, mB);
        r2 = rectC(b5, c, t); r = rectC(a5, c, t);
        var want5 = r2.b - 2 * pitch5;
        shift(a5, c, t, 0, want5 - r.b);
        r = rectC(a5, c, t); r2 = rectC(b5, c, t);
        log("   after : L5 lines=" + linesNow(a5, c, t, mA) + " box=" + wA.toFixed(1) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " b=" + r.b.toFixed(1) + " cx=" + r.cx.toFixed(1));
        log("           L6 lines=" + linesNow(b5, c, t, mB) + " box=" + wB.toFixed(1) +
            " l=" + r2.l.toFixed(1) + " r=" + r2.r.toFixed(1) + " b=" + r2.b.toFixed(1) + " cx=" + r2.cx.toFixed(1));
        log("           pitch=" + pitch5.toFixed(1) + "  L5->L6 line1 = " + (r2.b - pitch5 - r.b).toFixed(1));

        // ================= 6. API Feed_3 @f310 =================
        // "the entire word Produktspezifikationen needs to be kept on the same
        //  line, as it was before" - the box is narrower than the word, so AE
        //  broke it as "Produktspezifikatio / nen". Widen; do NOT resize, the
        //  three sibling bullets are at this size.
        log("\n===== 6. API Feed_3 @f310  Produktspezifikationen back on one line =====");
        c = findComp(P + "API Feed_3"); t = 310 / c.frameRate;
        var af = c.layer(14), afNeighbour = c.layer(13);   // the right-hand column's icon
        m = lineModel(af, c, t, 2);
        r = rectC(af, c, t);
        log("   before: box=" + td(af).value.boxTextSize[0].toFixed(1) + " lines=" + linesNow(af, c, t, m) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " h=" + r.h.toFixed(1));
        var wAF = td(af).value.boxTextSize[0];
        for (i = 0; i < 30; i++) {
            if (linesNow(af, c, t, m) <= 1) break;
            wAF += 20; setBoxW(af, wAF);
        }
        r = rectC(af, c, t);
        var colRight = rectC(afNeighbour, c, t).l;
        log("   after : box=" + wAF.toFixed(1) + " lines=" + linesNow(af, c, t, m) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1) + " h=" + r.h.toFixed(1) +
            "   right column starts at " + colRight.toFixed(1) +
            (r.r < colRight - 20 ? "  ok" : "  ** TOO CLOSE **"));

        // ================= 7. Range Analyzer_6 @f328 =================
        log("\n===== 7. Range Analyzer_6 @f328  two bullet re-breaks =====");
        c = findComp(P + "Range Analyzer_6"); t = 328 / c.frameRate;
        var ben = subComp(c, /Range analyzer_Benefits/i);
        log("   precomp '" + ben.name + "' used by: " + usedBy(ben).join(", "));
        var tb = Math.min(t, ben.duration - 0.01);
        // bullet 5 - "move bevor die next to vorbereitet, keep Konkurrenz es ist
        // in the 3rd line". Same length, only the break positions move, so the
        // run offsets survive untouched.
        var b5L = ben.layer(22);
        var old5 = String(td(b5L).value.text).replace(/\x03/g, "\r");
        var new5 = "Seien Sie auf neue Fahrzeuge\rvorbereitet, bevor die\rKonkurrenz es ist";
        log("   bullet5 old=\"" + canon(old5) + "\" len=" + old5.length);
        log("   bullet5 new=\"" + canon(new5) + "\" len=" + new5.length +
            (old5.length === new5.length ? "  (same length, run offsets preserved)" : "  ** LENGTH CHANGED **"));
        log("   runs before " + runsLabel(captureRuns(td(b5L))));
        setText(b5L, new5);
        log("   runs after  " + runsLabel(captureRuns(td(b5L))));
        var m5 = lineModel(b5L, ben, tb, 3);
        log("   bullet5 lines=" + linesNow(b5L, ben, tb, m5) + " rect w=" +
            rectC(b5L, ben, tb).w.toFixed(1) + " box=" + td(b5L).value.boxTextSize[0].toFixed(1));
        // bullet 3 - "move Bestandsdaten next to auf". The text is already
        // authored as 2 lines; it renders as 3 because the box is too narrow.
        var b3L = ben.layer(14);
        var m3 = lineModel(b3L, ben, tb, 3);
        r = rectC(b3L, ben, tb);
        log("   bullet3 before: lines=" + linesNow(b3L, ben, tb, m3) + " box=" +
            td(b3L).value.boxTextSize[0].toFixed(1) + " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1));
        var w3 = td(b3L).value.boxTextSize[0];
        for (i = 0; i < 40; i++) {
            if (linesNow(b3L, ben, tb, m3) <= 2) break;
            w3 += 25; setBoxW(b3L, w3);
        }
        r = rectC(b3L, ben, tb);
        log("   bullet3 after : lines=" + linesNow(b3L, ben, tb, m3) + " box=" + w3.toFixed(1) +
            " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1));

        // ================= 8. Reco Tool_4 @f348 =================
        // Two comments: split bullet 2 (and the deck's trailing "und" is missing
        // from the render), and align every bullet - left edge to USP 3/4, and
        // vertically to the middle of its own icon.
        log("\n===== 8. Reco Tool_4 @f348  bullet 2 split + alignment =====");
        c = findComp(P + "Reco Tool_4"); t = 348 / c.frameRate;
        var rben = subComp(c, /Reco Tool_Benefits/i);
        log("   precomp '" + rben.name + "' used by: " + usedBy(rben).join(", "));
        var rt = Math.min(t, rben.duration - 0.01);
        var B2 = rben.layer(10);
        log("   bullet2 old=\"" + canon(String(td(B2).value.text)) + "\"");
        log("   runs before " + runsLabel(captureRuns(td(B2))));
        setText(B2, "St\u00e4rkt das Vertrauen\rder Kunden und");
        log("   bullet2 new=\"" + canon(String(td(B2).value.text)) + "\"  (deck: 'St\u00e4rkt das Vertrauen der Kunden und')");
        log("   runs after  " + runsLabel(captureRuns(td(B2))));

        // text layer -> the gear ring whose middle it must sit on
        var ROWS = [[6, 4], [10, 8], [14, 12], [18, 16]];
        var LEFTREF = rectC(rben.layer(14), rben, rt).l;   // USP 3, her stated reference
        log("   left reference (USP 3) = " + LEFTREF.toFixed(1));
        for (i = 0; i < ROWS.length; i++) {
            var txt = rben.layer(ROWS[i][0]), icon = rben.layer(ROWS[i][1]);
            var rr = rectC(txt, rben, rt), ri = rectC(icon, rben, rt);
            var dx = LEFTREF - rr.l, dy = ri.cy - rr.cy;
            log("   bullet" + (i + 1) + " before l=" + rr.l.toFixed(1) + " cy=" + rr.cy.toFixed(1) +
                "  icon cy=" + ri.cy.toFixed(1) + "  dx=" + dx.toFixed(1) + " dy=" + dy.toFixed(1));
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) shift(txt, rben, rt, dx, dy);
            rr = rectC(txt, rben, rt);
            log("            after  l=" + rr.l.toFixed(1) + " cy=" + rr.cy.toFixed(1) +
                " r=" + rr.r.toFixed(1) + "  residual dy=" + (ri.cy - rr.cy).toFixed(1));
        }

        // ================= containment sweep on everything touched =============
        log("\n===== edge check (comp 2160 wide; flag outside 100..2060) =====");
        var CH = [["Market Analyzer_3", 65, [18]], ["Market Analyzer_4", 123, [12, 13]],
                  ["Reco Tool_3", 73, [4, 5]], ["TecDoc_1", 41, [5]],
                  ["TecDoc_3", 86, [5, 6]], ["API Feed_3", 310, [14]]];
        for (i = 0; i < CH.length; i++) {
            var cc = findComp(P + CH[i][0]), tt = CH[i][1] / cc.frameRate;
            for (var kk = 0; kk < CH[i][2].length; kk++) {
                var ly = cc.layer(CH[i][2][kk]);
                var rr2 = rectC(ly, cc, tt);
                log("   " + CH[i][0] + " L" + CH[i][2][kk] + " l=" + rr2.l.toFixed(1) +
                    " r=" + rr2.r.toFixed(1) + " t=" + rr2.t.toFixed(1) + " b=" + rr2.b.toFixed(1) +
                    ((rr2.l < 100 || rr2.r > 2060) ? "  ** OVER EDGE **" : "  ok"));
            }
        }
        log("\n===== precomp edge check (precomp space) =====");
        var PC = [[ben, [14, 22], tb, "Range analyzer_Benefits"], [rben, [6, 10, 14, 18], rt, "Reco Tool_Benefits"]];
        for (i = 0; i < PC.length; i++) {
            for (n = 0; n < PC[i][1].length; n++) {
                var pl = PC[i][0].layer(PC[i][1][n]);
                var pr = rectC(pl, PC[i][0], PC[i][2]);
                log("   " + PC[i][3] + " L" + PC[i][1][n] + " l=" + pr.l.toFixed(1) +
                    " r=" + pr.r.toFixed(1) + (pr.r > 2060 ? "  ** OVER EDGE **" : "  ok"));
            }
        }

        app.project.save();
        log("\nSAVED");
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w"); fo.write(res.join("\n")); fo.close();
    var d2 = new File(out + ".done"); d2.open("w"); d2.write("1"); d2.close();
})();
