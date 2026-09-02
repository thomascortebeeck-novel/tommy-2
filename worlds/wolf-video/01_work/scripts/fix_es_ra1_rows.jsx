// ES Range Analyzer_1 - restore the three bullet rows to the delivered pitch.
//
// Wolf: "2 tabs between bullet 1 & 2 while there is only 1 tab between 2 & 3".
//
// Structure (from probe_es_ra1_rows.jsx): L10 / L9 / L8 are the three bullet
// TEXT layers, and each checkmark icon is PARENTED to its own text layer
// (L11->L10, L12->L9, L13->L8). So the icons did not move independently - the
// text moved and dragged its icon along, which is why the frame shows the whole
// ROW displaced. None of the three carries position keyframes, so a plain
// position set is safe and cannot disturb a reveal.
//
// Measured icon centres on the rendered frames:
//     delivered  1956 / 2324 / 2690   pitch 368, 366   (even)
//     current    1894 / 2322 / 2635   pitch 428, 313   (the reported defect)
// so rows 1 and 3 need +62 and +55 px; row 2 is within 2 px and is left alone
// rather than nudged for nothing.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_es_ra1_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }

    var MOVE = [{ layer: 10, dy: 62 }, { layer: 8, dy: 55 }];

    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File("C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project: " + app.project.file.fsName);

        app.beginUndoGroup("ES Range Analyzer_1 row pitch");
        var c = findComp("CAT+DATA_Range Analyzer_1");
        if (!c) throw new Error("Range Analyzer_1 not found");

        for (var i = 0; i < MOVE.length; i++) {
            var ly = c.layer(MOVE[i].layer);
            var p = ly.property("ADBE Transform Group").property("ADBE Position");
            if (p.numKeys > 0) {
                // never silently move only the settled value on an animated layer
                for (var k = 1; k <= p.numKeys; k++) {
                    var kv = p.keyValue(k); kv[1] += MOVE[i].dy; p.setValueAtKey(k, kv);
                }
                log("L" + MOVE[i].layer + " +" + MOVE[i].dy + " across " + p.numKeys + " keys");
            } else {
                var v = p.value;
                log("L" + MOVE[i].layer + " y " + v[1].toFixed(1) + " -> " +
                    (v[1] + MOVE[i].dy).toFixed(1) + "   (" + ly.name.substring(0, 40) + ")");
                v[1] += MOVE[i].dy;
                p.setValue(v);
            }
        }

        app.endUndoGroup();
        app.project.save();
        log("\nSAVED");
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var f = new File(out); f.encoding = "UTF-8"; f.open("w"); f.write(res.join("\n")); f.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
