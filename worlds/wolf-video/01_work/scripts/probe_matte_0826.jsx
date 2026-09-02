// Probe matte topology of RA_2 (label L18, counter L19) and RA_3 (label L5, counter L6)
// in the CURRENTLY OPEN project (expected RU after fix run — topology is identical across languages).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_matte_out.txt";
    var res = [];
    function findComp(frag) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(frag) >= 0 && it.name.indexOf("CAT+DATA") >= 0) return it;
        }
        return null;
    }
    function inkComp(ly, t) {
        try {
            var r = ly.sourceRectAtTime(t, false);
            var p1 = ly.sourcePointToComp([r.left, r.top]);
            var p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
            return Math.round(Math.min(p1[0], p2[0])) + ".." + Math.round(Math.max(p1[0], p2[0])) + " y " + Math.round(Math.min(p1[1], p2[1])) + ".." + Math.round(Math.max(p1[1], p2[1]));
        } catch (e) { return "?"; }
    }
    function describe(comp, indices, t) {
        res.push("COMP " + comp.name);
        // map matte usage across ALL layers
        var matteUsers = {};
        for (var L = 1; L <= comp.numLayers; L++) {
            var ly = comp.layer(L);
            try {
                if (ly.hasTrackMatte && ly.trackMatteLayer) {
                    var mi = ly.trackMatteLayer.index;
                    matteUsers[mi] = (matteUsers[mi] || []);
                    matteUsers[mi].push(L);
                }
            } catch (e) {}
        }
        for (var q = 0; q < indices.length; q++) {
            var L2 = indices[q];
            var ly2 = comp.layer(L2);
            var line = "L" + L2 + " '" + ly2.name + "' ink=" + inkComp(ly2, t);
            try {
                if (ly2.hasTrackMatte && ly2.trackMatteLayer) {
                    var m = ly2.trackMatteLayer;
                    line += " | matte=L" + m.index + " '" + m.name + "'";
                    line += " matteInk=" + inkComp(m, t);
                    var mp = m.property("ADBE Transform Group").property("ADBE Position");
                    line += " mattePosKeys=" + mp.numKeys;
                    var users = matteUsers[m.index] || [];
                    line += " usedBy=[" + users.join(",") + "]";
                } else line += " | no matte";
            } catch (e2) { line += " | matte probe ERR " + e2.toString(); }
            res.push(line);
        }
        res.push("all matte usage: " + (function () { var s = []; for (var k in matteUsers) s.push("matteL" + k + "->[" + matteUsers[k].join(",") + "]"); return s.join(" "); })());
    }
    try {
        if (!app.project.file) {
            app.open(new File("C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/RU_WL_AMF_2026_360 Tree_Connect pillar.aep"));
        }
        res.push("project=" + (app.project.file ? app.project.file.fsName : "none"));
        var ra2 = findComp("Range Analyzer_2");
        if (ra2) describe(ra2, [18, 19], Math.max(0, ra2.duration - 1));
        var ra3 = findComp("Range Analyzer_3");
        if (ra3) describe(ra3, [5, 6], Math.max(0, ra3.duration - 1));
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
