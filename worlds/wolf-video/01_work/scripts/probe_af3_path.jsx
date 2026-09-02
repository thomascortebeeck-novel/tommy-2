(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_af3_path_out.txt";
    var res = [];
    try {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            if (it.name.indexOf("API Feed_3") < 0 || it.name.indexOf("CAT+DATA") < 0) continue;
            var ly = null;
            for (var L = 1; L <= it.numLayers; L++) if (it.layer(L).name === "Text bars") ly = it.layer(L);
            if (!ly) { res.push("no Text bars layer"); break; }
            var grp = ly.property("ADBE Root Vectors Group").property("Shape 1").property("ADBE Vectors Group");
            var pathP = grp.property("Path 1").property("ADBE Vector Shape");
            res.push("pathKeys=" + pathP.numKeys);
            var shp = pathP.value;
            res.push("closed=" + shp.closed);
            for (var v = 0; v < shp.vertices.length; v++) {
                res.push("v" + v + " = " + shp.vertices[v].toString()
                    + "  inT=" + shp.inTangents[v].toString() + " outT=" + shp.outTangents[v].toString());
            }
            var sw = ly.property("ADBE Root Vectors Group").property("Shape 1").property("ADBE Vectors Group")
                       .property("Stroke 1").property("ADBE Vector Stroke Width");
            res.push("strokeWidth=" + sw.value + " keys=" + sw.numKeys);
            if (pathP.numKeys > 0) {
                for (var k = 1; k <= pathP.numKeys; k++) {
                    var kv = pathP.keyValue(k);
                    var s = "key" + k + "@" + pathP.keyTime(k).toFixed(2) + ":";
                    for (var v2 = 0; v2 < kv.vertices.length; v2++) s += " (" + Math.round(kv.vertices[v2][0]) + "," + Math.round(kv.vertices[v2][1]) + ")";
                    res.push(s);
                }
            }
            break;
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
