// One-off: RU Reco Tool_2 'Button shape' L36 — word L35 has no size keyframe in its
// window, so its pill width is key4's (held). Grow key4 by word 35's delta (97.93 comp px).
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_ru_rt2_out.txt";
    var res = [];
    try {
        var proj = app.project;
        var pf = proj.file ? proj.file.fsName : "";
        res.push("project=" + pf);
        if (pf.indexOf("RU_WL_AMF_2026") < 0) { res.push("ABORT: not the RU project"); }
        else {
            var comp = null;
            for (var i = 1; i <= proj.numItems; i++) {
                var it = proj.item(i);
                if (!(it instanceof CompItem)) continue;
                if (it.name.indexOf("Reco Tool_2") >= 0 && it.name.indexOf("CAT+DATA") >= 0) { comp = it; break; }
            }
            var plyr = comp.layer(36);
            var pgrp = plyr.property("ADBE Root Vectors Group").property("Rectangle 1");
            var psclV = pgrp.property("ADBE Vector Transform Group").property("ADBE Vector Scale").value[0] / 100;
            var plsclV = 1;
            try { plsclV = plyr.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100; } catch (ePs) {}
            var pxf = (psclV || 1) * (plsclV || 1);
            var pszP = pgrp.property("ADBE Vectors Group").property("ADBE Vector Shape - Rect").property("ADBE Vector Rect Size");
            var kv = pszP.keyValue(4);
            var dpx = 97.93;
            pszP.setValueAtKey(4, [kv[0] + dpx / pxf, kv[1]]);
            res.push("key4 " + Math.round(kv[0]) + " -> " + Math.round(kv[0] + dpx / pxf) + " (pxf=" + pxf + ")");
            proj.save();
            res.push("saved");
        }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w");
        f.write(res.join("\n")); f.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
