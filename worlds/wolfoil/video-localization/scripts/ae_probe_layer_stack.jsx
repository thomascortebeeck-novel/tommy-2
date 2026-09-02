// ae_probe_layer_stack.jsx — why does a heading render ENGLISH after a
// successful apply?  Dump the full layer stack of the named comps: every
// layer's class, enabled state, text content, expression state, and comp-space
// bounds, plus one level of precomp recursion, so the layer that actually
// paints the heading pixels can be identified.
//
// Env: AE_PROBE_PROJECT  path to a .aep                      (required)
//      AE_PROBE_COMPS    comp names, ';'-separated           (required)
//      AE_PROBE_OUT      output json (default inventory/_layer_stack_probe.json)
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var OUT = new File($.getenv("AE_PROBE_OUT") ||
                   (BASE.fsName + "/inventory/_layer_stack_probe.json"));
var PROJ = $.getenv("AE_PROBE_PROJECT");
var WANT = ($.getenv("AE_PROBE_COMPS") || "").split(";");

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
function jnum(n) {
    if (n === null || n === undefined || (typeof n === "number" && isNaN(n)))
        return "null";
    return String(Math.round(n * 100) / 100);
}
function klass(ly) {
    if (ly instanceof TextLayer) return "Text";
    if (ly instanceof ShapeLayer) return "Shape";
    if (ly instanceof CameraLayer) return "Camera";
    if (ly instanceof LightLayer) return "Light";
    if (ly instanceof AVLayer) {
        try {
            if (ly.source instanceof CompItem) return "Precomp";
            if (ly.source instanceof FootageItem) {
                if (ly.source.mainSource instanceof SolidSource) return "Solid";
                return "Footage";
            }
        } catch (e) {}
        return "AV";
    }
    return "Other";
}
function textInfo(ly, t) {
    var o = "";
    try {
        var p = ly.property("Source Text");
        var td = (p.numKeys > 0) ? p.keyValue(1) : p.value;
        o += ',"text":' + jstr(String(td.text).substring(0, 90));
        o += ',"numKeys":' + p.numKeys;
        var ex = "";
        try { ex = String(p.expression || ""); } catch (e1) {}
        o += ',"exprEnabled":' + ((ex && p.expressionEnabled) ? "true" : "false");
        if (ex) o += ',"expr":' + jstr(ex.substring(0, 160));
        try {
            var rr = ly.sourceRectAtTime(t, false);
            var tl = ly.sourcePointToComp([rr.left, rr.top]);
            var br = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
            o += ',"compL":' + jnum(tl[0]) + ',"compT":' + jnum(tl[1]) +
                 ',"compR":' + jnum(br[0]) + ',"compB":' + jnum(br[1]);
        } catch (e2) {}
    } catch (e) { o += ',"textErr":' + jstr(e.toString()); }
    return o;
}
function layerRec(comp, ly, i, deep) {
    var a = Math.max(ly.inPoint, 0), b = Math.min(ly.outPoint, comp.duration);
    var t = (b > a) ? a + (b - a) * 0.5 : a;
    try { comp.time = t; } catch (eT) {}
    var op = null;
    try { op = ly.property("Transform").property("Opacity").valueAtTime(t, false); }
    catch (eO) {}
    var mt = "";
    try { if (ly.hasTrackMatte) mt = String(ly.trackMatteType); } catch (eM) {}
    var s = "{" +
        '"index":' + i +
        ',"name":' + jstr(ly.name) +
        ',"class":' + jstr(klass(ly)) +
        ',"enabled":' + (ly.enabled ? "true" : "false") +
        ',"guide":' + (ly.guideLayer ? "true" : "false") +
        ',"adjustment":' + (ly.adjustmentLayer ? "true" : "false") +
        ',"shy":' + (ly.shy ? "true" : "false") +
        ',"locked":' + (ly.locked ? "true" : "false") +
        ',"in":' + jnum(ly.inPoint) + ',"out":' + jnum(ly.outPoint) +
        ',"opacity":' + jnum(op) +
        (mt ? ',"matte":' + jstr(mt) : "") +
        ',"sampleT":' + jnum(t);
    if (ly instanceof TextLayer) s += textInfo(ly, t);
    if (klass(ly) === "Precomp") {
        s += ',"source":' + jstr(ly.source.name);
        if (deep) {
            var inner = [];
            for (var k = 1; k <= ly.source.numLayers; k++) {
                var il = ly.source.layer(k);
                var kk = klass(il);
                if (kk !== "Text" && kk !== "Shape" && kk !== "Precomp") continue;
                inner.push(layerRec(ly.source, il, k, false));
            }
            s += ',"innerLayers":[' + inner.join(",") + "]";
        }
    }
    return s + "}";
}

var recs = [];
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(PROJ));
    for (var w = 0; w < WANT.length; w++) {
        var name = WANT[w];
        if (!name) continue;
        // every comp with this name, with the inventory's "#n" disambiguation
        var matches = [], seen = {};
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (!(it instanceof CompItem)) continue;
            var key = it.name;
            if (seen[it.name] === undefined) seen[it.name] = 0;
            else { seen[it.name]++; key = it.name + "#" + seen[it.name]; }
            if (it.name === name) matches.push({ comp: it, key: key });
        }
        if (!matches.length) {
            recs.push('{"comp":' + jstr(name) + ',"error":"not found"}');
            continue;
        }
        for (var m = 0; m < matches.length; m++) {
            var comp = matches[m].comp;
            var lys = [];
            for (var li = 1; li <= comp.numLayers; li++)
                lys.push(layerRec(comp, comp.layer(li), li, true));
            recs.push("{" +
                '"comp":' + jstr(comp.name) +
                ',"key":' + jstr(matches[m].key) +
                ',"dupCount":' + matches.length +
                ',"w":' + comp.width + ',"h":' + comp.height +
                ',"layers":[' + lys.join(",") + "]}");
        }
    }
} catch (e) {
    recs.push('{"fatal":' + jstr(e.toString() + (e.line ? " @" + e.line : "")) + "}");
}
app.endSuppressDialogs(false);
OUT.parent.create();
OUT.open("w");
OUT.write("[" + recs.join(",\n") + "]");
OUT.close();
app.quit();
