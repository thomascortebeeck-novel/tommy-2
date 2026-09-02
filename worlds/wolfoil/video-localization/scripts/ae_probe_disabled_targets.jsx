// ae_probe_disabled_targets.jsx — which TEXT layers can never paint?
//
// Walks every comp of one project and records each text layer that is
// switched off or a guide: exactly the layers where an applied translation
// renders nothing while the report claims success (the outline-heading
// class).  Python joins the result against the apply files to name every
// comp x language that shipped or would ship English silently.
//
// Env: AE_PROBE_PROJECT  path to a .aep    (required)
//      AE_PROBE_SLUG     project slug for the output record
//      AE_PROBE_OUT      output json (appends one project per run is NOT
//                        supported; caller collects per-project files)
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var SLUG = $.getenv("AE_PROBE_SLUG") || "project";
var OUT = new File($.getenv("AE_PROBE_OUT") ||
                   (BASE.fsName + "/inventory/_disabled_targets_" + SLUG + ".json"));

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
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(PROJ));
    var seen = {};
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (!(it instanceof CompItem)) continue;
        // the inventory's "#n" disambiguation, same walk as findCompByKey
        var key = it.name;
        if (seen[it.name] === undefined) seen[it.name] = 0;
        else { seen[it.name]++; key = it.name + "#" + seen[it.name]; }
        for (var li = 1; li <= it.numLayers; li++) {
            var ly = it.layer(li);
            if (!(ly instanceof TextLayer)) continue;
            var off = false, guide = false;
            try { off = !ly.enabled; } catch (e1) {}
            try { guide = ly.guideLayer; } catch (e2) {}
            if (!off && !guide) continue;
            recs.push("{" +
                '"comp":' + jstr(key) +
                ',"index":' + li +
                ',"name":' + jstr(ly.name) +
                ',"off":' + (off ? "true" : "false") +
                ',"guide":' + (guide ? "true" : "false") + "}");
        }
    }
} catch (e) {
    recs.push('{"fatal":' + jstr(e.toString()) + "}");
}
app.endSuppressDialogs(false);
OUT.parent.create();
OUT.open("w");
OUT.write('{"project":' + jstr(SLUG) + ',"disabled":[' + recs.join(",\n") + "]}");
OUT.close();
app.quit();
