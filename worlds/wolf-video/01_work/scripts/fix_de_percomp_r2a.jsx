// fix_de_percomp_r2a.jsx - DE round 2, per-comp items where the target is
// unambiguous and measured. Everything else is probed at the end for a second
// pass rather than guessed at now.
//
// Each edit is scoped to the layer the comment names. Box widths are SEARCHED
// against a line-count target rather than set to a guessed number - for box text
// the wrap is a step function of the box width, so one measurement per candidate
// is the only honest way to land it (the ES pass proved a guessed width lands
// 3% wide).
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_de_percomp_r2a_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    var P = "DE_WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_";
    var CYAN = [0, 157 / 255, 224 / 255];

    function findComp(n) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === n) return it;
        }
        return null;
    }
    function td(ly) { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
    function rectC(ly, comp, t) {
        comp.time = t;
        var rr = ly.sourceRectAtTime(t, false);
        var p1 = ly.sourcePointToComp([rr.left, rr.top]);
        var p2 = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]),
                 t: Math.min(p1[1], p2[1]), b: Math.max(p1[1], p2[1]),
                 w: Math.abs(p2[0] - p1[0]), h: Math.abs(p2[1] - p1[1]) };
    }
    function nLines(ly, comp, t) {
        var v = td(ly).value;
        var sc = ly.property("ADBE Transform Group").property("ADBE Scale").valueAtTime(t, false)[1] / 100;
        var pitch = v.leading * sc;
        return Math.max(1, Math.round((rectC(ly, comp, t).h - pitch * 0.62) / pitch) + 1);
    }
    function setBox(ly, w) {
        var v = td(ly).value;
        v.boxTextSize = [w, v.boxTextSize[1]];
        td(ly).setValue(v);
    }
    function searchBox(ly, comp, t, wantLines, lo, hi, step, tag) {
        for (var w = lo; w <= hi; w += step) {
            setBox(ly, w);
            if (nLines(ly, comp, t) === wantLines) {
                var r = rectC(ly, comp, t);
                log("      " + tag + " box=" + w + " -> " + wantLines + " line(s), ink w=" +
                    r.w.toFixed(1) + " l=" + r.l.toFixed(1) + " r=" + r.r.toFixed(1));
                return true;
            }
        }
        log("      " + tag + " NO box in [" + lo + "," + hi + "] gives " + wantLines + " line(s)");
        return false;
    }
    function layerByText(comp, re) {
        for (var i = 1; i <= comp.numLayers; i++) {
            var L = comp.layer(i), p = null;
            try { p = L.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
            if (p && re.test(String(p.value.text || ""))) return L;
        }
        return null;
    }
    var touched = [];
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // ---------- 1/2. Range Analyzer_4 @f232 ----------
        // "WENIGER ... needs to be capitalized, move higher so it doesn't overlap"
        // "The next line GROSSERE ABDEKUNG is being cutout, expand textbox if needed"
        var c = findComp(P + "Range Analyzer_4"), t = 232 / 25;
        log("\n== Range Analyzer_4 @f232 ==");
        var L4 = c.layer(4), L5 = c.layer(5);
        var r4 = rectC(L4, c, t), r5 = rectC(L5, c, t);
        log("   before: L4 '" + td(L4).value.text + "' lines=" + nLines(L4, c, t) +
            " t=" + r4.t.toFixed(1) + " b=" + r4.b.toFixed(1) + " w=" + r4.w.toFixed(1));
        log("           L5 ink w=" + r5.w.toFixed(1) + " box=" + td(L5).value.boxTextSize[0].toFixed(1) +
            " (ink wider than box => clipped)  overlap=" + (r4.b - r5.t).toFixed(1));
        // caps, matching its all-caps sibling L5
        var v4 = td(L4).value;
        v4.fontCapsOption = FontCapsOption.FONT_ALL_CAPS;
        td(L4).setValue(v4);
        searchBox(L4, c, t, 1, 1300, 2000, 20, "L4 caps");
        // widen L5 until the ink fits inside its own box
        searchBox(L5, c, t, 1, 1550, 2000, 20, "L5 uncut");
        r4 = rectC(L4, c, t); r5 = rectC(L5, c, t);
        log("   after : L4 lines=" + nLines(L4, c, t) + " t=" + r4.t.toFixed(1) + " b=" + r4.b.toFixed(1) +
            "  L5 t=" + r5.t.toFixed(1) + " ink=" + r5.w.toFixed(1) +
            " box=" + td(L5).value.boxTextSize[0].toFixed(1) +
            "  overlap=" + (r4.b - r5.t).toFixed(1) + " (<=0 is clear)");
        touched.push("Range Analyzer_4");

        // ---------- 3. Market Analyzer_3 @f32 ----------
        // "split the sentence this way: ENTWICKLUNG DES / SCHMIERSTOFFMARKTES NACH"
        // The layer ALREADY stores exactly that 2-line text - it wraps to 3
        // because line 2 is wider than the box. So widen the box, do not re-type.
        c = findComp(P + "Market Analyzer_3"); t = 32 / 25;
        log("\n== Market Analyzer_3 @f32 ==");
        var ml = layerByText(c, /ENTWICKLUNG DES/i);
        if (ml) {
            var rm = rectC(ml, c, t);
            log("   before: lines=" + nLines(ml, c, t) + " ink w=" + rm.w.toFixed(1) +
                " box=" + td(ml).value.boxTextSize[0].toFixed(1) +
                " t=" + rm.t.toFixed(1) + " b=" + rm.b.toFixed(1));
            searchBox(ml, c, t, 2, 1720, 2100, 20, "headline");
            rm = rectC(ml, c, t);
            log("   after : lines=" + nLines(ml, c, t) + " ink w=" + rm.w.toFixed(1) +
                " l=" + rm.l.toFixed(1) + " r=" + rm.r.toFixed(1) +
                " b=" + rm.b.toFixed(1) + " (SEGMENT pill top ~924)");
            touched.push("Market Analyzer_3");
        } else log("   headline layer not found");

        // ---------- 4. API Feed_1 @f160 ----------
        // "Fahrzeugkompatibilitätsdaten must stay whole" - de_fit_plan.json
        // measured 77.41 -> 76.8 (0.8%), flagged safe to apply alone.
        c = findComp(P + "API Feed_1"); t = 160 / 25;
        log("\n== API Feed_1 @f160 ==");
        var al = layerByText(c, /Fahrzeugkompatibilit/i);
        if (al) {
            var ra = rectC(al, c, t);
            log("   before: size=" + td(al).value.fontSize.toFixed(2) + " lines=" + nLines(al, c, t) +
                " w=" + ra.w.toFixed(1) + " box=" + td(al).value.boxTextSize[0].toFixed(1));
            var va = td(al).value; va.fontSize = 76.8; va.leading = 92.89 * (76.8 / 77.41);
            td(al).setValue(va);
            ra = rectC(al, c, t);
            log("   after : size=76.8 lines=" + nLines(al, c, t) + " w=" + ra.w.toFixed(1));
            touched.push("API Feed_1");
        } else log("   layer not found");

        // ---------- 5. API Feed_4 @f369 ----------
        // "Bolden überall die gleiche präzise Antwort"
        c = findComp(P + "API Feed_4"); t = 369 / 25;
        log("\n== API Feed_4 @f369 ==");
        var bl = layerByText(c, /berall die gleiche/i);
        if (bl) {
            var doc = td(bl).value, s = doc.text;
            var norm = s.replace(/\r/g, " ").replace(/\x03/g, " ");
            var i0 = norm.search(/.berall die gleiche pr.zise Antwort/);
            if (i0 < 0) log("   phrase not located");
            else {
                var m = norm.slice(i0).match(/.berall die gleiche pr.zise Antwort/);
                var i1 = i0 + m[0].length;
                doc.characterRange(i0, i1).font = "Titillium-Semibold";
                td(bl).setValue(doc);
                log("   bolded chars " + i0 + "-" + i1 + " = \"" + norm.slice(i0, i1) + "\"");
                touched.push("API Feed_4");
            }
        } else log("   layer not found");

        // ---------- 6. Reco Tool_1 @f250 ----------
        // "DAS RICHTIGE FAHRZEUG is duplicated, remove the second duplicate on
        //  lines 4 and 5, and keep the other one, while making it cyan font"
        // L6 (white, 3 lines) already ends with "richtige Fahrzeug"; L5 repeats
        // it in cyan below. EN's shape is 2 white lines + 1 cyan line, so
        // disabling L5 and colouring L6's last line restores the design.
        c = findComp(P + "Reco Tool_1"); t = 250 / 25;
        log("\n== Reco Tool_1 @f250 ==");
        var dup = layerByText(c, /^DAS RICHTIGE FAHRZEUG/i);
        var main = layerByText(c, /Immer das richtige/i);
        if (dup && main) {
            dup.enabled = false;
            var dm = td(main).value, txt = dm.text;
            var cut = txt.lastIndexOf("\r") + 1;
            dm.characterRange(cut, txt.length).fillColor = CYAN;
            td(main).setValue(dm);
            var rr2 = rectC(main, c, t);
            log("   duplicate layer '" + dup.name + "' disabled");
            log("   last line (chars " + cut + "-" + txt.length + ") = \"" +
                txt.slice(cut) + "\" -> cyan");
            log("   block now t=" + rr2.t.toFixed(1) + " b=" + rr2.b.toFixed(1) +
                " lines=" + nLines(main, c, t));
            touched.push("Reco Tool_1");
        } else log("   layers not found (dup=" + !!dup + " main=" + !!main + ")");

        // ---------- 7. TecDoc_4 @f352 ----------
        // "You reduced the font size too much, please increase"
        // V1 line pitch 58 vs V2 47.5 -> x1.221. V1's widest line was 1580, so the
        // box has to grow with it or the restored size just wraps more.
        c = findComp(P + "TecDoc_4"); t = 352 / 25;
        log("\n== TecDoc_4 @f352 ==");
        var tl = layerByText(c, /Vertrag mit TecAlliance/i);
        if (tl) {
            var rt = rectC(tl, c, t);
            log("   before: size=" + td(tl).value.fontSize.toFixed(2) + " lines=" + nLines(tl, c, t) +
                " w=" + rt.w.toFixed(1) + " box=" + td(tl).value.boxTextSize[0].toFixed(1));
            var vt = td(tl).value;
            vt.fontSize = 38.5 * 1.221; vt.leading = 46.20 * 1.221;
            vt.boxTextSize = [1620, vt.boxTextSize[1]];
            td(tl).setValue(vt);
            rt = rectC(tl, c, t);
            log("   after : size=" + td(tl).value.fontSize.toFixed(2) + " lines=" + nLines(tl, c, t) +
                " w=" + rt.w.toFixed(1) + " l=" + rt.l.toFixed(1) + " r=" + rt.r.toFixed(1) +
                " (V1 widest was 1580)");
            touched.push("TecDoc_4");
        } else log("   layer not found");

        app.project.save();
        log("\nSAVED. comps touched: " + touched.join(", "));
    } catch (err) {
        log("ERROR: " + err.toString() + " @line " + (err.line || "?"));
    }
    var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
    var d = new File(out + ".done"); d.open("w"); d.write("1"); d.close();
})();
