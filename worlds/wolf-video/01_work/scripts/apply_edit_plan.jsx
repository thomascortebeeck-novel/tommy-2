// apply_edit_plan.jsx - apply {LANG}_edit_plan.json to the DELIVERED {LANG} aep.
//
// This EDITS THE DELIVERED PROJECT. It never rebuilds from the EN master: the
// fitter has gained container clamping, EN-ink clamping, paragraph reflow and a
// vertical re-fit since these languages were localized, so a rebuild would
// silently re-fit all 31 comps and drift every layer the client already
// approved. That is what produced the ES API Feed_3 complaint.
//
// Each entry names a layer and the exact text the reviewer typed, line breaks
// included. Before writing, the layer's CURRENT text is compared with what the
// plan measured. If they disagree the edit is SKIPPED and logged - a plan built
// against a stale dump must not be allowed to overwrite a layer it never saw.
//
// Layer keys come from the text dump and take three forms:
//     "L10"                          layer 10 of the comp
//     "Reco Tool_Benefits_EN|L6"     layer 6 inside that precomp
//     "L4K2"                         Source-Text KEYFRAME 2 of layer 4
(function () {
    var LANG = "%%LANG%%";
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/apply_" + LANG.toLowerCase() + "_out.txt";
    var planFile = REPO + "/01_work/" + LANG + "_edit_plan.json";
    var res = [];
    function log(s) { res.push(s); }

    function findComp(sub) {
        for (var i = 1; i <= app.project.numItems; i++) {
            var it = app.project.item(i);
            if (it instanceof CompItem && it.name.indexOf(sub) >= 0) return it;
        }
        return null;
    }
    function stOf(ly) {
        try { return ly.property("ADBE Text Properties").property("ADBE Text Document"); }
        catch (e) { return null; }
    }
    // Text as it RENDERS: soft breaks folded to paragraph breaks, trailing
    // spaces per line dropped. A trailing space before a break changes nothing
    // on screen, so it must not make a layer look like the wrong one.
    function canon(s) {
        s = String(s === null || s === undefined ? "" : s);
        var o = "", parts = s.replace(/\x03/g, "\r").split("\r");
        for (var i = 0; i < parts.length; i++) {
            o += (i ? "\r" : "") + parts[i].replace(/^\s+|\s+$/g, "");
        }
        return o.replace(/^\s+|\s+$/g, "");
    }
    // "Precomp|L6" / "L10" / "L4K2" -> {layer, keyIndex}
    function resolve(comp, key) {
        var host = comp, rest = key, bar = key.indexOf("|");
        if (bar >= 0) {
            var pname = key.substring(0, bar);
            rest = key.substring(bar + 1);
            host = null;
            for (var L = 1; L <= comp.numLayers; L++) {
                var src = comp.layer(L).source;
                if (src instanceof CompItem && src.name === pname) { host = src; break; }
            }
            if (!host) return null;
        }
        var m = rest.match(/^L(\d+)(?:K(\d+))?$/);
        if (!m) return null;
        var idx = parseInt(m[1], 10);
        if (idx < 1 || idx > host.numLayers) return null;
        return { layer: host.layer(idx), key: m[2] ? parseInt(m[2], 10) : 0 };
    }

    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        // File.name is URI-encoded ("360%20Tree"); compare the decoded name
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));

        var f = new File(planFile); f.encoding = "UTF-8"; f.open("r");
        var raw = f.read(); f.close();
        var plan = eval("(" + raw + ")");   // ExtendScript has no JSON.parse

        var applied = 0, skipped = 0, touched = {};
        for (var i = 0; i < plan.length; i++) {
            var e = plan[i];
            var comp = findComp("CAT+DATA_" + e.comp);
            if (!comp) { log("SKIP " + e.comp + " " + e.layer + ": comp not found"); skipped++; continue; }
            var r = resolve(comp, e.layer);
            if (!r) { log("SKIP " + e.comp + " " + e.layer + ": layer not resolved"); skipped++; continue; }
            var td = stOf(r.layer);
            if (!td) { log("SKIP " + e.comp + " " + e.layer + ": not a text layer"); skipped++; continue; }

            var cur;
            try { cur = r.key ? td.keyValue(r.key).text : td.value.text; }
            catch (eR) { log("SKIP " + e.comp + " " + e.layer + ": unreadable"); skipped++; continue; }

            if (canon(cur) !== canon(e.current)) {
                log("SKIP " + e.comp + " " + e.layer + ": current text differs from the plan" +
                    "\n      aep : " + canon(cur).substring(0, 110) +
                    "\n      plan: " + canon(e.current).substring(0, 110));
                skipped++; continue;
            }
            if (canon(cur) === canon(e["new"])) {
                log("NOOP " + e.comp + " " + e.layer + ": already correct");
                continue;
            }

            var v = r.key ? td.keyValue(r.key) : td.value;
            v.text = e["new"];
            if (r.key) { td.setValueAtKey(r.key, v); } else { td.setValue(v); }
            log("SET  " + e.comp + " " + e.layer + " (" + e.kind + ")" +
                "\n      -> " + String(e["new"]).replace(/\r/g, " | ").substring(0, 130));
            applied++;
            touched[e.comp] = 1;
        }

        var list = [];
        for (var k in touched) { if (touched.hasOwnProperty(k)) list.push(k); }
        log("APPLIED " + applied + ", SKIPPED " + skipped);
        log("TOUCHED_COMPS " + list.join(" | "));
        if (applied > 0) { app.project.save(); log("SAVED"); }
        else { log("nothing to save"); }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
