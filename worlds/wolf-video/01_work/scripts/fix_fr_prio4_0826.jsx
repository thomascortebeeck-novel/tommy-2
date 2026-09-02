// FR surgical fixes, part 4: MA_5 row text ' une planification factuelle'
// (leading space from the removal) -> 'Une planification factuelle'.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_prio4_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (eC) {}
        if (needOpen) app.open(new File(AEP));
        var fixed = 0;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var L = 1; L <= it.numLayers; L++) {
                var pp = null;
                try { pp = it.layer(L).property("ADBE Text Properties").property("ADBE Text Document"); } catch (eT) {}
                if (!pp) continue;
                var dd = null;
                try { dd = pp.value; } catch (eV) { continue; }
                if (dd && dd.text === " une planification factuelle") {
                    dd.text = "Une planification factuelle";
                    pp.setValue(dd);
                    fixed++;
                    res.push("fixed in '" + it.name + "' L" + L);
                }
            }
        }
        res.push("fixed=" + fixed);
        if (fixed) { app.project.save(); res.push("SAVED"); }
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
