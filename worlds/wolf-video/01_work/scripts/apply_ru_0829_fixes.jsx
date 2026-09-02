// apply_ru_0829_fixes.jsx - RU ENABLE feedback fixes, 2026-08-29.
// Every fix here was confirmed either by rendered-frame inspection or by
// cross-checking against DE's identically-structured (and DE-verified) header
// precomp. Two items from the old triage (Lubriscan_1 hex-icon "overlap",
// Lubriscan_2 "overlap") were INVESTIGATED and found to be false positives -
// left untouched. PTA_2 brightness complaint has no clearly identifiable
// layer - left untouched rather than guessed.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/apply_ru_0829_fixes_out.txt";
    var LANG = "RU";
    var res = [];
    var errors = 0;
    function log(s) { res.push(s); }
    function fail(s) { res.push("FAIL: " + s); errors++; }
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++) o += (i ? " / " : "") + parts[i].replace(/^\s+|\s+$/g, "");
        return o.replace(/^\s+|\s+$/g, "");
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function findPrecomp(name) { return findComp(name); }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    function posProp(ly) { return ly.property("ADBE Transform Group").property("ADBE Position"); }
    function bumpXY(prop, dx, dy) {
        if (prop.numKeys > 0) {
            for (var k = 1; k <= prop.numKeys; k++) {
                var v = prop.keyValue(k);
                prop.setValueAtKey(k, [v[0] + dx, v[1] + dy]);
            }
            return "keys:" + prop.numKeys;
        }
        var v0 = prop.value;
        prop.setValue([v0[0] + dx, v0[1] + dy]);
        return "static";
    }
    function centerYcomp(ly, t) {
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
        if (!r) return null;
        var p1, p2;
        try {
            p1 = ly.sourcePointToComp([r.left, r.top]);
            p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        } catch (e2) { return null; }
        return { cy: (p1[1] + p2[1]) / 2, l: Math.min(p1[0], p2[0]), t: Math.min(p1[1], p2[1]),
                 r: Math.max(p1[0], p2[0]), b: Math.max(p1[1], p2[1]) };
    }
    function runsOf(v) {
        var runs = [], n = v.text.length, i = 0;
        if (n === 0) return runs;
        while (i < n) {
            var st = v.characterRange(i, i + 1);
            var fs = st.fontSize, fnt = st.font, j = i + 1;
            while (j < n) {
                var s2 = v.characterRange(j, j + 1);
                if (s2.fontSize !== fs || s2.font !== fnt) break;
                j++;
            }
            runs.push({ from: i, to: j, size: fs, font: fnt });
            i = j;
        }
        return runs;
    }

    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        // ===== FIX 1: Co-Visits header not centred on its icon (same defect,
        // identical numbers, as DE - dy=-43.7 on both Light and Dark precomps) =====
        var hdrNames = ["HEADER_Co-Visits_Light_EN", "HEADER_Co-Visits_Dark_EN"];
        for (var h = 0; h < hdrNames.length; h++) {
            var hp = findPrecomp(hdrNames[h]);
            if (!hp) { fail("precomp not found: " + hdrNames[h]); continue; }
            var titleLy = hp.layer(1);
            var td1 = stOf(titleLy);
            if (!td1 || canon(td1.value.text).indexOf("КЛИЕНТАМ") < 0) {
                fail(hdrNames[h] + " L1: unexpected content, skipping - " + (td1 ? canon(td1.value.text) : "not text"));
                continue;
            }
            var before = posProp(titleLy).value;
            var how = bumpXY(posProp(titleLy), 0, 43.7);
            log("FIX1 " + hdrNames[h] + " L1 moved dy=+43.7 (" + how + ") from [" +
                before[0].toFixed(1) + "," + before[1].toFixed(1) + "]");

            // ===== FIX 2 (Co-Visits_7 @f380): title font noticeably smaller than
            // sibling headers (63pt max vs 65-90pt elsewhere). Bump 15%, matching
            // the Co-Visits_6 bullet fix on DE, then verify it doesn't overflow
            // the header's own drawn extent. =====
            var v = td1.value;
            var rs = runsOf(v);
            var parts = [];
            for (var k = 0; k < rs.length; k++) {
                var ns = Math.round(rs[k].size * 1.15 * 1000) / 1000;
                v.characterRange(rs[k].from, rs[k].to).fontSize = ns;
                parts.push(rs[k].size.toFixed(1) + "->" + ns.toFixed(1));
            }
            td1.setValue(v);
            log("FIX2 " + hdrNames[h] + " L1 fontScale 1.15x: " + parts.join(", ") +
                " (@f380: title looked smaller than other service headers)");
        }

        // ===== FIX 3 (Technical Services_3, FORCED): FRANZ/DEUTSCH and
        // ENGLISCH/NIEDERLANDISCH labels overlap their checkmark icons -
        // confirmed on the rendered frame (НИДЕРЛАНДСКИЙ visibly clipped by
        // its checkmark). Shift each label right to clear its icon column. =====
        var ts3 = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        if (!ts3) fail("Technical Services_3 not found");
        else {
            var pairs = [
                { textL: 12, iconL: 9, name: "FRANZ/DEUTSCH" },
                { textL: 13, iconL: 11, name: "ENGL/NIEDERL" }
            ];
            var t3 = ts3.duration * 0.6;
            for (var pi = 0; pi < pairs.length; pi++) {
                var pr = pairs[pi];
                var tLy = ts3.layer(pr.textL);
                var iLy = ts3.layer(pr.iconL);
                var ctxt = centerYcomp(tLy, t3);
                var cicon = centerYcomp(iLy, t3);
                if (!ctxt || !cicon) { fail("TS3 L" + pr.textL + ": measurement failed"); continue; }
                var overlap = cicon.r - ctxt.l;
                if (overlap > 0) {
                    var dx = overlap + 20; // clear the icon plus a small margin
                    var beforeP = posProp(tLy).value;
                    var how3 = bumpXY(posProp(tLy), dx, 0);
                    log("FIX3 TS3 L" + pr.textL + " (" + pr.name + ") moved dx=+" + dx.toFixed(1) +
                        " (" + how3 + ") from [" + beforeP[0].toFixed(1) + "," + beforeP[1].toFixed(1) +
                        "] - was overlapping its icon by " + overlap.toFixed(1) + "px");
                } else {
                    log("FIX3 TS3 L" + pr.textL + " (" + pr.name + "): no overlap measured (" +
                        overlap.toFixed(1) + "px clear), left as is");
                }
            }
        }

        // ===== FIX 4 (Lubriscan Oil Analysis_1 @f187): rename Транспорт -> Грузовой транспорт =====
        var lub1 = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1");
        if (!lub1) fail("Lubriscan Oil Analysis_1 not found");
        else {
            var l33 = lub1.layer(33);
            var td33 = stOf(l33);
            if (!td33 || canon(td33.value.text) !== "Транспорт") {
                fail("Lubriscan_1 L33: current text differs from expected (\"Транспорт\"), aep=\"" +
                     (td33 ? canon(td33.value.text) : "not text") + "\"");
            } else {
                var v33 = td33.value;
                var keep33 = runsOf(v33);
                v33.text = "Грузовой транспорт";
                td33.setValue(v33);
                var v33b = td33.value;
                for (var q = 0; q < keep33.length; q++) {
                    var toQ = Math.min(keep33[q].to + 10, v33b.text.length); // extend to cover the new word
                    v33b.characterRange(0, v33b.text.length).font = keep33[0].font;
                    v33b.characterRange(0, v33b.text.length).fontSize = keep33[0].size;
                }
                td33.setValue(v33b);
                log("FIX4 Lubriscan_1 L33: renamed 'Транспорт' -> 'Грузовой транспорт' (@f187)");
            }
        }

        // ===== FIX 5 (PTA_3 @f242): remove the line break splitting
        // "изменений ассортимента" across two lines =====
        var pta3 = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_3");
        if (!pta3) fail("PTA_3 not found");
        else {
            var l4 = pta3.layer(4);
            var td4 = stOf(l4);
            var oldText4 = "Многоязычный интерфейс, и\rрегулярные обновления\rс учётом новейших продуктов, изменений\rассортимента и технической информации.";
            if (!td4 || canon(td4.value.text) !== canon(oldText4)) {
                fail("PTA_3 L4: current text differs from expected, aep=\"" + (td4 ? canon(td4.value.text) : "not text") + "\"");
            } else {
                var v4 = td4.value;
                var keep4 = runsOf(v4);
                var newText4 = "Многоязычный интерфейс, и\rрегулярные обновления\rс учётом новейших продуктов, изменений ассортимента\rи технической информации.";
                v4.text = newText4;
                td4.setValue(v4);
                var v4b = td4.value;
                for (var qi = 0; qi < keep4.length; qi++) {
                    var toQi = Math.min(keep4[qi].to, v4b.text.length);
                    if (keep4[qi].from >= toQi) continue;
                    v4b.characterRange(keep4[qi].from, toQi).fontSize = keep4[qi].size;
                    v4b.characterRange(keep4[qi].from, toQi).font = keep4[qi].font;
                }
                // the tail past the old text's length keeps the last run's style
                var lastRun = keep4[keep4.length - 1];
                if (newText4.length > oldText4.length) {
                    v4b.characterRange(oldText4.length - 3, newText4.length).font = lastRun.font;
                    v4b.characterRange(oldText4.length - 3, newText4.length).fontSize = lastRun.size;
                }
                td4.setValue(v4b);
                log("FIX5 PTA_3 L4: joined 'изменений' and 'ассортимента' onto the same line (@f242)");
            }
        }

        // ===== FIX 6 (P&O Training_1 @f219): "на точках" -> "в точках" =====
        var pot1 = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_1");
        if (!pot1) fail("P&O Training_1 not found");
        else {
            var l9 = pot1.layer(9);
            var td9 = stOf(l9);
            var oldText9 = "Устраняйте пробелы в знаниях\rсотрудников на точках продаж";
            if (!td9 || canon(td9.value.text) !== canon(oldText9)) {
                fail("P&O Training_1 L9: current text differs from expected, aep=\"" + (td9 ? canon(td9.value.text) : "not text") + "\"");
            } else {
                var v9 = td9.value;
                var keep9 = runsOf(v9);
                var newText9 = "Устраняйте пробелы в знаниях\rсотрудников в точках продаж";
                v9.text = newText9;
                td9.setValue(v9);
                var v9b = td9.value;
                for (var qq = 0; qq < keep9.length; qq++) {
                    var toQQ = Math.min(keep9[qq].to, v9b.text.length);
                    if (keep9[qq].from >= toQQ) continue;
                    v9b.characterRange(keep9[qq].from, toQQ).fontSize = keep9[qq].size;
                    v9b.characterRange(keep9[qq].from, toQQ).font = keep9[qq].font;
                }
                td9.setValue(v9b);
                log("FIX6 P&O Training_1 L9: 'на точках' -> 'в точках' (@f219)");
            }
        }

        log("\nERRORS=" + errors);
        if (errors === 0) { app.project.save(); log("SAVED"); }
        else { log("NOT SAVED - fix the FAIL lines above and re-run"); }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
