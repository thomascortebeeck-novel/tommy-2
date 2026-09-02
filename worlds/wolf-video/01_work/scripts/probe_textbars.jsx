// Dump the group tree of the "Text bars" shape layer in API Feed_3 (+ the
// same-named layer anywhere in CAT+DATA comps that has one).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_textbars_out.txt";
    var res = [];
    function walkGrp(prop, depth, path) {
        for (var i = 1; i <= prop.numProperties; i++) {
            var p = prop.property(i);
            var line = "";
            for (var d = 0; d < depth; d++) line += "  ";
            line += p.matchName + " '" + p.name + "'";
            try {
                if (p.matchName === "ADBE Vector Shape - Rect") {
                    var sz = p.property("ADBE Vector Rect Size");
                    var po = p.property("ADBE Vector Rect Position");
                    line += " SIZE=" + sz.value.toString() + " szkeys=" + sz.numKeys
                          + " POS=" + po.value.toString() + " pokeys=" + po.numKeys;
                }
                if (p.matchName === "ADBE Vector Transform Group") {
                    line += " gpos=" + p.property("ADBE Vector Position").value.toString()
                          + " gscale=" + p.property("ADBE Vector Scale").value.toString();
                }
            } catch (e1) { line += " ERR:" + e1.toString(); }
            res.push(line);
            try {
                if (p.numProperties !== undefined && p.matchName !== "ADBE Vector Transform Group"
                    && p.matchName.indexOf("ADBE Vector Shape -") !== 0) {
                    walkGrp(p, depth + 1, path);
                }
            } catch (e2) {}
        }
    }
    try {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            if (it.name.indexOf("API Feed_3") < 0 || it.name.indexOf("CAT+DATA") < 0) continue;
            for (var L = 1; L <= it.numLayers; L++) {
                var ly = it.layer(L);
                if (ly.name !== "Text bars") continue;
                res.push("COMP " + it.name + " LAYER " + L + " scale=" +
                    ly.property("ADBE Transform Group").property("ADBE Scale").value.toString());
                walkGrp(ly.property("ADBE Root Vectors Group"), 1, "");
            }
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
