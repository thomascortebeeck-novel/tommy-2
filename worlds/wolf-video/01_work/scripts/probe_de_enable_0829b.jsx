// probe_de_enable_0829b.jsx - run-substring probe + header cross-check (fixed
// title/icon detection) for the DE ENABLE feedback items.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_de_enable_0829b_out.txt";
    var res = [];
    function log(s) { res.push(s); }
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
    function dumpRuns(comp, layerIdx, tag) {
        var ly = comp.layer(layerIdx);
        var td;
        try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { log(tag + ": not a text layer"); return; }
        var v = td.value;
        var rs = runsOf(v);
        log(tag + " text=\"" + v.text.replace(/\r/g, "\\r") + "\"");
        for (var k = 0; k < rs.length; k++) {
            log("    run " + rs[k].from + "-" + rs[k].to + " " + rs[k].size.toFixed(1) + "/" + rs[k].font +
                "  \"" + v.text.substring(rs[k].from, rs[k].to).replace(/\r/g, "\\r") + "\"");
        }
    }
    try {
        log("project=" + decodeURI(app.project.file.name));

        // ---- header cross-check, fixed detection: title = first non-empty text layer ----
        log("\n===== HEADER ALIGNMENT (fixed detection) =====");
        var seen = {};
        for (var ci = 1; ci <= app.project.numItems; ci++) {
            var item = app.project.item(ci);
            if (!(item instanceof CompItem)) continue;
            if (item.name.indexOf("_HOME-ENABLE-") < 0) continue;
            for (var li = 1; li <= item.numLayers; li++) {
                var lyr = item.layer(li);
                if (lyr.name.indexOf("HEADER_") !== 0) continue;
                var src = lyr.source;
                if (!(src instanceof CompItem)) continue;
                if (seen[src.name]) continue;
                seen[src.name] = true;
                var titleIdx = -1, iconIdx = -1;
                for (var hi = 1; hi <= src.numLayers; hi++) {
                    var hl = src.layer(hi);
                    var htd = null;
                    try { htd = hl.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e3) {}
                    if (htd && titleIdx < 0 && htd.value.text && htd.value.text.length > 0) titleIdx = hi;
                    if (iconIdx < 0 && /Circle/i.test(hl.name)) iconIdx = hi;
                }
                var t = src.duration * 0.4;
                var lineOut = "precomp='" + src.name + "' (from comp " + item.name.replace(/.*HOME-ENABLE-[^_]+_/, "") + ")" +
                    "  titleL=" + titleIdx + " iconL=" + iconIdx;
                if (titleIdx > 0 && iconIdx > 0) {
                    var ct = centerYcomp(src.layer(titleIdx), t);
                    var cic = centerYcomp(src.layer(iconIdx), t);
                    if (ct && cic) {
                        var dy = ct.cy - cic.cy;
                        lineOut += "  titleCY=" + ct.cy.toFixed(1) + " iconCY=" + cic.cy.toFixed(1) +
                                   "  dy=" + dy.toFixed(1) + (Math.abs(dy) > 10 ? "  ** OFF-CENTRE **" : "  ok");
                    } else lineOut += "  (rect measure failed)";
                } else lineOut += "  (could not resolve)";
                log(lineOut);
            }
        }

        // ---- run substrings for the layers we're about to edit ----
        log("\n===== RUN SUBSTRINGS =====");
        var ts2 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_2");
        if (ts2) dumpRuns(ts2, 4, "TS2 L4 (Produktempfehlungen paragraph)");

        var ts3 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        if (ts3) {
            dumpRuns(ts3, 12, "TS3 L12 (FRANZOESISCH DEUTSCH)");
            dumpRuns(ts3, 13, "TS3 L13 (ENGLISCH NIEDERLAENDISCH)");
            dumpRuns(ts3, 14, "TS3 L14 (48 STUNDEN title)");
            var l14 = ts3.layer(14), l16 = ts3.layer(16), l7 = ts3.layer(7);
            var t3 = ts3.duration * 0.6;
            var c14 = centerYcomp(l14, t3), c16 = centerYcomp(l16, t3), c7 = centerYcomp(l7, t3);
            if (c14) log("TS3 L14 compRect at t=" + t3.toFixed(2) + ": t=" + c14.t.toFixed(1) + " b=" + c14.b.toFixed(1));
            if (c16) log("TS3 L16 compRect at t=" + t3.toFixed(2) + ": t=" + c16.t.toFixed(1) + " b=" + c16.b.toFixed(1));
            if (c7) log("TS3 L7  compRect at t=" + t3.toFixed(2) + ": t=" + c7.t.toFixed(1) + " b=" + c7.b.toFixed(1));
            // also sample at a few more times since these are animated reveals
            var samples = [0.3, 0.5, 0.7, 0.85];
            for (var si = 0; si < samples.length; si++) {
                var tS = ts3.duration * samples[si];
                var cc14 = centerYcomp(l14, tS), cc16 = centerYcomp(l16, tS);
                if (cc14 && cc16) {
                    log("  t=" + tS.toFixed(2) + "  L14.b=" + cc14.b.toFixed(1) + "  L16.t=" + cc16.t.toFixed(1) +
                        "  gap=" + (cc16.t - cc14.b).toFixed(1));
                }
            }
        }

        var ts1 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_1");
        if (ts1) dumpRuns(ts1, 10, "TS1 L10 (3rd bulletpoint)");

        var cv1 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_1");
        if (cv1) dumpRuns(cv1, 6, "CV1 L6 (GEMEINSAME KUNDENBESUCHE)");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
