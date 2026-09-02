// fix_de_ts3_icons.jsx - check DE Technical Services_3 L12/L13 for the same
// icon-column overlap found (and fixed) on RU and IT. It was never flagged by
// name in Thomas's DE comments (he flagged spacing+hyphenation instead), but
// since this is a FORCED all-languages comp and the defect is structural
// (same pixel geometry across languages), check and fix if present.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/fix_de_ts3_icons_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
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
        return { l: Math.min(p1[0], p2[0]), r: Math.max(p1[0], p2[0]) };
    }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; }
    }
    try {
        var want = "DE_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var ts3 = findComp("DE_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        var t3 = ts3.duration * 0.6;
        var l12 = ts3.layer(12), l13 = ts3.layer(13);
        var l9icon = ts3.layer(9), l11icon = ts3.layer(11);
        var td12 = stOf(l12), td13 = stOf(l13);
        log("L12 text=\"" + td12.value.text.replace(/\r/g,"\\r") + "\" size=" + td12.value.characterRange(0,1).fontSize);
        log("L13 text=\"" + td13.value.text.replace(/\r/g,"\\r") + "\" size=" + td13.value.characterRange(0,1).fontSize);

        var c12 = centerYcomp(l12, t3), c9 = centerYcomp(l9icon, t3);
        var overlap12 = c9.r - c12.l;
        log("L12 vs its icon(L9): overlap=" + overlap12.toFixed(1));

        var c13 = centerYcomp(l13, t3), c11 = centerYcomp(l11icon, t3);
        var overlap13left = c11.r - c13.l;
        var overlap13right = c13.r - c9.l;
        log("L13 vs left icon(L11): overlap=" + overlap13left.toFixed(1) + "  vs right icon(L9): overlap=" + overlap13right.toFixed(1));

        var changed = false;
        if (overlap12 > 0) {
            var pos12 = l12.property("ADBE Transform Group").property("ADBE Position");
            var v0 = pos12.value;
            pos12.setValue([v0[0] + overlap12 + 20, v0[1], v0[2]]);
            log("FIXED L12 moved dx=+" + (overlap12 + 20).toFixed(1));
            changed = true;
        } else log("L12: no overlap, left as is");

        if (overlap13left > 0 || overlap13right > 0) {
            var corridorL = c11.r + 15, corridorR = c9.l - 15, corridorW = corridorR - corridorL;
            log("L13 corridor: [" + corridorL.toFixed(1) + "," + corridorR.toFixed(1) + "] width=" + corridorW.toFixed(1));
            var size = td13.value.characterRange(0,1).fontSize;
            var fitted = false;
            for (var iter = 0; iter < 40; iter++) {
                var vv = td13.value;
                vv.characterRange(0, vv.text.length).fontSize = size;
                td13.setValue(vv);
                var m = centerYcomp(l13, t3);
                if (m && m.r - m.l <= corridorW) { fitted = true; break; }
                size = Math.round((size - 1) * 10) / 10;
                if (size < 30) break;
            }
            log("FIXED L13 shrunk to fontSize=" + size.toFixed(1) + (fitted ? " (fits)" : " (WARNING exhausted)"));
            var mNow = centerYcomp(l13, t3);
            var dx = (corridorL + corridorR) / 2 - (mNow.l + mNow.r) / 2;
            var pos13 = l13.property("ADBE Transform Group").property("ADBE Position");
            var v13 = pos13.value;
            pos13.setValue([v13[0] + dx, v13[1], v13[2]]);
            log("FIXED L13 recentred dx=" + dx.toFixed(1));
            var v12b = td12.value;
            v12b.characterRange(0, v12b.text.length).fontSize = size;
            td12.setValue(v12b);
            log("L12 matched fontSize=" + size.toFixed(1));
            changed = true;
        } else log("L13: no overlap, left as is");

        if (changed) { app.project.save(); log("SAVED"); }
        else log("NOTHING TO FIX - not saved");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
