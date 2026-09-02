// Diagnose unresolved footage in a project: for every missing FootageItem,
// report the path AE is looking for, its length, and whether that file actually
// exists on disk.
//
// The point is to separate the two failure modes that look identical in the UI:
//   * the file is genuinely elsewhere / renamed  -> path exists=false
//   * the file IS there but the path is >260 chars -> exists=false with a long
//     path, and the fix is a shorter route (junction / hardlink), not a relink
//
// Project to open is read from 01_work/ae_probe_missing_job.json {"project":...}.
// Never saves. Fully try/catch wrapped; always writes its output file.
(function () {
    var WORK_DIR = "C:/Users/ThomasCortebeeck/wolf-video/01_work";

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

    var rows = [], total = 0, missing = 0, err = null, proj = null;
    try {
        app.beginSuppressDialogs();
        var jf = new File(WORK_DIR + "/ae_probe_missing_job.json");
        jf.open("r"); var raw = jf.read(); jf.close();
        var m = raw.match(/"project"\s*:\s*"([^"]+)"/);
        if (!m) throw new Error("no project in job file");
        if (app.project && app.project.numItems > 0) {
            app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
        }
        app.open(new File(m[1]));
        proj = app.project;
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (!(it instanceof FootageItem) || !it.mainSource) continue;
            total++;
            if (!it.footageMissing) continue;
            missing++;
            var p = null;
            try { p = it.mainSource.file ? it.mainSource.file.fsName : null; } catch (eF) {}
            var onDisk = false;
            try { onDisk = p ? new File(p).exists : false; } catch (eE) {}
            rows.push({ id: it.id, name: it.name, path: p,
                        len: p ? p.length : 0, onDisk: onDisk });
        }
    } catch (e) {
        err = e.toString();
    }
    try {
        if (proj) app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (eC) {}

    try {
        var parts = [];
        for (var k = 0; k < rows.length; k++) {
            parts.push('{"id":' + rows[k].id
                       + ',"name":' + esc(rows[k].name)
                       + ',"path":' + esc(rows[k].path)
                       + ',"len":' + rows[k].len
                       + ',"onDisk":' + (rows[k].onDisk ? "true" : "false") + "}");
        }
        var f = new File(WORK_DIR + "/ae_probe_missing.json");
        f.encoding = "UTF-8"; f.open("w");
        f.write('{"total":' + total + ',"missing":' + missing
                + ',"error":' + esc(err) + ',"items":[' + parts.join(",") + "]}");
        f.close();
    } catch (eW) {}
})();
