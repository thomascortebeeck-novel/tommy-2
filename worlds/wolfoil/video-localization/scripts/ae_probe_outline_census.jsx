// ae_probe_outline_census.jsx — how many headings are outlined artwork, and
// which of them still have editable text somewhere?
//
// The rebuild question needs three numbers per project:
//   (a) outline layers whose words DO exist as an editable text layer in the
//       same comp (hidden underneath) -> visibility fix, no rebuild
//   (b) outline layers with NO editable text anywhere in the project ->
//       genuine rebuild (lettering exists only as glyph masks)
//   (c) outline layers whose text exists only in ANOTHER comp (a parent or
//       sibling) -> rebuild, but the copy is recoverable from the project
//
// "Outline layer" = a non-text layer carrying more masks than a designer
// draws by hand (>=4) whose name ends in "Outlines", or any non-text layer
// with >=4 masks inside a comp named *_TITLE.  Masks named after single
// letters are the signature of Layer > Create > Create Masks from Text.
//
// Env: AE_PROBE_PROJECT, AE_PROBE_SLUG
// Out: inventory/_outline_census_<slug>.json
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var SLUG = $.getenv("AE_PROBE_SLUG") || "project";
var OUT = new File(BASE.fsName + "/inventory/_outline_census_" + SLUG + ".json");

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
function norm(s) {
    return String(s).replace(/[\x03\r\n]/g, " ").replace(/\s+/g, " ")
                    .replace(/^\s+|\s+$/g, "").toUpperCase();
}
function stripOutlines(s) {
    return norm(String(s).replace(/\s*\d*\s*OUTLINES?\s*\d*\s*$/i, ""));
}

var recs = [];
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(PROJ));

    // pass 1: every editable text layer's words, by comp
    var textByComp = {}, allText = {};
    var comps = [];
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem) comps.push(it);
    }
    for (var ci = 0; ci < comps.length; ci++) {
        var cp = comps[ci];
        for (var li = 1; li <= cp.numLayers; li++) {
            var ly = cp.layer(li);
            if (!(ly instanceof TextLayer)) continue;
            var txt = "";
            try {
                var p = ly.property("Source Text");
                txt = norm(String(((p.numKeys > 0) ? p.keyValue(1) : p.value).text));
            } catch (e1) {}
            if (!txt) continue;
            if (!textByComp[cp.name]) textByComp[cp.name] = [];
            textByComp[cp.name].push({ t: txt, off: !ly.enabled, i: li });
            allText[txt] = (allText[txt] || 0) + 1;
        }
    }
    // pass 2: outline layers
    for (var ci2 = 0; ci2 < comps.length; ci2++) {
        var comp = comps[ci2];
        var inTitle = /_TITLE$/i.test(comp.name);
        for (var lj = 1; lj <= comp.numLayers; lj++) {
            var L = comp.layer(lj);
            if (L instanceof TextLayer) continue;
            var mk = 0, letters = 0, first = [];
            try {
                var mg = L.property("ADBE Mask Parade");
                mk = mg.numProperties;
                for (var m = 1; m <= mk; m++) {
                    var nm = mg.property(m).name;
                    if (String(nm).length <= 2) letters++;
                    if (first.length < 6) first.push(jstr(nm));
                }
            } catch (eM) {}
            if (mk < 4) continue;
            var named = /OUTLINES?\s*\d*\s*$/i.test(L.name);
            if (!named && !inTitle) continue;
            if (letters < mk * 0.5) continue;      // not glyph masks
            var want = stripOutlines(L.name);
            // is that copy editable anywhere?
            var here = false, elsewhereHit = "";
            var lst = textByComp[comp.name] || [];
            for (var q = 0; q < lst.length; q++) {
                if (lst[q].t === want || lst[q].t.indexOf(want) >= 0 ||
                    (want.length > 3 && want.indexOf(lst[q].t) >= 0)) here = true;
            }
            if (!here) {
                for (var cn in textByComp) {
                    if (!textByComp.hasOwnProperty(cn)) continue;
                    var l2 = textByComp[cn];
                    for (var r = 0; r < l2.length; r++) {
                        if (l2[r].t === want ||
                            (want.length > 3 && l2[r].t.indexOf(want) >= 0)) {
                            elsewhereHit = cn; break;
                        }
                    }
                    if (elsewhereHit) break;
                }
            }
            var fx = [];
            try {
                var fp = L.property("ADBE Effect Parade");
                for (var f = 1; f <= fp.numProperties; f++)
                    fx.push(jstr(fp.property(f).matchName));
            } catch (eF) {}
            recs.push("{" +
                '"comp":' + jstr(comp.name) +
                ',"index":' + lj +
                ',"layer":' + jstr(L.name.substring(0, 60)) +
                ',"masks":' + mk +
                ',"letterMasks":' + letters +
                ',"maskSample":[' + first.join(",") + "]" +
                ',"effects":[' + fx.join(",") + "]" +
                ',"editableHere":' + (here ? "true" : "false") +
                ',"editableElsewhere":' + jstr(elsewhereHit) + "}");
        }
    }
} catch (e) {
    recs.push('{"fatal":' + jstr(e.toString()) + "}");
}
app.endSuppressDialogs(false);
OUT.parent.create();
OUT.open("w");
OUT.write('{"project":' + jstr(SLUG) + ',"outlines":[' + recs.join(",\n") + "]}");
OUT.close();
app.quit();
