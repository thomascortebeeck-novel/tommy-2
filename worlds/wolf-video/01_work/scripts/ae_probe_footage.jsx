// Probe footage items: missing files + which comps use them (recursively via precomp chains).
// Output: 01_work/footage_probe.json ; done flag: 01_work/ae_probe_footage_done.txt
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
    function J(v) {
        if (v === null || v === undefined) return "null";
        if (typeof v === "number") return isFinite(v) ? String(v) : "null";
        if (typeof v === "boolean") return String(v);
        if (typeof v === "string") return esc(v);
        if (v instanceof Array) { var p=[]; for (var i=0;i<v.length;i++) p.push(J(v[i])); return "["+p.join(",")+"]"; }
        var kv=[]; for (var k in v) if (v.hasOwnProperty(k)) kv.push(esc(k)+":"+J(v[k]));
        return "{"+kv.join(",")+"}";
    }
    var out = { items: [] };
    try {
        var PROJ = "C:/Users/ThomasCortebeeck/wolf-video/00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/WL_AMF_2026_360 Tree_Connect pillar.aep";
        app.beginSuppressDialogs();
        if (!app.project.file || app.project.file.fsName.indexOf("Connect pillar") < 0) {
            app.open(new File(PROJ));
        }
        var proj = app.project;
        out.projectFile = proj.file ? proj.file.fsName : null;
        // map: compId -> [parent comps that nest it] built from AVLayer sources
        var usedBy = {}; // itemId -> {compName:true}
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (!(it instanceof CompItem)) continue;
            for (var L = 1; L <= it.numLayers; L++) {
                var lay = it.layer(L);
                var src = null;
                try { src = lay.source; } catch (e0) {}
                if (!src) continue;
                if (!usedBy[src.id]) usedBy[src.id] = {};
                usedBy[src.id][it.name + "#" + it.id] = true;
            }
        }
        // transitively resolve: which TOP deliverable comps reach each footage item
        function parentsOf(id, seen) {
            var res = {};
            if (seen[id]) return res;
            seen[id] = true;
            var direct = usedBy[id] || {};
            for (var key in direct) {
                var cid = parseInt(key.split("#")[1], 10);
                var isDeliv = key.indexOf("CONNECT") >= 0;
                if (isDeliv) res[key] = true;
                var up = parentsOf(cid, seen);
                for (var k2 in up) res[k2] = true;
            }
            return res;
        }
        for (var j = 1; j <= proj.numItems; j++) {
            var f = proj.item(j);
            if (!(f instanceof FootageItem)) continue;
            var missing = false;
            try { missing = f.footageMissing; } catch (e1) {}
            var fileName = "";
            try { if (f.file) fileName = f.file.fsName; } catch (e2) {}
            if (!missing && !fileName) continue; // solids/placeholders without file
            var reach = parentsOf(f.id, {});
            var arr = [];
            for (var k in reach) arr.push(k.split("#")[0]);
            if (missing || arr.length) {
                out.items.push({ id: f.id, name: f.name, missing: missing,
                                 file: fileName, deliverableComps: arr });
            }
        }
    } catch (e) {
        out.fatal = String(e); out.line = e.line;
    }
    try { app.endSuppressDialogs(false); } catch (eS) {}
    var payload;
    try { payload = J(out); } catch (e3) { payload = '{"fatal":"serialize: ' + esc(String(e3)).slice(1, -1) + '"}'; }
    try {
        var fo = new File(WORK_DIR + "/footage_probe.json");
        fo.encoding = "UTF-8"; fo.open("w"); fo.write(payload); fo.close();
    } catch (e4) {}
    try {
        var d = new File(WORK_DIR + "/ae_probe_footage_done.txt");
        d.open("w"); d.write("done"); d.close();
    } catch (e5) {}
})();
