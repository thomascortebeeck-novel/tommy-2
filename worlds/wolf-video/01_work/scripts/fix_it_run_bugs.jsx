(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var FOLDER = REPO + "/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/";
    var out = REPO + "/01_work/fix_it_run_bugs_out.txt";
    var res = [];
    var errors = 0;
    function log(s) { res.push(s); }
    function fail(s) { res.push("ERROR " + s); errors++; }
    function findComp(name) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name === name) return it;
        }
        return null;
    }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); } catch (e) { return null; }
    }
    // Reset the whole layer to REGULAR, then bold each named substring (must be unique / first-occurrence).
    function rebold(comp, layerIdx, boldPhrases, tag) {
        var ly = comp.layer(layerIdx);
        var td = stOf(ly);
        if (!td) { fail(tag + ": not text"); return; }
        var v = td.value;
        var text = v.text;
        var regularFont = null, semiboldFont = null;
        // discover actual font family strings currently in use
        for (var k = 0; k < text.length; k++) {
            var f = v.characterRange(k, k+1).font;
            if (f.indexOf("Semibold") >= 0 || f.indexOf("SemiBold") >= 0 || f.indexOf("Bold") >= 0) { if (!semiboldFont) semiboldFont = f; }
            else { if (!regularFont) regularFont = f; }
        }
        if (!regularFont) { fail(tag + ": no regular font found"); return; }
        if (!semiboldFont) { fail(tag + ": no semibold font found"); return; }
        v.characterRange(0, text.length).font = regularFont;
        td.setValue(v);
        var v2 = td.value;
        for (var p = 0; p < boldPhrases.length; p++) {
            var ph = boldPhrases[p];
            var idx = text.indexOf(ph);
            if (idx < 0) { fail(tag + ": phrase not found: \"" + ph + "\""); continue; }
            v2.characterRange(idx, idx + ph.length).font = semiboldFont;
        }
        td.setValue(v2);
        log("REBOLD " + tag + " -> bold[" + boldPhrases.join(" | ") + "]");
    }
    try {
        var want = "IT_WL_AMF_2026_360 Tree_Enable pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) app.open(new File(FOLDER + want));
        log("project=" + decodeURI(app.project.file.name));

        var P = "IT_WL_AMF26_360Tree_HOME-ENABLE-TECH SUP+CONSULT_";
        var PT = "IT_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_";

        rebold(findComp(P + "Co-Visits_1"), 9, ["affianca"], "CV1 L9");
        rebold(findComp(P + "Co-Visits_4"), 8, ["FACILI DA INTRODURRE."], "CV4 L8");
        rebold(findComp(P + "Lubriscan Oil Analysis_4"), 5, ["LABORATORIO INDIPENDENTE"], "Lub4 L5");
        rebold(findComp(P + "Technical Services_2"), 4, ["consigli su prodotti", "assistenza tecnica"], "TS2 L4");
        rebold(findComp(PT + "PTA_2"), 5, ["I moduli"], "PTA2 L5");

        if (errors === 0) { app.project.save(); log("SAVED"); }
        else log("NOT SAVED - " + errors + " error(s)");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
