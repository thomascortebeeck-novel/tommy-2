// ES CONNECT - revert API Feed_3 to the DELIVERED, client-approved layout.
//
// API Feed_3's only Frame.io comment was the top-left header. The 2026-08-23
// re-localize nevertheless re-fitted 8 of its layers, and Wolf rejected the
// result: the headline was re-broken, the body paragraph re-wrapped and two
// checkmark rows ended up printed ON TOP of each other.
//
// Diagnosis from the two fit reports (delivered = report...json.before_inkclamp,
// current = report...json):
//   L4/L5   headline split moved   "DOS | FUNCIONALIDADES API DISPONIBLES"
//                               -> "DOS FUNCIONALIDADES | API DISPONIBLES"
//   L15/16/28/29  groupScale 0.55 -> 0.82  (the EN-ink-clamp size increase -
//           correct in general, but nobody asked for it on THIS comp)
//   L10     the iconCenter pass added 2026-08-24 fired here and pushed
//           "Números de artículo" down: delivered recenterY -29 / groupRecenter
//           -8, current recenterY +150 / groupRecenter +82. Measured on the two
//           rendered frames the row moved +115 comp px, straight onto
//           "Formatos disponibles" below it.
//
// So: put all four back. The header layers are SHARED across API Feed_1..6 and
// three of those are already rendered and accepted, so they are NOT touched -
// changing them would force those three to be re-rendered for consistency.
//
// The size ratio is taken from the reports (0.55 / 0.82), not guessed, and the
// L10 shift is the measured frame delta, not the log arithmetic - the log
// numbers are in source units and the layer sits in a scaled precomp.
(function () {
    var out = "C:/Users/ThomasCortebeeck/wolf-video/01_work/fix_es_apifeed3_out.txt";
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
    // ExtendScript has no JSON. Show paragraph breaks so the log is readable.
    function q(s) {
        return "'" + String(s).replace(/\r/g, "\\r").replace(/\x03/g, "\\x03") + "'";
    }

    var SIZE_RATIO = 0.55 / 0.82;   // delivered groupScale / current groupScale
    var L10_DY = -115;              // measured: delivered band 2602, current 2717

    try {
        // Never edit whatever project happens to be open: every comp name here
        // exists in all six language projects, so a wrong-project run would
        // silently corrupt another language AND save over it.
        var want = "ES_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        // File.name comes back URI-encoded ("360%20Tree"), so compare decoded
        // or the guard reopens the project it is already looking at.
        if (!pf || decodeURI(pf.name) !== want) {
            var target = new File("C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want);
            log("open project: " + (pf ? pf.name : "<none>") + " -> " + want);
            app.open(target);
        }
        log("project: " + app.project.file.fsName);

        app.beginUndoGroup("ES API Feed_3 revert to delivered");
        var c = findComp("CAT+DATA_API Feed_3");
        if (!c) throw new Error("API Feed_3 not found");
        c.time = 19.2;
        log("comp: " + c.name);

        // ---- 1. headline split back to delivered -------------------------
        var texts = {
            4:  "DOS",
            5:  "FUNCIONALIDADES\rAPI DISPONIBLES",
            15: "Obt\u00e9n informaci\u00f3n detallada sobre los\rproductos y sus n\u00fameros de art\u00edculo\rasociados."
        };
        for (var k in texts) {
            if (!texts.hasOwnProperty(k)) continue;
            var ly = c.layer(parseInt(k, 10)), td = doc(ly), v = td.value;
            log("L" + k + " text " + q(v.text) + "\n      -> " + q(texts[k]));
            v.text = texts[k];
            td.setValue(v);
        }

        // ---- 2. the four ink-clamp layers back to the delivered size ------
        var sized = [15, 16, 28, 29];
        for (var i = 0; i < sized.length; i++) {
            var l = c.layer(sized[i]), t = doc(l), val = t.value;
            var before = val.fontSize;
            val.fontSize = before * SIZE_RATIO;
            // leading is not proportional by default; keep the ratio so the
            // paragraph's line pitch matches delivered too
            if (val.leading && val.leading > 0) val.leading = val.leading * SIZE_RATIO;
            t.setValue(val);
            log("L" + sized[i] + " size " + before.toFixed(1) + " -> " +
                doc(l).value.fontSize.toFixed(1) + "pt");
        }

        // ---- 3. L10 back up off the row below -----------------------------
        // Shift EVERY position keyframe by the same delta so the slide-in that
        // reveals this row keeps its shape (moving only the settled value is
        // what broke the FR RA_1 reveal).
        var l10 = c.layer(10);
        var p = l10.property("ADBE Transform Group").property("ADBE Position");
        if (p.numKeys > 0) {
            for (var kk = 1; kk <= p.numKeys; kk++) {
                var kv = p.keyValue(kk);
                kv[1] = kv[1] + L10_DY;
                p.setValueAtKey(kk, kv);
            }
            log("L10 shifted " + L10_DY + " px across " + p.numKeys + " position keyframes");
        } else {
            var pv = p.value;
            log("L10 position " + pv[1].toFixed(1) + " -> " + (pv[1] + L10_DY).toFixed(1));
            pv[1] = pv[1] + L10_DY;
            p.setValue(pv);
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
