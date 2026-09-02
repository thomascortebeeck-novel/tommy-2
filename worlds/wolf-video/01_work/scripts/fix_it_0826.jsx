// fix_it_0826.jsx - surgical IT CONNECT edits from the Frame.io feedback pass.
//
// EDITS ONLY THE DELIVERED IT AEP. It does not re-run build_jobs/run_localize:
// the fitter has moved on since this project was localized, so a rebuild would
// silently re-fit all 31 comps and drift every layer the client already
// approved (that is exactly what produced the ES API Feed_3 complaint).
//
// Pass 1 carries the ONE change that can be decided from the text alone. Every
// other outstanding IT note is a layout judgement that needs the rendered
// frame the reviewer drew on, and those follow once the render exists.
//
//   Range Analyzer_6, Range analyzer_Benefits_EN L22 (5th benefit)
//     "Pronto per i nuovi veicoli prima della concorrenza"
//  -> "Pronto per le nuove auto prima della concorrenza"
//
//   The reviewer wrote: replace "veicoli" con "auto". A LITERAL swap gives
//   "i nuovi auto", which is ungrammatical - auto is feminine in Italian - so
//   the article and adjective move with it. This is deliberately more than the
//   note says; it is flagged to Thomas rather than done quietly. "auto" is
//   already the house term here: L14 reads "parco auto".
//
//   The same comment thread's other two notes are already satisfied and are NOT
//   touched: "prima della concorrenza" is present in L22, and
//   "rimborso in contanti" -> "Maggiore liquidita" landed on L10 in the 08-24
//   re-localize. Re-applying a satisfied note is how you invent a regression.
(function () {
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/fix_it_0826_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function doc(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    try {
        var want = "IT_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        // File.name is URI-encoded ("360%20Tree"), so compare the decoded name
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        var host = findComp("CAT+DATA_Range Analyzer_6");
        if (!host) throw new Error("Range Analyzer_6 not found");
        // the benefits rows live one precomp down
        var pre = null;
        for (var L = 1; L <= host.numLayers; L++) {
            var s = host.layer(L).source;
            if (s instanceof CompItem && s.name.indexOf("Benefits") >= 0) { pre = s; break; }
        }
        if (!pre) throw new Error("Benefits precomp not found");
        log("precomp=" + pre.name);

        var ly = pre.layer(22);
        var td = doc(ly);
        if (!td) throw new Error("L22 is not a text layer");
        var v = td.value;
        var before = String(v.text);
        log("before=" + before);

        var EXPECT = "Pronto per i nuovi veicoli prima della concorrenza";
        if (before.replace(/\s+/g, " ") !== EXPECT) {
            // refuse to guess: if the layer is not what the triage measured,
            // the edit is aimed at the wrong thing
            log("ABORT: L22 text is not the expected string, no change made");
        } else {
            v.text = "Pronto per le nuove auto prima della concorrenza";
            td.setValue(v);
            log("after=" + String(doc(ly).value.text));
            app.project.save();
            log("SAVED");
        }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
