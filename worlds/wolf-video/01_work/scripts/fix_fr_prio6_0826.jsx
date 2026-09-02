// FR surgical fixes, part 6: AF_2 L5 - letters clear the matte now but the
// CAP ACCENTS (À, É) still clip. 20 more comp px down inside the box.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_fr_prio6_0826_out.txt";
    var res = [];
    var AEP = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/FR_WL_AMF_2026_360 Tree_Connect pillar.aep";
    try {
        var needOpen = true;
        try { if (app.project && app.project.file && app.project.file.fsName.indexOf("FR_WL_AMF") >= 0) needOpen = false; } catch (eC) {}
        if (needOpen) app.open(new File(AEP));
        var c2 = null;
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf("API Feed_2") >= 0 && it.name.indexOf("CAT+DATA") >= 0) { c2 = it; break; }
        }
        var l5 = c2.layer(5);
        var sc5 = 1; try { sc5 = l5.property("ADBE Transform Group").property("ADBE Scale").value[0] / 100; } catch (eS) {}
        var p5 = l5.property("ADBE Text Properties").property("ADBE Text Document");
        var d5 = p5.value;
        var dy = 20 / (sc5 || 1);
        d5.boxTextPos = [d5.boxTextPos[0], d5.boxTextPos[1] + dy];
        d5.boxTextSize = [d5.boxTextSize[0], d5.boxTextSize[1] + dy];
        p5.setValue(d5);
        res.push("AF2 L5 +' + more " + dy.toFixed(1) + " local (20 comp)");
        app.project.save();
        res.push("SAVED");
    } catch (eAll) { res.push("ERROR " + eAll.toString()); }
    try {
        var f2 = new File(out); f2.encoding = "UTF-8"; f2.open("w");
        f2.write(res.join("\n")); f2.close();
        var d = new File(out + ".done"); d.open("w"); d.write("done"); d.close();
    } catch (eW) {}
})();
