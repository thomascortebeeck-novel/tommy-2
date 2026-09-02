// Probe RU Reco Tool_2 pill: size keyframe times of L36 vs in/out of word layers 32-35.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_ru_rt2_out.txt";
    var res = [];
    try {
        var proj = app.project;
        res.push("project=" + (proj.file ? proj.file.fsName : "none"));
        var comp = null;
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (!(it instanceof CompItem)) continue;
            if (it.name.indexOf("Reco Tool_2") >= 0 && it.name.indexOf("CAT+DATA") >= 0) { comp = it; break; }
        }
        if (!comp) { res.push("no comp"); }
        else {
            res.push("COMP " + comp.name);
            var pill = comp.layer(36);
            res.push("pill='" + pill.name + "'");
            // find the size property the pill pass uses: rect size inside shape contents
            function findRectSize(grp, path) {
                for (var p = 1; p <= grp.numProperties; p++) {
                    var pr = grp.property(p);
                    if (pr.matchName === "ADBE Vector Shape - Rect") {
                        return { prop: pr.property("ADBE Vector Rect Size"), where: path + "/" + pr.name };
                    }
                    if (pr.propertyType === PropertyType.INDEXED_GROUP || pr.propertyType === PropertyType.NAMED_GROUP) {
                        var r = findRectSize(pr, path + "/" + pr.name);
                        if (r) return r;
                    }
                }
                return null;
            }
            var root = pill.property("ADBE Root Vectors Group");
            var found = findRectSize(root, "");
            if (!found) res.push("no rect size prop");
            else {
                var szP = found.prop;
                res.push("sizeProp at " + found.where + " keys=" + szP.numKeys);
                for (var k = 1; k <= szP.numKeys; k++) {
                    res.push("key" + k + " t=" + szP.keyTime(k).toFixed(3) + " v=" + Math.round(szP.keyValue(k)[0]) + "x" + Math.round(szP.keyValue(k)[1]));
                }
            }
            for (var L = 32; L <= 35; L++) {
                var tl = comp.layer(L);
                var txt = "";
                try { txt = tl.property("Source Text").value.text.substr(0, 30); } catch (e) {}
                res.push("L" + L + " '" + tl.name + "' in=" + tl.inPoint.toFixed(3) + " out=" + tl.outPoint.toFixed(3) + " text='" + txt + "'");
            }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
