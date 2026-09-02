// ae_probe_outline_heading.jsx — what exactly paints an "outlined" heading?
//
// Feasibility evidence for the rebuild question (13 Aug).  For every layer of
// the named comps, dump the things that decide whether a heading can be
// rebuilt from script:
//   * class, enabled, parent, solid colour/size, mask count + mask names
//     (glyph masks are how "Create Masks from Text" stores lettering)
//   * every EFFECT, with its animated properties and their key values --
//     a Stroke effect with an animated End is a draw-on animation
//   * every TRANSFORM property that carries keys
//   * for text layers: the full TextDocument look (fill/stroke, font, size,
//     tracking, leading, caps) and the text animator stack
//
// Env: AE_PROBE_PROJECT, AE_PROBE_COMPS (';'-separated), AE_PROBE_OUT
// Run: AfterFX.exe -m -noui -r <this file>

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var WANT = ($.getenv("AE_PROBE_COMPS") || "").split(";");
var OUT = new File($.getenv("AE_PROBE_OUT") ||
                   (BASE.fsName + "/inventory/_outline_heading_probe.json"));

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
    return String(Math.round(n * 1000) / 1000);
}
function jval(v) {
    if (v === null || v === undefined) return "null";
    if (v instanceof Array) {
        var o = [];
        for (var i = 0; i < v.length; i++) o.push(jnum(v[i]));
        return "[" + o.join(",") + "]";
    }
    if (typeof v === "number") return jnum(v);
    return jstr(v);
}
function klass(ly) {
    if (ly instanceof TextLayer) return "Text";
    if (ly instanceof ShapeLayer) return "Shape";
    if (ly instanceof AVLayer) {
        try {
            if (ly.source instanceof CompItem) return "Precomp";
            if (ly.source instanceof FootageItem) {
                if (ly.source.mainSource instanceof SolidSource) return "Solid";
                return "Footage";
            }
        } catch (e) {}
    }
    return "Other";
}
// Recursively collect animated leaf properties of a property group.
function animProps(grp, path, out, depth) {
    if (depth > 4) return;
    var n = 0;
    try { n = grp.numProperties; } catch (e) { return; }
    for (var i = 1; i <= n; i++) {
        var p;
        try { p = grp.property(i); } catch (e1) { continue; }
        var nm = path + "/" + p.name;
        if (p.propertyType === PropertyType.PROPERTY) {
            var keys = 0, ex = "";
            try { keys = p.numKeys; } catch (e2) {}
            try { ex = (p.expressionEnabled && p.expression) ? p.expression : ""; }
            catch (e3) {}
            if (keys > 0 || ex) {
                var kv = [];
                try {
                    for (var k = 1; k <= Math.min(keys, 6); k++)
                        kv.push("{" + '"t":' + jnum(p.keyTime(k)) +
                                ',"v":' + jval(p.keyValue(k)) + "}");
                } catch (e4) {}
                out.push("{" + '"prop":' + jstr(nm) + ',"keys":' + keys +
                         (ex ? ',"expr":' + jstr(String(ex).substring(0, 80)) : "") +
                         ',"k":[' + kv.join(",") + "]}");
            }
        } else {
            animProps(p, nm, out, depth + 1);
        }
    }
}
function effectsOf(ly) {
    var out = [];
    var fx = null;
    try { fx = ly.property("ADBE Effect Parade"); } catch (e) { return out; }
    if (!fx) return out;
    for (var i = 1; i <= fx.numProperties; i++) {
        var ef = fx.property(i);
        var anim = [];
        animProps(ef, "", anim, 0);
        // static values of the properties that describe a stroke look
        var stat = [];
        for (var q = 1; q <= ef.numProperties; q++) {
            try {
                var pp = ef.property(q);
                if (pp.propertyType !== PropertyType.PROPERTY) continue;
                stat.push("{" + '"n":' + jstr(pp.name) + ',"v":' +
                          jval(pp.value) + "}");
            } catch (eq) {}
        }
        out.push("{" + '"name":' + jstr(ef.name) +
                 ',"matchName":' + jstr(ef.matchName) +
                 ',"enabled":' + (ef.enabled ? "true" : "false") +
                 ',"static":[' + stat.join(",") + "]" +
                 ',"animated":[' + anim.join(",") + "]}");
    }
    return out;
}
function textLook(ly) {
    var o = [];
    try {
        var p = ly.property("Source Text");
        var td = (p.numKeys > 0) ? p.keyValue(1) : p.value;
        o.push('"text":' + jstr(String(td.text).substring(0, 70)));
        var flds = ["font", "fontSize", "tracking", "leading", "autoLeading",
                    "applyFill", "applyStroke", "strokeWidth", "strokeOverFill",
                    "justification", "boxText"];
        for (var i = 0; i < flds.length; i++) {
            try { o.push(jstr(flds[i]) + ":" + jval(td[flds[i]])); }
            catch (e1) {}
        }
        try { o.push('"fillColor":' + jval(td.fillColor)); } catch (e2) {}
        try { o.push('"strokeColor":' + jval(td.strokeColor)); } catch (e3) {}
        try { o.push('"fontLocation":' + jstr(td.fontLocation)); } catch (e4) {}
        try { o.push('"caps":' + jval(td.fontCapsOption)); } catch (e5) {}
        try { o.push('"boxSize":' + jval(td.boxTextSize)); } catch (e6) {}
    } catch (e) { o.push('"lookErr":' + jstr(e.toString())); }
    var an = 0, anames = [];
    try {
        var g = ly.property("ADBE Text Properties").property("ADBE Text Animators");
        an = g.numProperties;
        for (var a = 1; a <= an; a++) anames.push(jstr(g.property(a).name));
    } catch (e7) {}
    o.push('"animators":' + an + ',"animatorNames":[' + anames.join(",") + "]");
    return o.join(",");
}
function layerRec(comp, ly, i) {
    var a = Math.max(ly.inPoint, 0), b = Math.min(ly.outPoint, comp.duration);
    var t = (b > a) ? a + (b - a) * 0.5 : a;
    try { comp.time = t; } catch (eT) {}
    var s = "{" + '"index":' + i + ',"name":' + jstr(ly.name.substring(0, 70)) +
        ',"class":' + jstr(klass(ly)) +
        ',"enabled":' + (ly.enabled ? "true" : "false") +
        ',"in":' + jnum(ly.inPoint) + ',"out":' + jnum(ly.outPoint);
    try { s += ',"parent":' + (ly.parent ? jstr(ly.parent.name) : "null"); }
    catch (eP) {}
    try { s += ',"blend":' + jnum(ly.blendingMode); } catch (eBm) {}
    try { if (ly.hasTrackMatte) s += ',"matte":' + jnum(ly.trackMatteType); }
    catch (eMt) {}
    var mn = 0, mnames = [], mmodes = {};
    try {
        var mg = ly.property("ADBE Mask Parade");
        mn = mg.numProperties;
        for (var m = 1; m <= Math.min(mn, 4); m++)
            mnames.push(jstr(mg.property(m).name));
        // mask MODE decides how the lettering reaches the alpha; a rebuild
        // has to reproduce it, not assume Add.
        for (var m2 = 1; m2 <= mn; m2++) {
            var md = String(mg.property(m2).maskMode);
            mmodes[md] = (mmodes[md] || 0) + 1;
        }
    } catch (eM) {}
    var mmList = [];
    for (var mk2 in mmodes)
        if (mmodes.hasOwnProperty(mk2))
            mmList.push(jstr(mk2) + ":" + mmodes[mk2]);
    s += ',"masks":' + mn + ',"maskNames":[' + mnames.join(",") + "]" +
         ',"maskModes":{' + mmList.join(",") + "}";
    if (klass(ly) === "Solid") {
        try {
            s += ',"solidColor":' + jval(ly.source.mainSource.color) +
                 ',"solidW":' + jnum(ly.source.width) +
                 ',"solidH":' + jnum(ly.source.height);
        } catch (eS) {}
    }
    if (klass(ly) === "Precomp") {
        try { s += ',"source":' + jstr(ly.source.name); } catch (eSc) {}
    }
    if (ly instanceof TextLayer) s += "," + textLook(ly);
    var tr = [];
    try { animProps(ly.property("ADBE Transform Group"), "xform", tr, 0); }
    catch (eTr) {}
    s += ',"animTransform":[' + tr.join(",") + "]";
    s += ',"effects":[' + effectsOf(ly).join(",") + "]";
    try {
        var rr = ly.sourceRectAtTime(t, false);
        var tl = ly.sourcePointToComp([rr.left, rr.top]);
        var br = ly.sourcePointToComp([rr.left + rr.width, rr.top + rr.height]);
        s += ',"compL":' + jnum(tl[0]) + ',"compT":' + jnum(tl[1]) +
             ',"compR":' + jnum(br[0]) + ',"compB":' + jnum(br[1]);
    } catch (eR) {}
    return s + "}";
}

var recs = [];
app.beginSuppressDialogs();
try {
    var proj = app.open(new File(PROJ));
    for (var w = 0; w < WANT.length; w++) {
        var name = WANT[w];
        if (!name) continue;
        var seen = {}, found = 0;
        for (var i = 1; i <= proj.numItems; i++) {
            var it = proj.item(i);
            if (!(it instanceof CompItem)) continue;
            var key = it.name;
            if (seen[it.name] === undefined) seen[it.name] = 0;
            else { seen[it.name]++; key = it.name + "#" + seen[it.name]; }
            if (it.name !== name) continue;
            found++;
            var lys = [];
            for (var li = 1; li <= it.numLayers; li++)
                lys.push(layerRec(it, it.layer(li), li));
            recs.push("{" + '"comp":' + jstr(key) + ',"w":' + it.width +
                      ',"h":' + it.height + ',"layers":[' + lys.join(",\n") + "]}");
        }
        if (!found) recs.push('{"comp":' + jstr(name) + ',"error":"not found"}');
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
