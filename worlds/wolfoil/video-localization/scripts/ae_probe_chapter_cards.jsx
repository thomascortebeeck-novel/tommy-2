// ae_probe_chapter_cards.jsx -- read-only structural census of every ROOT comp.
//
// Question it answers: what, structurally, separates the section/chapter cards
// (the ones with the red draw-on line) from the content screens?  Nothing is
// written to the project; it opens, walks and quits.
//
// Run: AfterFX.exe -m -noui -r ae_probe_chapter_cards.jsx
//      AE_PROBE_PROJECT=<path to .aep>   AE_PROBE_OUT=<path to .json>

var PROJ = new File($.getenv("AE_PROBE_PROJECT") || "");
var OUT = new File($.getenv("AE_PROBE_OUT") ||
                   (new File($.fileName).parent.parent.fsName +
                    "/inventory/_chapter_probe.json"));

function esc(s) {
    s = String(s);
    var o = "";
    for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c === 34) o += "\\\"";
        else if (c === 92) o += "\\\\";
        else if (c < 32 || c > 126) {
            var h = c.toString(16);
            while (h.length < 4) h = "0" + h;
            o += "\\u" + h;
        } else o += s.charAt(i);
    }
    return "\"" + o + "\"";
}

app.beginSuppressDialogs();
var out = [];
try {
    var proj = app.open(PROJ);
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (!(it instanceof CompItem)) continue;
        // root = used by no other comp
        var used = false;
        try { used = (it.usedIn && it.usedIn.length > 0); } catch (eU) {}
        if (used) continue;
        var lay = [];
        for (var k = 1; k <= it.numLayers; k++) {
            var ly = it.layer(k);
            var cls = "Other", srcName = "", sizes = [];
            try {
                if (ly instanceof TextLayer) {
                    cls = "Text";
                    var td = ly.property("Source Text").value;
                    var t = String(td.text);
                    for (var ci = 0; ci < t.length; ci++) {
                        var sz = 0;
                        try { sz = td.characterRange(ci, ci + 1).fontSize; } catch (eZ) {}
                        var seen = false;
                        for (var q = 0; q < sizes.length; q++)
                            if (Math.abs(sizes[q] - sz) < 0.01) seen = true;
                        if (!seen && sz > 0) sizes.push(sz);
                    }
                } else if (ly instanceof ShapeLayer) cls = "Shape";
                else if (ly instanceof AVLayer) {
                    cls = "AV";
                    if (ly.source instanceof CompItem) { cls = "Precomp"; srcName = ly.source.name; }
                    else if (ly.source) srcName = ly.source.name;
                }
            } catch (eL) {}
            var effs = [];
            try {
                var eg = ly.property("ADBE Effect Parade");
                for (var e = 1; e <= eg.numProperties; e++) effs.push(eg.property(e).matchName);
            } catch (eE) {}
            lay.push("{\"i\":" + k + ",\"name\":" + esc(ly.name) +
                     ",\"class\":" + esc(cls) + ",\"src\":" + esc(srcName) +
                     ",\"on\":" + (ly.enabled ? "true" : "false") +
                     ",\"sizes\":[" + sizes.join(",") + "]" +
                     ",\"fx\":" + esc(effs.join(";")) + "}");
        }
        out.push("{\"comp\":" + esc(it.name) + ",\"w\":" + it.width +
                 ",\"h\":" + it.height + ",\"dur\":" + it.duration +
                 ",\"nLayers\":" + it.numLayers +
                 ",\"layers\":[" + lay.join(",") + "]}");
    }
} catch (e) {
    out.push("{\"FATAL\":" + esc(e.toString()) + "}");
}
app.endSuppressDialogs(false);
OUT.encoding = "UTF-8"; OUT.open("w");
OUT.write("[" + out.join(",\n") + "]");
OUT.close();
app.quit();
