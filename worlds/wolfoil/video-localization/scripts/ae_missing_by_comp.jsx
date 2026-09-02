// ae_missing_by_comp.jsx — which videos cannot be rendered, and what each needs.
//
// A project can carry hundreds of unresolved references without that mattering;
// what matters is the footage a *renderable comp* actually depends on.  After
// Effects fails such a render instantly (status QUEUED -> ERR_STOPPED in 0.0s
// with no message), so without this the failure is silent and unexplained.
//
// Output: inventory/_missing_by_comp.json  ->  the precise asset list to ask
// the client for, per video.
//
// Reuses ae_inventory_config.txt.  Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var CONFIG = new File($.getenv("AE_INVENTORY_CONFIG") ||
                      (SCRIPT_DIR.fsName + "/ae_inventory_config.txt"));
var OUT = new File(BASE.fsName + "/inventory/_missing_by_comp.json");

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

CONFIG.open("r"); var raw = CONFIG.read(); CONFIG.close();
var lines = raw.split(/\r\n|\r|\n/);
var recs = [];

app.beginSuppressDialogs();
for (var li = 0; li < lines.length; li++) {
    var s = lines[li].replace(/^\s+|\s+$/g, "");
    if (!s || s.charAt(0) === "#" || s.indexOf("|") < 0) continue;
    var slug = s.substring(0, s.indexOf("|"));
    var path = s.substring(s.indexOf("|") + 1);
    if (!(new File(path)).exists) continue;
    try {
        var proj = app.open(new File(path));
        for (var i = 1; i <= proj.numItems; i++) {
            var comp = proj.item(i);
            if (!(comp instanceof CompItem) || comp.usedIn.length !== 0) continue;
            var need = [], seen = {};
            walk(comp, need, seen, 0);
            var q = [];
            for (var n = 0; n < need.length; n++) q.push(jstr(need[n]));
            recs.push("{" + '"project":' + jstr(slug) + ',"comp":' + jstr(comp.name) +
                      ',"duration":' + (Math.round(comp.duration * 100) / 100) +
                      ',"missing":[' + q.join(",") + "]}");
        }
        proj.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    } catch (e) {
        recs.push("{" + '"project":' + jstr(slug) + ',"error":' + jstr(e.toString()) + "}");
    }
}
function walk(c, need, seen, depth) {
    if (depth > 12 || seen["c" + c.id]) return;
    seen["c" + c.id] = true;
    for (var L = 1; L <= c.numLayers; L++) {
        var ly = c.layer(L), src = null;
        try { src = ly.source; } catch (e) { continue; }
        if (!src) continue;
        if (src instanceof CompItem) walk(src, need, seen, depth + 1);
        else if (src instanceof FootageItem && src.footageMissing) {
            var nm = src.name, dup = false;
            for (var q = 0; q < need.length; q++) if (need[q] === nm) { dup = true; break; }
            if (!dup) need.push(nm);
        }
    }
}
app.endSuppressDialogs(false);
OUT.encoding = "UTF-8"; OUT.open("w");
OUT.write("[" + recs.join(",\n") + "]"); OUT.close();
app.quit();
