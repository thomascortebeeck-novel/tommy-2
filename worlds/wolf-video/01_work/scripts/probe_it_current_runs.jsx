(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/probe_it_current_runs_out.txt";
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
        var want = "IT_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var P = "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_";
        var PT = "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_";
        dumpRuns(findComp(P + "Co-Visits_1"), 9, "CV1 L9");
        dumpRuns(findComp(P + "Co-Visits_2"), 6, "CV2 L6");
        dumpRuns(findComp(P + "Co-Visits_4"), 8, "CV4 L8");
        dumpRuns(findComp(P + "Co-Visits_4"), 4, "CV4 L4");
        dumpRuns(findComp(P + "Lubriscan Oil Analysis_2"), 7, "Lub2 L7");
        dumpRuns(findComp(P + "Lubriscan Oil Analysis_4"), 5, "Lub4 L5");
        dumpRuns(findComp(P + "Technical Services_2"), 7, "TS2 L7");
        dumpRuns(findComp(P + "Technical Services_2"), 4, "TS2 L4");
        dumpRuns(findComp(P + "Technical Services_4"), 10, "TS4 L10");
        dumpRuns(findComp(PT + "PTA_2"), 5, "PTA2 L5");
        dumpRuns(findComp(PT + "PTA_4"), 4, "PTA4 L4");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
