// ae_probe_class1_enum.jsx — mechanical enumeration of the outline-heading
// class across one project.
//
// The structural property that makes a heading vulnerable: a TEXT layer that
// cannot paint (video off, or guide) while an enabled outline copy of its
// ENGLISH — "<text> Outlines" solids/shapes, per-word solids, or a precomp
// holding such layers — paints in its place.  Editing the text layer then
// succeeds and renders nothing.
//
// Output per project: every switched-off/guide text layer with its cover
// evidence (same matcher ae_apply_workbook.jsx uses for the PAINTSWAP
// rescue), plus every enabled precomp-usage edge so Python can map a victim
// inside a subcomp ("..._4_title", "Reco Tool_Benefits_EN") to the EN_*
// deliverable comps that embed it.
//
// Env: AE_PROBE_PROJECT  path to the EN master .aep   (required)
//      AE_PROBE_SLUG     project slug
// Out: inventory/_class1_enum_<slug>.json
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var SLUG = $.getenv("AE_PROBE_SLUG") || "project";
var OUT = new File(BASE.fsName + "/inventory/_class1_enum_" + SLUG + ".json");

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
function normTxt(s) {
    return String(s).replace(/[\x03\r\n]/g, " ").replace(/\s+/g, " ")
                    .replace(/^\s+|\s+$/g, "").toUpperCase();
}
function nameEchoesText(name, enNorm) {
    var hadOutlines = /OUTLINES?\s*\d*\s*$/i.test(String(name));
    var n = normTxt(String(name).replace(/\s*OUTLINES?\s*\d*\s*$/i, ""));
    if (n.length < 4) return false;
    if (n === enNorm) return true;
    if (enNorm.indexOf(n) >= 0) return true;
    return hadOutlines && n.indexOf(enNorm) >= 0;
}
function coveringEnCopies(comp, target, enSrc) {
    var enNorm = normTxt(enSrc), out = [];
    if (enNorm.length < 4) return out;
    for (var i = 1; i <= comp.numLayers; i++) {
        var c = comp.layer(i);
        if (c === target) continue;
        try { if (!c.enabled || c instanceof TextLayer) continue; } catch (e0) { continue; }
        try {
            if (c.outPoint <= target.inPoint || c.inPoint >= target.outPoint) continue;
        } catch (e1) {}
        if (nameEchoesText(c.name, enNorm)) { out.push(c.name); continue; }
        var src = null;
        try { src = c.source; } catch (e2) {}
        if (src instanceof CompItem) {
            var hits = 0;
            for (var k = 1; k <= src.numLayers; k++) {
                try {
                    var il = src.layer(k);
                    if (il.enabled && !(il instanceof TextLayer) &&
                        nameEchoesText(il.name, enNorm))
                        hits++;
                } catch (e3) {}
            }
            if (hits > 0) out.push(c.name);
        }
    }
    return out;
}

var victims = [], edges = [];
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(PROJ));
    var seen = {};
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (!(it instanceof CompItem)) continue;
        var key = it.name;
        if (seen[it.name] === undefined) seen[it.name] = 0;
        else { seen[it.name]++; key = it.name + "#" + seen[it.name]; }
        for (var li = 1; li <= it.numLayers; li++) {
            var ly = it.layer(li);
            var src = null;
            try { src = ly.source; } catch (eS) {}
            if (src instanceof CompItem && ly.enabled)
                edges.push('{"in":' + jstr(key) + ',"src":' + jstr(src.name) + "}");
            if (!(ly instanceof TextLayer)) continue;
            var off = false, guide = false;
            try { off = !ly.enabled; } catch (e1) {}
            try { guide = ly.guideLayer; } catch (e2) {}
            if (!off && !guide) continue;
            var txt = "";
            try {
                var p = ly.property("Source Text");
                txt = String(((p.numKeys > 0) ? p.keyValue(1) : p.value).text);
            } catch (e3) {}
            var covers = coveringEnCopies(it, ly, txt);
            victims.push("{" +
                '"comp":' + jstr(key) +
                ',"index":' + li +
                ',"name":' + jstr(ly.name.substring(0, 60)) +
                ',"text":' + jstr(txt.substring(0, 60)) +
                ',"off":' + (off ? "true" : "false") +
                ',"guide":' + (guide ? "true" : "false") +
                ',"covers":[' + (function (cv) {
                    var o = [];
                    for (var q = 0; q < cv.length; q++) o.push(jstr(cv[q]));
                    return o.join(",");
                })(covers) + "]}");
        }
    }
} catch (e) {
    victims.push('{"fatal":' + jstr(e.toString()) + "}");
}
app.endSuppressDialogs(false);
OUT.parent.create();
OUT.open("w");
OUT.write('{"project":' + jstr(SLUG) + ',"hidden_text":[' + victims.join(",\n") +
          '],"edges":[' + edges.join(",\n") + "]}");
OUT.close();
app.quit();
