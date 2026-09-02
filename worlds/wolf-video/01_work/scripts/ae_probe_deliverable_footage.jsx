// Does any of the 31 ENABLE DELIVERABLE comps depend on unresolved footage?
//
// The collected project also carries the whole totem navigation (HOME menus,
// language buttons, the CONNECT and 2024 projects nested under "Imported
// comps"). Most of its unresolved footage belongs to THOSE comps, which we
// never render. A project-wide "154 missing" number therefore says nothing
// about whether our deliverables will render - only a walk of the 31 comps'
// own layer trees does.
//
// Recurses through precomp layers, guarding against comps that reference each
// other. Never saves. Fully try/catch wrapped; always writes its output file.
(function () {
    var WORK_DIR = "C:/Users/ThomasCortebeeck/wolf-video/01_work";
    var PROJECT = "C:/wv/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/WL_AMF_2026_360 Tree_Enable pillar.aep";

    function esc(s) {
        if (s === null || s === undefined) return "null";
        s = String(s); var o = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charAt(i), n = s.charCodeAt(i);
            if (c === '"') o += '\\"';
            else if (c === "\\") o += "\\\\";
            else if (c === "\n") o += "\\n";
            else if (c === "\r") o += "\\r";
            else if (n < 32) o += "\\u" + ("0000" + n.toString(16)).slice(-4);
            else o += c;
        }
        return '"' + o + '"';
    }

    var MID_TS = "HOME-ENABLE-TECH SUP+CONSULT_";
    var MID_TR = "HOME-ENABLE-TRAINING_";
    var SPECS = [
        [MID_TS, "Co-Visits", 7], [MID_TS, "Lubriscan Oil Analysis", 6],
        [MID_TS, "Technical Services", 6],
        [MID_TR, "P&O Training", 6], [MID_TR, "PTA", 6]
    ];

    var results = [], err = null, checked = 0, notFound = [];
    try {
        app.beginSuppressDialogs();
        if (app.project && app.project.numItems > 0) {
            app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        }
        app.open(new File(PROJECT));
        var proj = app.project;

        var byName = {};
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (it instanceof CompItem && !(it.name in byName)) byName[it.name] = it;
        }

        function scan(comp, seen, miss) {
            if (seen["c" + comp.id]) return;
            seen["c" + comp.id] = true;
            for (var L = 1; L <= comp.numLayers; L++) {
                var lay = comp.layer(L);
                var src = null;
                try { src = lay.source; } catch (eS) { src = null; }
                if (!src) continue;
                if (src instanceof CompItem) scan(src, seen, miss);
                else if (src instanceof FootageItem && src.footageMissing) {
                    var p = null;
                    try { p = src.mainSource.file ? src.mainSource.file.fsName : null; } catch (eP) {}
                    miss.push({ layer: lay.name, item: src.name, id: src.id, path: p,
                                enabled: lay.enabled });
                }
            }
        }

        for (var s = 0; s < SPECS.length; s++) {
            for (var n = 1; n <= SPECS[s][2]; n++) {
                var name = "WL_AMF26_360Tree_" + SPECS[s][0] + SPECS[s][1] + "_" + n;
                var comp = byName[name];
                if (!comp) { notFound.push(name); continue; }
                checked++;
                var miss = [];
                scan(comp, {}, miss);
                if (miss.length) results.push({ comp: name, missing: miss });
            }
        }
        app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e) {
        err = e.toString();
    }

    try {
        var blocks = [];
        for (var k = 0; k < results.length; k++) {
            var ms = [];
            for (var m = 0; m < results[k].missing.length; m++) {
                var x = results[k].missing[m];
                ms.push('{"layer":' + esc(x.layer) + ',"item":' + esc(x.item)
                        + ',"id":' + x.id + ',"enabled":' + (x.enabled ? "true" : "false")
                        + ',"path":' + esc(x.path) + "}");
            }
            blocks.push('{"comp":' + esc(results[k].comp) + ',"missing":[' + ms.join(",") + "]}");
        }
        var nf = [];
        for (var q = 0; q < notFound.length; q++) nf.push(esc(notFound[q]));
        var f = new File(WORK_DIR + "/ae_deliverable_footage.json");
        f.encoding = "UTF-8"; f.open("w");
        f.write('{"checked":' + checked + ',"error":' + esc(err)
                + ',"notFound":[' + nf.join(",") + ']'
                + ',"compsWithMissing":[' + blocks.join(",") + "]}");
        f.close();
    } catch (eW) {}
})();
