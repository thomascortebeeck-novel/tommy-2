// ES API Feed_3 - pass 3, the last 29 comp px on L10.
//
// Pass 2 set L10's position 58 px lower in the LAYER's own space, but the
// rendered row moved only 29 comp px - the layer sits under a parent scaled to
// roughly 50 %, so a layer-space delta arrives halved on screen. Measured:
//
//     delivered  band top 2602
//     pass 1     band top 2660   (-115 layer px had moved it 57)
//     pass 2     band top 2631   (-58  layer px moved it 29)
//
// 29 comp px remain, so 58 more layer px. Stated plainly because the earlier
// passes both assumed layer px == comp px and both undershot by exactly half.
//
// The paragraph is already correct after pass 2 (line pitch 79/79 against
// delivered 78/80) and is NOT touched again.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_es_apifeed3_pass3_out.txt";
    var res = [];
    function log(s) { res.push(s); }
    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File("C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        app.beginUndoGroup("ES API Feed_3 pass 3");
        var c = findComp("CAT+DATA_API Feed_3");
        var ly = c.layer(10);

        // record the scale chain, so the halving is documented rather than
        // rediscovered a fourth time
        var s = ly.property("ADBE Transform Group").property("ADBE Scale").value;
        var par = ly.parent;
        log("L10 scale " + s[0].toFixed(1) + "%" +
            (par ? "  parent L" + par.index + " scale " +
                   par.property("ADBE Transform Group").property("ADBE Scale").value[0].toFixed(1) + "%"
                 : "  no parent"));

        var p = ly.property("ADBE Transform Group").property("ADBE Position");
        if (p.numKeys > 0) {
            for (var k = 1; k <= p.numKeys; k++) {
                var kv = p.keyValue(k); kv[1] -= 58; p.setValueAtKey(k, kv);
            }
            log("L10 -58 across " + p.numKeys + " keys");
        } else {
            var v = p.value;
            log("L10 y " + v[1].toFixed(1) + " -> " + (v[1] - 58).toFixed(1));
            v[1] -= 58; p.setValue(v);
        }
        // ---- Range Analyzer_1: trim the 17 px overshoot on row 1 ----------
        // Its rows moved 79 comp px for a 62 px layer delta (ratio 1.27, the
        // opposite direction to API Feed_3's 0.5 - every comp has its own scale
        // chain, so ALWAYS measure the achieved delta rather than assuming).
        //   delivered pitch 368 / 366
        //   after fix  349 / 368  (row 1 icon 1973, wants 1956)
        // 17 comp px / 1.27 = 13 layer px back up.
        var c2 = findComp("CAT+DATA_Range Analyzer_1");
        var p2 = c2.layer(10).property("ADBE Transform Group").property("ADBE Position");
        if (p2.numKeys > 0) {
            for (var k2 = 1; k2 <= p2.numKeys; k2++) {
                var kv2 = p2.keyValue(k2); kv2[1] -= 13; p2.setValueAtKey(k2, kv2);
            }
            log("RA_1 L10 -13 across " + p2.numKeys + " keys");
        } else {
            var v2 = p2.value;
            log("RA_1 L10 y " + v2[1].toFixed(1) + " -> " + (v2[1] - 13).toFixed(1));
            v2[1] -= 13; p2.setValue(v2);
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
