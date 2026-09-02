(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/" +
        "EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/verify_ru_ts3_out.txt";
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
        var want = "RU_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));
        var comp = findComp("RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_Technical Services_3");
        var t = comp.duration * 0.6;
        var l12 = comp.layer(12), l13 = comp.layer(13);
        var td12 = l12.property("ADBE Text Properties").property("ADBE Text Document");
        var td13 = l13.property("ADBE Text Properties").property("ADBE Text Document");
        log("L12 text=\"" + td12.value.text.replace(/\r/g,"\\r") + "\"");
        log("L12 pos=" + l12.property("ADBE Transform Group").property("ADBE Position").value.join(","));
        var c12 = centerYcomp(l12, t);
        log("L12 compRect l=" + c12.l.toFixed(1) + " r=" + c12.r.toFixed(1));
        log("L13 text=\"" + td13.value.text.replace(/\r/g,"\\r") + "\"");
        log("L13 pos=" + l13.property("ADBE Transform Group").property("ADBE Position").value.join(","));
        var c13 = centerYcomp(l13, t);
        log("L13 compRect l=" + c13.l.toFixed(1) + " r=" + c13.r.toFixed(1));
        var c9 = centerYcomp(comp.layer(9), t);
        log("L9(icon) compRect l=" + c9.l.toFixed(1) + " r=" + c9.r.toFixed(1));
        var c11 = centerYcomp(comp.layer(11), t);
        log("L11(icon) compRect l=" + c11.l.toFixed(1) + " r=" + c11.r.toFixed(1));
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
