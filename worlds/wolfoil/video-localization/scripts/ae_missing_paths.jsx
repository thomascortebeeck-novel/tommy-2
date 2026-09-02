// ae_missing_paths.jsx — for every unresolved footage item, the path AE wants.
//
// `ae_missing_by_comp.jsx` answers "which videos are blocked and by what
// name".  When the file is plainly sitting on disk, the next question is a
// different one: WHERE is After Effects looking?  A name tells you nothing
// about that; only `item.file.fsName` does, and comparing it against the disk
// separates three failures that look identical from the outside --
//   * the file was never in the package,
//   * it is there but under a path Windows cannot open (>260 chars),
//   * it is there and reachable, and the link simply was not repointed.
//
// Reuses ae_inventory_config.txt (AE_INVENTORY_CONFIG overrides).
// Output: inventory/_missing_paths.json  [{project, name, wants, exists}]
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var CONFIG = new File($.getenv("AE_INVENTORY_CONFIG") ||
                      (SCRIPT_DIR.fsName + "/ae_inventory_config.txt"));
var OUT = new File(BASE.fsName + "/inventory/_missing_paths.json");

function jstr(s) {
    s = String(s); var o = '"';
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i), c = s.charCodeAt(i);
        if (ch === '"') o += '\\"';
        else if (ch === '\\') o += '\\\\';
        else if (c < 32 || c > 126) {
            var h = c.toString(16); while (h.length < 4) h = "0" + h;
            o += "\\u" + h;
        } else o += ch;
    }
    return o + '"';
}

var recs = [];
CONFIG.open("r");
var text = CONFIG.read();
CONFIG.close();
var lines = text.split(/\r\n|\r|\n/);

for (var li = 0; li < lines.length; li++) {
    var line = lines[li];
    if (!line || line.charAt(0) === "#") continue;
    var bar = line.indexOf("|");
    if (bar < 0) continue;
    var slug = line.substring(0, bar);
    var path = line.substring(bar + 1);
    if (!(new File(path)).exists) continue;

    var proj;
    try { proj = app.open(new File(path)); } catch (e) { continue; }

    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (!(it instanceof FootageItem) || !it.footageMissing) continue;
        var wants = "", exists = false;
        try {
            // mainSource.file is null for solids and for placeholders
            if (it.mainSource && it.mainSource.file) {
                wants = it.mainSource.file.fsName;
                exists = it.mainSource.file.exists;
            }
        } catch (e2) { wants = "<unreadable>"; }
        recs.push("{" + '"project":' + jstr(slug) +
                  ',"name":' + jstr(it.name) +
                  ',"wants":' + jstr(wants) +
                  ',"wants_len":' + String(wants.length) +
                  ',"exists":' + (exists ? "true" : "false") + "}");
    }
    proj.close(CloseOptions.DO_NOT_SAVE_CHANGES);
}

OUT.encoding = "UTF-8";
OUT.open("w");
OUT.write("[" + recs.join(",\n") + "]");
OUT.close();
