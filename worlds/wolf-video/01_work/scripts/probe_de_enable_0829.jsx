// probe_de_enable_0829.jsx - targeted probe for the 6 DE ENABLE feedback items
// (2026-08-29): header/icon centering across all DE families, plus full layer
// dumps for Co-Visits_1/6/7, Lubriscan Oil Analysis_1, Technical Services_1/2.
// Read-only. Writes 01_work/probe_de_enable_0829_out.txt (+.done)
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_de_enable_0829_out.txt";
    var LANG = "DE";
    var res = [];
    function log(s) { res.push(s); }
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++) {
            o += (i ? " / " : "") + parts[i].replace(/^\s+|\s+$/g, "");
        }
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
    function dumpLayer(host, i, t) {
        var ly = host.layer(i);
        var line = "  L" + i + " '" + ly.name + "' enabled=" + ly.enabled;
        var td = null;
        try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) {}
        if (td) {
            var v = td.value;
            var rs = runsOf(v);
            var rParts = [];
            for (var k = 0; k < rs.length; k++) {
                rParts.push(rs[k].from + "-" + rs[k].to + ":" + rs[k].size.toFixed(1) + "/" + rs[k].font);
            }
            line += "\n      text=\"" + canon(v.text) + "\"";
            line += "\n      runs=[" + rParts.join(", ") + "]";
            if (v.boxText) line += "\n      boxTextSize=[" + v.boxTextSize[0].toFixed(1) + "," + v.boxTextSize[1].toFixed(1) + "]";
        }
        var pos = null;
        try { pos = ly.property("ADBE Transform Group").property("ADBE Position").value; } catch (e2) {}
        if (pos) line += "\n      pos=[" + pos[0].toFixed(1) + "," + pos[1].toFixed(1) + "]";
        var c = centerYcomp(ly, t);
        if (c) line += "\n      compRect l=" + c.l.toFixed(1) + " t=" + c.t.toFixed(1) +
                        " r=" + c.r.toFixed(1) + " b=" + c.b.toFixed(1) + " centerY=" + c.cy.toFixed(1);
        return line;
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.open(new File(FOLDER + want)); }
            catch (eOpen) { log("OPEN ERROR " + eOpen.toString()); }
        }
        log("project=" + decodeURI(app.project.file.name));

        // ---- A) header title/icon centering scan across ALL DE ENABLE comps ----
        log("\n===== A) HEADER ALIGNMENT SCAN (all DE ENABLE comps) =====");
        var nHeaders = 0;
        for (var ci = 1; ci <= app.project.numItems; ci++) {
            var item = app.project.item(ci);
            if (!(item instanceof CompItem)) continue;
            if (item.name.indexOf("_HOME-ENABLE-") < 0) continue;
            for (var li = 1; li <= item.numLayers; li++) {
                var lyr = item.layer(li);
                if (lyr.name.indexOf("HEADER_") !== 0) continue;
                var src = lyr.source;
                if (!(src instanceof CompItem)) continue;
                nHeaders++;
                // find title (box text) and icon (name has 'Circle') inside the header precomp
                var titleIdx = -1, iconIdx = -1;
                for (var hi = 1; hi <= src.numLayers; hi++) {
                    var hl = src.layer(hi);
                    var htd = null;
                    try { htd = hl.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e3) {}
                    if (htd && titleIdx < 0 && htd.value.boxText) titleIdx = hi;
                    if (iconIdx < 0 && /Circle/i.test(hl.name)) iconIdx = hi;
                }
                var t = src.duration * 0.4;
                var lineOut = "comp=" + item.name.replace(/.*HOME-ENABLE-[^_]+_/, "") +
                    "  headerLayer=L" + li + " '" + lyr.name + "' (precomp '" + src.name + "')" +
                    "  titleL=" + titleIdx + " iconL=" + iconIdx;
                if (titleIdx > 0 && iconIdx > 0) {
                    var ct = centerYcomp(src.layer(titleIdx), t);
                    var ci2 = centerYcomp(src.layer(iconIdx), t);
                    if (ct && ci2) {
                        var dy = ct.cy - ci2.cy;
                        lineOut += "  dy=" + dy.toFixed(1) + (Math.abs(dy) > 10 ? "  ** OFF-CENTRE **" : "  ok");
                    } else lineOut += "  (rect measure failed)";
                } else {
                    lineOut += "  (could not resolve title/icon layer)";
                }
                log(lineOut);
            }
        }
        log("headers found: " + nHeaders);

        // ---- B) full layer dumps for the 6 target comps ----
        var targets = [
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_1", precomps: ["CoVisits_Benefits_EN", "HEADER_Co-Visits_Light_EN"] },
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_6", precomps: ["CoVisits_Benefits_EN"] },
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_7", precomps: ["HEADER_Co-Visits_Light_EN"] },
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1", precomps: [] },
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_1", precomps: [] },
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_2", precomps: [] },
            { comp: "DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3", precomps: [] }
        ];
        for (var ti = 0; ti < targets.length; ti++) {
            var tg = targets[ti];
            log("\n===== B) FULL DUMP: " + tg.comp + " =====");
            var comp = findComp(tg.comp);
            if (!comp) { log("COMP NOT FOUND"); continue; }
            var tt = comp.duration * 0.6;
            log("(top-level layers, at t=" + tt.toFixed(2) + "s)");
            for (var li2 = 1; li2 <= comp.numLayers; li2++) {
                log(dumpLayer(comp, li2, tt));
            }
            for (var pi = 0; pi < tg.precomps.length; pi++) {
                var pname = tg.precomps[pi];
                var host = null;
                for (var L2 = 1; L2 <= comp.numLayers; L2++) {
                    var s2 = comp.layer(L2).source;
                    if (s2 instanceof CompItem && s2.name === pname) { host = s2; break; }
                }
                if (!host) { log("  precomp '" + pname + "' not found as a layer source"); continue; }
                var pt = host.duration * 0.5;
                log("  ---- precomp '" + pname + "' layers (t=" + pt.toFixed(2) + "s) ----");
                for (var li3 = 1; li3 <= host.numLayers; li3++) {
                    log("  " + dumpLayer(host, li3, pt));
                }
            }
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
