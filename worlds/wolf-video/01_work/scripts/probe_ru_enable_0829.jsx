// probe_ru_enable_0829.jsx - full-state probe for RU's 8 touched ENABLE comps
// before any edits, mirroring the DE workflow (measure first, never trust the
// old triage's dy numbers blindly - they used a nearest-icon heuristic that
// was proven wrong for the Lubriscan hex-icon grid on DE).
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_ru_enable_0829_out.txt";
    var LANG = "RU";
    var res = [];
    function log(s) { res.push(s); }
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++) o += (i ? " / " : "") + parts[i].replace(/^\s+|\s+$/g, "");
        return o.replace(/^\s+|\s+$/g, "");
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
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function dumpLayer(host, i, t) {
        var ly = host.layer(i);
        var line = "  L" + i + " '" + ly.name + "' enabled=" + ly.enabled;
        var td = null;
        try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
        if (td) {
            var v = td.value;
            var rs = runsOf(v);
            var rParts = [];
            for (var k = 0; k < rs.length; k++) rParts.push(rs[k].from + "-" + rs[k].to + ":" + rs[k].size.toFixed(1) + "/" + rs[k].font);
            line += "\n      text=\"" + canon(v.text) + "\"\n      runs=[" + rParts.join(", ") + "]";
            if (v.boxText) line += "\n      boxTextSize=[" + v.boxTextSize[0].toFixed(1) + "," + v.boxTextSize[1].toFixed(1) + "]";
        }
        var pos = null;
        try { pos = ly.property("ADBE Transform Group").property("ADBE Position").value; } catch (e2) {}
        if (pos) line += "\n      pos=[" + pos[0].toFixed(1) + "," + pos[1].toFixed(1) + "]";
        var c = centerYcomp(ly, t);
        if (c) line += "\n      compRect l=" + c.l.toFixed(1) + " t=" + c.t.toFixed(1) + " r=" + c.r.toFixed(1) +
                        " b=" + c.b.toFixed(1) + " centerY=" + c.cy.toFixed(1);
        return line;
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        // ---- header font-size cross-check for Co-Visits_7 comment ----
        log("\n===== HEADER TITLE FONT SIZES (all RU families) =====");
        var seen = {};
        for (var ci = 1; ci <= app.project.numItems; ci++) {
            var item = app.project.item(ci);
            if (!(item instanceof CompItem) || item.name.indexOf("_HOME-ENABLE-") < 0) continue;
            for (var li = 1; li <= item.numLayers; li++) {
                var lyr = item.layer(li);
                if (lyr.name.indexOf("HEADER_") !== 0) continue;
                var src = lyr.source;
                if (!(src instanceof CompItem) || seen[src.name]) continue;
                seen[src.name] = true;
                var titleIdx = -1, iconIdx = -1;
                for (var hi = 1; hi <= src.numLayers; hi++) {
                    var hl = src.layer(hi);
                    var htd = null;
                    try { htd = hl.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e3) {}
                    if (htd && titleIdx < 0 && htd.value.text && htd.value.text.length > 0) titleIdx = hi;
                    if (iconIdx < 0 && /Circle/i.test(hl.name)) iconIdx = hi;
                }
                if (titleIdx > 0) {
                    var ttd = src.layer(titleIdx).property("ADBE Text Properties").property("ADBE Text Document");
                    var rs2 = runsOf(ttd.value);
                    var sizes = [];
                    for (var rk = 0; rk < rs2.length; rk++) sizes.push(rs2[rk].size.toFixed(1));
                    var t2 = src.duration * 0.4;
                    var ct = centerYcomp(src.layer(titleIdx), t2);
                    var cic = iconIdx > 0 ? centerYcomp(src.layer(iconIdx), t2) : null;
                    log("precomp='" + src.name + "'  titleSizes=[" + sizes.join(",") + "]  text=\"" + canon(ttd.value.text) + "\"" +
                        (ct && cic ? "  dy=" + (ct.cy - cic.cy).toFixed(1) : ""));
                }
            }
        }

        var targets = [
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1", precomps: [] },
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_2", precomps: [] },
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_4", precomps: [] },
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3", precomps: [] },
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_1", precomps: [] },
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_2", precomps: [] },
            { comp: "RU_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_3", precomps: [] }
        ];
        for (var ti = 0; ti < targets.length; ti++) {
            var tg = targets[ti];
            log("\n===== FULL DUMP: " + tg.comp + " =====");
            var comp = findComp(tg.comp);
            if (!comp) { log("COMP NOT FOUND"); continue; }
            var tt = comp.duration * 0.6;
            log("(top-level layers, at t=" + tt.toFixed(2) + "s)");
            for (var li2 = 1; li2 <= comp.numLayers; li2++) log(dumpLayer(comp, li2, tt));
        }

        // ---- Lubriscan_1 hex-icon settle scan (same method that found the DE regression) ----
        log("\n===== Lubriscan Oil Analysis_1 hex-icon settle scan =====");
        var lub1 = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1");
        if (lub1) {
            var pairs = [
                { label: "Earthmoving", text: 25, icons: [26, 27] },
                { label: "Construction", text: 29, icons: [30, 31] },
                { label: "Transport", text: 33, icons: [34, 35] },
                { label: "Mining", text: 21, icons: [22, 23] },
                { label: "Forestry", text: 13, icons: [14, 16] },
                { label: "Agriculture", text: 17, icons: [18, 19] }
            ];
            var t3 = lub1.duration * 0.6;
            for (var p = 0; p < pairs.length; p++) {
                var pr = pairs[p];
                var textLy = lub1.layer(pr.text);
                var ttd2 = null;
                try { ttd2 = textLy.property("ADBE Text Properties").property("ADBE Text Document"); } catch (eee) {}
                var icSum = 0, icN = 0;
                for (var qi = 0; qi < pr.icons.length; qi++) {
                    var ci2 = centerYcomp(lub1.layer(pr.icons[qi]), t3);
                    if (ci2) { icSum += ci2.cy; icN++; }
                }
                var ct2 = centerYcomp(textLy, t3);
                if (ct2 && icN > 0) {
                    var icAvg = icSum / icN;
                    log("  " + pr.label + " (L" + pr.text + ", \"" + (ttd2 ? canon(ttd2.value.text) : "?") +
                        "\")  textCY=" + ct2.cy.toFixed(1) + " iconCY=" + icAvg.toFixed(1) + " dy=" + (ct2.cy - icAvg).toFixed(1) +
                        "  textTop=" + ct2.t.toFixed(1));
                    // also report the specific icon-circle bottom for gap calc
                    var lastIcon = lub1.layer(pr.icons[pr.icons.length - 1]);
                    var lc = centerYcomp(lastIcon, t3);
                    if (lc) log("      icon(L" + pr.icons[pr.icons.length - 1] + ") bottom=" + lc.b.toFixed(1) +
                                 "  gap(textTop-iconBottom)=" + (ct2.t - lc.b).toFixed(1));
                }
            }
        } else log("Lubriscan Oil Analysis_1 not found");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
