(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/probe_ru_lub1_row2_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function centerYcomp(ly, t) {
        var r;
        try { r = ly.sourceRectAtTime(t, false); } catch (e) { return null; }
        if (!r) return null;
        var p1, p2;
        try {
            p1 = ly.sourcePointToComp([r.left, r.top]);
            p2 = ly.sourcePointToComp([r.left + r.width, r.top + r.height]);
        } catch (e2) { return null; }
        return { l: Math.min(p1[0], p2[0]), t: Math.min(p1[1], p2[1]), r: Math.max(p1[0], p2[0]), b: Math.max(p1[1], p2[1]) };
    }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    try {
        var REPO2 = "C:/Users/ThomasCortebeeck/wolf-video";
        var FOLDER2 = REPO2 + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
        var want2 = "RU_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf2 = app.project.file;
        if (!pf2 || decodeURI(pf2.name) !== want2) app.open(new File(FOLDER2 + want2));
        var comp = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1");
        var t = comp.duration * 0.25;
        var l21 = comp.layer(21), l25 = comp.layer(25); // Mining, Earthmoving
        var c21 = centerYcomp(l21, t), c25 = centerYcomp(l25, t);
        log("L21 Mining (Горнодобывающая отрасль) compRect l=" + c21.l.toFixed(1) + " r=" + c21.r.toFixed(1));
        log("L25 Earthmoving (Землеройная техника) compRect l=" + c25.l.toFixed(1) + " r=" + c25.r.toFixed(1));
        log("gap (L21.l - L25.r) = " + (c21.l - c25.r).toFixed(1));
        var td21 = l21.property("ADBE Text Properties").property("ADBE Text Document");
        var td25 = l25.property("ADBE Text Properties").property("ADBE Text Document");
        log("L21 fontSize=" + td21.value.characterRange(0,1).fontSize + " boxTextSize=" + td21.value.boxTextSize.join(","));
        log("L25 fontSize=" + td25.value.characterRange(0,1).fontSize + " boxTextSize=" + td25.value.boxTextSize.join(","));
        log("L21 pos=" + l21.property("ADBE Transform Group").property("ADBE Position").value.join(","));
        log("L25 pos=" + l25.property("ADBE Transform Group").property("ADBE Position").value.join(","));
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
