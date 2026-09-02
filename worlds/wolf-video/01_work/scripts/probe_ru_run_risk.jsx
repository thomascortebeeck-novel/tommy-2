(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_ru_run_risk_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function dumpRuns(comp, layerIdx, tag) {
        if (!comp) { log(tag + ": comp not found"); return; }
        var ly;
        try { ly = comp.layer(layerIdx); } catch (e) { log(tag + ": layer not found"); return; }
        var td;
        try { td = ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e2) { log(tag + ": not text"); return; }
        var v = td.value;
        var n = v.text.length;
        var runs = [];
        var i = 0;
        while (i < n) {
            var cr = v.characterRange(i, i+1);
            var j = i+1;
            while (j < n) {
                var cr2 = v.characterRange(j, j+1);
                if (cr2.fontSize !== cr.fontSize || cr2.font !== cr.font) break;
                j++;
            }
            runs.push(cr.font + ":\"" + v.text.substring(i,j).replace(/\r/g,"\\r") + "\"");
            i = j;
        }
        log(tag + " text=\"" + v.text.replace(/\r/g,"\\r") + "\"");
        log("  runs(" + runs.length + "): " + runs.join(" | "));
    }
    try {
        var want = "RU_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var P = "RU_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_";
        var PT = "RU_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_";
        dumpRuns(findComp(P + "Lubriscan Oil Analysis_1"), 33, "Lub1 L33");
        dumpRuns(findComp(PT + "PTA_3"), 4, "PTA3 L4");
        dumpRuns(findComp(PT + "P&O Training_1"), 9, "P&O1 L9");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
