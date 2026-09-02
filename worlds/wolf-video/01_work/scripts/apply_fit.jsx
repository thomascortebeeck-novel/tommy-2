// apply_fit.jsx - set font size (and optionally box width) on named layers.
//
// Separate from apply_edit_plan.jsx because these are different kinds of change
// with different risks. Text edits are the reviewer's instruction; a size change
// is MY inference from a measurement, so it is applied only where the render is
// otherwise wrong in a way the reviewer explicitly objected to - a word breaking
// inside itself, or a line taking an extra row the note asked to remove.
//
// Reads 01_work/{lang}_fit_plan.json:
//   [{comp, layer, fontSize?, boxW?, reason}]
//
// The current value is checked against what the plan measured before writing.
// A plan built from a stale measurement must not silently resize a layer it
// never saw - that is the same guard the text applier uses, for the same reason.
(function () {
    var LANG = "%%LANG%%";
    var REPO = "C:/Users/ThomasCortebeeck/wolf-video";
    var out = REPO + "/01_work/applyfit_" + LANG.toLowerCase() + "_out.txt";
    var planFile = REPO + "/01_work/" + LANG.toLowerCase() + "_fit_plan.json";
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
    function resolve(comp, key) {
        var host = comp, rest = key, bar = key.indexOf("|");
        if (bar >= 0) {
            var pname = key.substring(0, bar); rest = key.substring(bar + 1); host = null;
            for (var L = 1; L <= comp.numLayers; L++) {
                var s = comp.layer(L).source;
                if (s instanceof CompItem && s.name === pname) { host = s; break; }
            }
            if (!host) return null;
        }
        var m = rest.match(/^L(\d+)/);
        if (!m) return null;
        var i = parseInt(m[1], 10);
        if (i < 1 || i > host.numLayers) return null;
        return host.layer(i);
    }
    try {
        var want = LANG + "_WL_AMF_2026_360 Tree_Connect pillar.aep";
        var pf = app.project.file;
        if (!pf || decodeURI(pf.name) !== want) {
            try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC) {}
            app.open(new File(REPO + "/00_source/aep_sources/" +
                "EN_WL_AMF_2026_360 Tree_Connect pillar Package/" + want));
        }
        log("project=" + decodeURI(app.project.file.name));
        var f = new File(planFile); f.encoding = "UTF-8"; f.open("r");
        var plan = eval("(" + f.read() + ")"); f.close();

        var n = 0, skip = 0, touched = {};
        for (var i = 0; i < plan.length; i++) {
            var e = plan[i];
            var comp = findComp("CAT+DATA_" + e.comp);
            if (!comp) { log("SKIP " + e.comp + ": comp not found"); skip++; continue; }
            var ly = resolve(comp, e.layer);
            if (!ly) { log("SKIP " + e.comp + " " + e.layer + ": layer not found"); skip++; continue; }
            var td = stOf(ly);
            if (!td) { log("SKIP " + e.comp + " " + e.layer + ": not text"); skip++; continue; }
            var v = td.value;
            if (e.fromSize !== undefined && Math.abs(v.fontSize - e.fromSize) > 0.05) {
                log("SKIP " + e.comp + " " + e.layer + ": size is " + v.fontSize.toFixed(2) +
                    ", plan measured " + e.fromSize);
                skip++; continue;
            }
            var did = [];
            if (e.fontSize !== undefined) { v.fontSize = e.fontSize; did.push("size " + e.fontSize); }
            if (e.boxW !== undefined && v.boxText) {
                v.boxTextSize = [e.boxW, v.boxTextSize[1]];
                did.push("boxW " + e.boxW);
            }
            if (!did.length) { skip++; continue; }
            td.setValue(v);
            log("SET  " + e.comp + " " + e.layer + "  " + did.join(", ") + "   (" + (e.reason || "") + ")");
            touched[e.comp] = 1; n++;
        }
        var list = [];
        for (var k in touched) { if (touched.hasOwnProperty(k)) list.push(k); }
        log("APPLIED " + n + ", SKIPPED " + skip);
        log("TOUCHED_COMPS " + list.join(" | "));
        if (n > 0) { app.project.save(); log("SAVED"); }
    } catch (eAll) { log("ERROR " + eAll.toString() + " line " + eAll.line); }
    try {
        var fo = new File(out); fo.encoding = "UTF-8"; fo.open("w");
        fo.write(res.join("\n")); fo.close();
        var dn = new File(out + ".done"); dn.open("w"); dn.write("done"); dn.close();
    } catch (eW) {}
})();
