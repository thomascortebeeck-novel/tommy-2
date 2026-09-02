// List EVERY layer of API Feed_3 (one comp instance): index, name, type,
// source size, scale, position, parent, in/out. Finds the cyan label bars.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/probe_af3_out.txt";
    var res = [];
    try {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            if (it.name.indexOf("API Feed_3") < 0 || it.name.indexOf("CAT+DATA") < 0) continue;
            res.push("COMP " + it.name);
            for (var L = 1; L <= it.numLayers; L++) {
                var ly = it.layer(L);
                var kind = "other";
                var srcsz = "";
                try {
                    if (ly.property("Source Text")) kind = "text";
                } catch (e1) {}
                try {
                    if (kind === "other" && ly.property("ADBE Root Vectors Group")) kind = "shape";
                } catch (e2) {}
                try {
                    if (ly.source) {
                        srcsz = " src=" + ly.source.width + "x" + ly.source.height;
                        if (kind === "other") kind = (ly.source instanceof CompItem) ? "precomp" : "footage";
                        if (kind === "footage" && ly.source.mainSource instanceof SolidSource) kind = "solid";
                    }
                } catch (e3) {}
                var tr = ly.property("ADBE Transform Group");
                var line = L + "\t" + kind + "\t'" + ly.name + "'\ton=" + ly.enabled
                         + srcsz
                         + "\tscale=" + tr.property("ADBE Scale").value.toString()
                         + "\tpos=" + tr.property("ADBE Position").value.toString()
                         + "\tin=" + ly.inPoint.toFixed(2) + " out=" + ly.outPoint.toFixed(2)
                         + (ly.parent ? "\tparent=" + ly.parent.index : "");
                res.push(line);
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
