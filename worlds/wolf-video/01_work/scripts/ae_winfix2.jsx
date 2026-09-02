// Second pass: open WINFIX, relink item 2027 (495383 Artlist mp4) to the
// short hardlink path, verify deliverable-relevant missing = 0, save.
(function () {
    var WORK_DIR = File($.fileName).parent.parent.fsName;
    function esc(s) {
        if (s === null || s === undefined) return "null";
        s = String(s); var o = "";
        for (var i = 0; i < s.length; i++) {
            var c = s.charAt(i), n = s.charCodeAt(i);
            if (c === '"') o += '\\"'; else if (c === "\\") o += "\\\\";
            else if (c === "\n") o += "\\n"; else if (c === "\r") o += "\\r";
            else if (n < 32) o += "\\u" + ("0000" + n.toString(16)).slice(-4);
            else o += c;
        }
        return '"' + o + '"';
    }
    var PKG = "C:/wv/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package";
    var DST = PKG + "/WL_AMF_2026_360 Tree_Connect pillar_WINFIX.aep";
    var NEWPATH = PKG + "/(Footage)/Assets/Video footage/495383_Mechanic Garage Engine Oil Broken Car_By_Oleksandr_Ostapchuk_Artlist_4K.mp4";
    var out = { ok: false, stillMissing: [] };
    try {
        app.beginSuppressDialogs();
        app.open(new File(DST));
        var proj = app.project;
        var it = proj.itemByID(2027);
        var f = new File(NEWPATH);
        out.exists = f.exists;
        if (it && f.exists) { it.replace(f); out.ok = true; }
        for (var i = 1; i <= proj.numItems; i++) {
            var it2 = proj.item(i);
            if (it2 instanceof FootageItem) {
                var miss = false;
                try { miss = it2.footageMissing; } catch (e2) {}
                if (miss) out.stillMissing.push(it2.name);
            }
        }
        proj.save();
    } catch (e) { out.fatal = String(e); out.line = e.line; }
    try { app.endSuppressDialogs(false); } catch (eS) {}
    var payload = "{";
    payload += '"ok":' + out.ok + ',"exists":' + esc(String(out.exists)) + ',"fatal":' + esc(out.fatal || null) + ',"stillMissing":[';
    var p = [];
    for (var j = 0; j < out.stillMissing.length; j++) p.push(esc(out.stillMissing[j]));
    payload += p.join(",") + "]}";
    try {
        var fo = new File(WORK_DIR + "/winfix2_report.json");
        fo.encoding = "UTF-8"; fo.open("w"); fo.write(payload); fo.close();
    } catch (e4) {}
    try {
        var d = new File(WORK_DIR + "/ae_winfix2_done.txt");
        d.open("w"); d.write("done"); d.close();
    } catch (e5) {}
})();
