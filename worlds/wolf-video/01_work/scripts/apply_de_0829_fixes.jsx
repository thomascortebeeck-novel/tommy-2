// apply_de_0829_fixes.jsx - the 7 DE ENABLE feedback items from Thomas, 2026-08-29.
// Surgical edits to the DELIVERED DE_WL_AMF_2026_360 Tree_Enable pillar.aep.
// Evidence for each fix was gathered live (probe_de_enable_0829*.jsx,
// probe_lub1_settle.jsx) before writing this - see chat for the measurements.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/apply_de_0829_fixes_out.txt";
    var LANG = "DE";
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
    function findPrecomp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    function posProp(ly) {
        return ly.property("ADBE Transform Group").property("ADBE Position");
    }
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
        return { cy: (p1[1] + p2[1]) / 2, w: Math.abs(p2[0] - p1[0]) };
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
    function setTextWithRuns(ly, newText, boldSpans, regularFont, boldFont, baseSize) {
        // boldSpans: [[startSubstr, endSubstrExclusiveIdx]] computed by caller via indexOf
        var td = stOf(ly);
        var v = td.value;
        v.text = newText;
        td.setValue(v);
        var v2 = td.value;
        v2.characterRange(0, newText.length).font = regularFont;
        v2.characterRange(0, newText.length).fontSize = baseSize;
        for (var i = 0; i < boldSpans.length; i++) {
            var s = boldSpans[i][0], e = boldSpans[i][1];
            if (s < e) v2.characterRange(s, e).font = boldFont;
        }
        td.setValue(v2);
    }

    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File(FOLDER + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        // ===== FIX 1: Co-Visits header title not centred on its icon =====
        // dy=-43.7 measured on BOTH Light and Dark header precomps (shared by
        // Co-Visits_1..7); all other 5 header families measured dy=+1.3 (fine).
        var hdrNames = ["HEADER_Co-Visits_Light_EN", "HEADER_Co-Visits_Dark_EN"];
        for (var h = 0; h < hdrNames.length; h++) {
            var hp = findPrecomp(hdrNames[h]);
            if (!hp) { fail("precomp not found: " + hdrNames[h]); continue; }
            var titleLy = hp.layer(1);
            var td1 = stOf(titleLy);
            if (!td1 || canon(td1.value.text).indexOf("KUNDENBESUCHE") < 0) {
                fail(hdrNames[h] + " L1: unexpected content, skipping - " + (td1 ? canon(td1.value.text) : "not text"));
                continue;
            }
            var before = posProp(titleLy).value;
            var how = bumpXY(posProp(titleLy), 0, 43.7);
            log("FIX1 " + hdrNames[h] + " L1 moved dy=+43.7 (" + how + ") from [" +
                before[0].toFixed(1) + "," + before[1].toFixed(1) + "]  (Co-Visits header title recentred on icon)");
        }

        // ===== FIX 2: Co-Visits_6 - increase bullet font size, recentre to icon =====
        var cv6 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_6");
        if (!cv6) { fail("Co-Visits_6 not found"); }
        else {
            var benHost = null;
            for (var L = 1; L <= cv6.numLayers; L++) {
                var s = cv6.layer(L).source;
                if (s instanceof CompItem && s.name === "CoVisits_Benefits_EN") { benHost = s; break; }
            }
            if (!benHost) fail("CoVisits_Benefits_EN precomp not found");
            else {
                var bt = benHost.duration * 0.5;
                var bullets = [
                    { textL: 5, iconL: 4 },
                    { textL: 8, iconL: 7 },
                    { textL: 11, iconL: 10 },
                    { textL: 14, iconL: 13 },
                    { textL: 17, iconL: 16 }
                ];
                var SCALE = 1.15;
                for (var bi = 0; bi < bullets.length; bi++) {
                    var b = bullets[bi];
                    var tLy = benHost.layer(b.textL);
                    var iLy = benHost.layer(b.iconL);
                    var td2 = stOf(tLy);
                    if (!td2) { fail("Co-Visits_6 bullet L" + b.textL + ": not text"); continue; }
                    var v = td2.value;
                    var rs = runsOf(v);
                    var parts = [];
                    for (var k = 0; k < rs.length; k++) {
                        var ns = Math.round(rs[k].size * SCALE * 1000) / 1000;
                        v.characterRange(rs[k].from, rs[k].to).fontSize = ns;
                        parts.push(rs[k].size.toFixed(1) + "->" + ns.toFixed(1));
                    }
                    td2.setValue(v);
                    // recentre to icon after the size change
                    var cIcon = centerYcomp(iLy, bt);
                    var cText = centerYcomp(tLy, bt);
                    if (cIcon && cText) {
                        var dy = cIcon.cy - cText.cy;
                        var how2 = bumpXY(posProp(tLy), 0, dy);
                        log("FIX2 Co-Visits_6 bullet L" + b.textL + " fontScale " + parts.join(", ") +
                            "; recentred dy=" + dy.toFixed(1) + " (" + how2 + ")");
                    } else {
                        log("FIX2 Co-Visits_6 bullet L" + b.textL + " fontScale " + parts.join(", ") +
                            "; recentre measurement FAILED - position unchanged");
                    }
                }
            }
        }

        // ===== FIX 3: Lubriscan Oil Analysis_1 - Bauwesen/Transportwesen overlap their icon =====
        // Gap to icon circle was -27.4px (Bauwesen) / -29.0px (Transportwesen); the four
        // other icon labels in this comp (Forestry/Agriculture/Mining/Erdarbeiten) sit at
        // a healthy +45..+55px gap. Shift down to match (~+51px target gap).
        var lub1 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1");
        if (!lub1) fail("Lubriscan Oil Analysis_1 not found");
        else {
            var moves = [
                { idx: 29, name: "Bauwesen/Construction", dy: 79 },
                { idx: 33, name: "Transportwesen/Transport", dy: 80 }
            ];
            for (var mi = 0; mi < moves.length; mi++) {
                var m = moves[mi];
                var mLy = lub1.layer(m.idx);
                var mtd = stOf(mLy);
                if (!mtd) { fail("Lubriscan_1 L" + m.idx + ": not text"); continue; }
                var before2 = posProp(mLy).value;
                var how3 = bumpXY(posProp(mLy), 0, m.dy);
                log("FIX3 Lubriscan_1 L" + m.idx + " (" + m.name + ") moved dy=+" + m.dy +
                    " (" + how3 + ") from [" + before2[0].toFixed(1) + "," + before2[1].toFixed(1) +
                    "] - restores healthy gap to its icon circle");
            }
        }

        // ===== FIX 4: Technical Services_1 L10 - 3rd bulletpoint still hard-broken =====
        var ts1 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_1");
        if (!ts1) fail("Technical Services_1 not found");
        else {
            var l10 = ts1.layer(10);
            var td4 = stOf(l10);
            var oldText4 = "Reduzieren Sie Ausfallzeiten und schützen Sie\rIhr Unternehmen vor Rücksendungen,\rGarantie-Streitigkeiten und Schadensersatzansprüchen.";
            if (!td4 || canon(td4.value.text) !== canon(oldText4)) {
                fail("Technical Services_1 L10: current text differs from expected, skipping. aep=\"" +
                     (td4 ? canon(td4.value.text) : "not text") + "\"");
            } else {
                var newText4 = "Reduzieren Sie Ausfallzeiten und schützen Sie Ihr Unternehmen vor Rücksendungen, Garantie-Streitigkeiten und Schadensersatzansprüchen.";
                var b1s = newText4.indexOf("Reduzieren Sie");
                var b1e = b1s + "Reduzieren Sie".length;
                var b2s = newText4.indexOf("schützen Sie");
                var b2e = b2s + "schützen Sie".length;
                setTextWithRuns(l10, newText4, [[b1s, b1e], [b2s, b2e]], "Titillium-Regular", "Titillium-Semibold", 63.0);
                log("FIX4 Technical Services_1 L10: redistributed as one flowing paragraph (no forced line breaks), matching the comment's own wording exactly");
            }
        }

        // ===== FIX 5: Technical Services_2 L4 - forced hyphen mid-word, lost bold on 'ung' =====
        var ts2 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_2");
        if (!ts2) fail("Technical Services_2 not found");
        else {
            var l4 = ts2.layer(4);
            var td5 = stOf(l4);
            var oldText5 = "Wenden Sie sich an die Spezialisten von Wolf,\rfür kompetente Produkt-\rempfehlungen und technische Beratung";
            if (!td5 || canon(td5.value.text) !== canon(oldText5)) {
                fail("Technical Services_2 L4: current text differs from expected, skipping. aep=\"" +
                     (td5 ? canon(td5.value.text) : "not text") + "\"");
            } else {
                var newText5 = "Wenden Sie sich an die Spezialisten von Wolf, für kompetente Produktempfehlungen und technische Beratung";
                var p1s = newText5.indexOf("kompetente Produktempfehlungen");
                var p1e = p1s + "kompetente Produktempfehlungen".length;
                var p2s = newText5.lastIndexOf("ung"); // the "-ung" tail of "Beratung"
                var p2e = p2s + 3;
                setTextWithRuns(l4, newText5, [[p1s, p1e], [p2s, p2e]], "Titillium-Regular", "Titillium-Semibold", 66.4);
                log("FIX5 Technical Services_2 L4: one paragraph, no mid-word hyphen (Produktempfehlungen is one word); 'ung' of Beratung restored bold");
            }
        }

        // ===== FIX 6: Technical Services_3 - NIEDERLAENDISCH hyphenated + title/box spacing =====
        var ts3 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        if (!ts3) fail("Technical Services_3 not found");
        else {
            var l12 = ts3.layer(12), l13 = ts3.layer(13), l14 = ts3.layer(14);
            var td12 = stOf(l12), td13 = stOf(l13);
            if (!td12 || !td13) fail("Technical Services_3 L12/L13: not text layers");
            else {
                var v13 = td13.value;
                if (canon(v13.text).indexOf("NIEDER") < 0) {
                    fail("Technical Services_3 L13: unexpected content \"" + canon(v13.text) + "\", skipping");
                } else {
                    // un-hyphenate: ENGLISCH / NIEDERLAENDISCH (2 lines, whole word intact)
                    v13.text = "ENGLISCH\rNIEDERLÄNDISCH";
                    td13.setValue(v13);
                    // shrink-to-fit loop: box width 663.3px, want the widest line (NIEDERLAENDISCH)
                    // comfortably inside with margin
                    var targetW = 663.3 - 50;
                    var size = 76.5;
                    var tAt = ts3.duration * 0.6;
                    var fitted = false;
                    for (var iter = 0; iter < 30; iter++) {
                        var vv = td13.value;
                        vv.characterRange(0, vv.text.length).fontSize = size;
                        td13.setValue(vv);
                        var meas = centerYcomp(l13, tAt);
                        if (meas && meas.w <= targetW) { fitted = true; break; }
                        size = Math.round((size - 1) * 10) / 10;
                        if (size < 30) break;
                    }
                    log("FIX6a Technical Services_3 L13: un-hyphenated to \"ENGLISCH / NIEDERLÄNDISCH\", " +
                        "shrunk to fontSize=" + size.toFixed(1) + (fitted ? " (fits within box)" : " (WARNING: loop exhausted, verify on render)"));
                    // apply the SAME size to L12 for uniform sibling sizing (house style)
                    var v12 = td12.value;
                    v12.characterRange(0, v12.text.length).fontSize = size;
                    td12.setValue(v12);
                    log("FIX6b Technical Services_3 L12 (FRANZÖSISCH/DEUTSCH): matched fontSize=" + size.toFixed(1) + " for uniform sibling size");
                }
            }
            var td14 = stOf(l14);
            if (!td14) fail("Technical Services_3 L14: not text");
            else {
                var before6 = posProp(l14).value;
                var how6 = bumpXY(posProp(l14), 0, -50);
                log("FIX6c Technical Services_3 L14 (48 STUNDEN title) moved dy=-50 (" + how6 +
                    ") from [" + before6[0].toFixed(1) + "," + before6[1].toFixed(1) +
                    "] - restores spacing to the box below (was overlapping by ~6px)");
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
