// probe_it_enable_0829.jsx - full-state probe for ALL 24 of IT's commented
// ENABLE comps, before any edits. Same method as the DE/RU passes: measure
// first, never trust the old triage's dy/gap numbers (proven unreliable for
// hex-icon grids and multi-icon rows on both DE and RU).
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_it_enable_0829_out.txt";
    var LANG = "IT";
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

        var targets = [
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_1",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_2",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_3",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_4",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_5",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Co-Visits_6",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_2",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_3",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_4",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_5",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_1",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_2",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_4",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_1",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_2",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_3",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_4",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_P&O Training_5",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_2",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_3",
            "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_4"
        ];
        for (var ti = 0; ti < targets.length; ti++) {
            var cname = targets[ti];
            log("\n===== FULL DUMP: " + cname + " =====");
            var comp = findComp(cname);
            if (!comp) { log("COMP NOT FOUND"); continue; }
            var tt = comp.duration * 0.6;
            log("(top-level layers, at t=" + tt.toFixed(2) + "s)");
            for (var li2 = 1; li2 <= comp.numLayers; li2++) log(dumpLayer(comp, li2, tt));
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
