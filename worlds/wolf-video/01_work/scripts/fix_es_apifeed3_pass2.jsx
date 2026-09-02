// ES API Feed_3 - pass 2, correcting pass 1 against the RENDERED frame.
//
// Pass 1 took the size ratio from the fit reports (groupScale 0.55 delivered vs
// 0.82 current) and the L10 shift from measuring the frames. The measured shift
// was right in direction but short; the REPORT-derived ratio was simply wrong -
// `scale` in the fit report is not a plain multiplier of the same base, so
// 0.55/0.82 over-shrank the paragraph.
//
// Measured on the rendered frames instead, which is the standing rule here
// ("verify a fix on a RENDERED FRAME, never on the config or the fit report") -
// pass 1 broke it by trusting the report and this is the cost:
//   paragraph line pitch  delivered 79 px   pass 1  60 px   -> x1.317
//   "Números de artículo" delivered y2602   pass 1  y2660   -> another -58 px
//
// Both numbers come from ink-band analysis of del_19.2.png vs fix_19.2.png, not
// from the log.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_es_apifeed3_pass2_out.txt";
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
        return ly.property("ADBE Text Properties").property("ADBE Text Document");
    }

    var GROW = 79.0 / 60.0;   // delivered line pitch / pass-1 line pitch
    var L10_DY = -58;         // delivered band top 2602, pass-1 band top 2660

    try {
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            app.open(new File("C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project: " + app.project.file.fsName);

        app.beginUndoGroup("ES API Feed_3 pass 2");
        var c = findComp("CAT+DATA_API Feed_3");
        if (!c) throw new Error("API Feed_3 not found");

        var sized = [15, 16, 28, 29];
        for (var i = 0; i < sized.length; i++) {
            var l = c.layer(sized[i]), t = doc(l), v = t.value;
            var b = v.fontSize;
            v.fontSize = b * GROW;
            if (v.leading && v.leading > 0) v.leading = v.leading * GROW;
            t.setValue(v);
            log("L" + sized[i] + " size " + b.toFixed(1) + " -> " + doc(l).value.fontSize.toFixed(1) + "pt");
        }

        var p = c.layer(10).property("ADBE Transform Group").property("ADBE Position");
        if (p.numKeys > 0) {
            for (var k = 1; k <= p.numKeys; k++) {
                var kv = p.keyValue(k); kv[1] += L10_DY; p.setValueAtKey(k, kv);
            }
            log("L10 shifted " + L10_DY + " px across " + p.numKeys + " keyframes");
        } else {
            var pv = p.value;
            log("L10 position " + pv[1].toFixed(1) + " -> " + (pv[1] + L10_DY).toFixed(1));
            pv[1] += L10_DY; p.setValue(pv);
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
