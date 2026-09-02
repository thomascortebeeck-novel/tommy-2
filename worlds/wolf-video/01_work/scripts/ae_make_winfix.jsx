// One-time Windows fix: open the EN WL CONNECT master, relink the 4 footage
// items that cannot resolve on Windows, save as *_WINFIX.aep (EN master untouched).
// Relinks (by item id from footage_probe.json):
//   1192  EP.3 root       -> sanitized filename (quotes illegal on NTFS)
//   2027  495383 Artlist  -> via C:/wv junction (path length > 260 otherwise)
//   10192 WOC Application -> downloaded file (hardlink)
//   11676 WOC root        -> downloaded file
// Output: 01_work/winfix_report.json + ae_make_winfix_done.txt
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
    var SRC = PKG + "/WL_AMF_2026_360 Tree_Connect pillar.aep";
    var DST = PKG + "/WL_AMF_2026_360 Tree_Connect pillar_WINFIX.aep";
    var RELINKS = [
        { id: 1192, path: PKG + "/(Footage)/Assets/Video footage/EP. 3_ The Road Ahead - _Drive Your Progress_ series (w-o subtitles).mov" },
        { id: 2027, path: PKG + "/(Footage)/Imported comps/WL_AMF_2026_360 Tree_Navigation folder/WL_AMF_2026_360 Tree_Navigation.aep/Assets/Video footage/495383_Mechanic Garage Engine Oil Broken Car_By_Oleksandr_Ostapchuk_Artlist_4K.mp4" },
        { id: 10192, path: PKG + "/(Footage)/Assets/Video footage/Application/WOC, the company behind the brand_chr2_prob4.mov" },
        { id: 11676, path: PKG + "/(Footage)/Assets/Video footage/WOC, the company behind the brand_chr2_prob4.mov" }
    ];
    var out = { relinked: [], stillMissing: [] };
    try {
        app.beginSuppressDialogs();
        app.open(new File(SRC));
        var proj = app.project;
        for (var r = 0; r < RELINKS.length; r++) {
            var rec = { id: RELINKS[r].id, path: RELINKS[r].path, ok: false, err: null };
            try {
                var it = proj.itemByID(RELINKS[r].id);
                if (!it) { rec.err = "item not found"; }
                else {
                    var f = new File(RELINKS[r].path);
                    if (!f.exists) { rec.err = "target file does not exist"; }
                    else { it.replace(f); rec.ok = true; rec.name = it.name; }
                }
            } catch (e1) { rec.err = String(e1); }
            out.relinked.push(rec);
        }
        // verify: any remaining missing file footage
        for (var i = 1; i <= proj.numItems; i++) {
            var it2 = proj.item(i);
            if (it2 instanceof FootageItem) {
                var miss = false;
                try { miss = it2.footageMissing; } catch (e2) {}
                if (miss) out.stillMissing.push(it2.name);
            }
        }
        proj.save(new File(DST));
        out.saved = DST;
    } catch (e) {
        out.fatal = String(e); out.line = e.line;
    }
    try { app.endSuppressDialogs(false); } catch (eS) {}
    var payload;
    var kv = [];
    try {
        payload = (function J(v) {
            if (v === null || v === undefined) return "null";
            if (typeof v === "number") return isFinite(v) ? String(v) : "null";
            if (typeof v === "boolean") return String(v);
            if (typeof v === "string") return esc(v);
            if (v instanceof Array) { var p = []; for (var i = 0; i < v.length; i++) p.push(J(v[i])); return "[" + p.join(",") + "]"; }
            var kv2 = []; for (var k in v) if (v.hasOwnProperty(k)) kv2.push(esc(k) + ":" + J(v[k]));
            return "{" + kv2.join(",") + "}";
        })(out);
    } catch (e3) { payload = '{"fatal":"serialize"}'; }
    try {
        var fo = new File(WORK_DIR + "/winfix_report.json");
        fo.encoding = "UTF-8"; fo.open("w"); fo.write(payload); fo.close();
    } catch (e4) {}
    try {
        var d = new File(WORK_DIR + "/ae_make_winfix_done.txt");
        d.open("w"); d.write("done"); d.close();
    } catch (e5) {}
})();
