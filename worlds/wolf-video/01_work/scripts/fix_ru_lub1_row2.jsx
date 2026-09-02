// fix_ru_lub1_row2.jsx - RU Lubriscan Oil Analysis_1: Mining (L21) and
// Earthmoving (L25) labels collide by 68.8px (discovered by inspection while
// verifying the Транспорт rename, not in the original comment list - but a
// clear, visible defect: "техникГорнодобывающая" reads as one garbled word).
// Shrink both uniformly (sibling-size house rule) until they clear.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/fix_ru_lub1_row2_out.txt";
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
    try {
        var want = "RU_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var comp = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Lubriscan Oil Analysis_1");
        var t = comp.duration * 0.25;
        var l21 = comp.layer(21), l25 = comp.layer(25);
        var td21 = l21.property("ADBE Text Properties").property("ADBE Text Document");
        var td25 = l25.property("ADBE Text Properties").property("ADBE Text Document");

        var size = 57.339;
        var fitted = false;
        var gap = -68.8;
        for (var iter = 0; iter < 40; iter++) {
            var v21 = td21.value; v21.characterRange(0, v21.text.length).fontSize = size; td21.setValue(v21);
            var v25 = td25.value; v25.characterRange(0, v25.text.length).fontSize = size; td25.setValue(v25);
            var c21 = centerYcomp(l21, t), c25 = centerYcomp(l25, t);
            gap = c21.l - c25.r;
            if (gap >= 15) { fitted = true; break; }
            size = Math.round((size - 1) * 1000) / 1000;
            if (size < 30) break;
        }
        log("shrunk L21+L25 to fontSize=" + size.toFixed(2) + (fitted ? " (clears)" : " (WARNING loop exhausted)") +
            "  final gap=" + gap.toFixed(1));

        app.project.save();
        log("SAVED");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
