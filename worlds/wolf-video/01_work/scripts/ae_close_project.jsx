// Close whatever project AE has open, DISCARDING changes, and report how much
// footage is missing.
//
// Why: a probe/inventory run leaves the project dirty. The next app.open()
// would then raise a modal "Save changes?" - and a modal silently blocks ALL
// further scripting, which is the single worst failure mode on this machine
// (recovery is killing AE). So close explicitly first.
//
// Never saves: the EN master must stay pristine.
//
// Fully try/catch wrapped and ALWAYS writes its output file, per the house rule.
(function () {
    var WORK_DIR = "C:/Users/ThomasCortebeeck/wolf-video/01_work";
    var out = { ok: false, had: false, missing: 0, total: 0, examples: [], error: null };
    try {
        if (app.project && app.project.file !== null || (app.project && app.project.numItems > 0)) {
            out.had = true;
            try {
                for (var i = 1; i <= app.project.numItems; i++) {
                    var it = app.project.item(i);
                    if (it instanceof FootageItem && it.mainSource) {
                        out.total++;
                        if (it.footageMissing) {
                            out.missing++;
                            if (out.examples.length < 12) out.examples.push(it.name);
                        }
                    }
                }
            } catch (eScan) { out.error = "scan: " + eScan.toString(); }
            app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        }
        out.ok = true;
    } catch (e) {
        out.error = (out.error ? out.error + " | " : "") + e.toString();
    }
    try {
        var f = new File(WORK_DIR + "/ae_close_report.json");
        f.encoding = "UTF-8";
        f.open("w");
        f.write('{"ok":' + (out.ok ? "true" : "false")
                + ',"had":' + (out.had ? "true" : "false")
                + ',"missing":' + out.missing
                + ',"total":' + out.total
                + ',"examples":["' + out.examples.join('","') + '"]'
                + ',"error":' + (out.error ? '"' + String(out.error).replace(/"/g, "'") + '"' : "null")
                + "}");
        f.close();
    } catch (eW) { /* nothing further we can do */ }
})();
