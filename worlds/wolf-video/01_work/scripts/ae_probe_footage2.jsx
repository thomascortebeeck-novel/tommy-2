// Diagnostic: dump project item counts and raw footage list.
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
    var lines = [];
    try {
        var proj = app.project;
        lines.push('"numItems": ' + proj.numItems);
        lines.push('"projectFile": ' + esc(proj.file ? proj.file.fsName : null));
        var comps = 0, folders = 0, footage = 0, foot = [];
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (it instanceof CompItem) comps++;
            else if (it instanceof FolderItem) folders++;
            else if (it instanceof FootageItem) {
                footage++;
                if (foot.length < 400) {
                    var fn = null, miss = null;
                    try { fn = it.file ? it.file.fsName : null; } catch (e1) { fn = "ERR:" + e1; }
                    try { miss = it.footageMissing; } catch (e2) { miss = "ERR:" + e2; }
                    foot.push("{" + '"name": ' + esc(it.name) + ', "file": ' + esc(fn) + ', "missing": ' + esc(String(miss)) + "}");
                }
            }
        }
        lines.push('"comps": ' + comps + ', "folders": ' + folders + ', "footage": ' + footage);
        lines.push('"items": [' + foot.join(",") + "]");
    } catch (e) {
        lines.push('"fatal": ' + esc(String(e) + " line " + e.line));
    }
    try {
        var fo = new File(WORK_DIR + "/footage_probe2.json");
        fo.encoding = "UTF-8"; fo.open("w"); fo.write("{" + lines.join(",\n") + "}"); fo.close();
    } catch (e4) {}
    try {
        var d = new File(WORK_DIR + "/ae_probe_footage2_done.txt");
        d.open("w"); d.write("done"); d.close();
    } catch (e5) {}
})();
