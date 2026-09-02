// ae_probe_outline_match.jsx — can a rebuilt TEXT layer reproduce the
// designer's outlined heading EXACTLY?
//
// The outlined headings carry no font, size or tracking anywhere: only glyph
// mask PATHS.  So the reconstruction parameters have to be proven, not
// assumed.  This measures the EN glyph masks, builds a text layer from the
// candidate styling (taken from a sibling heading that still has editable
// text), runs the designer's own command (Layer > Create > Create Masks from
// Text) on it, and compares the two mask sets geometrically.
//
// A match means the rebuild is exact: same face, same size, same tracking,
// same position -- and the rebuilt layer can then carry the same effect stack
// (Stroke draw-on, Glow, Fill), so the localized heading is the master's
// mechanism with different words.
//
// MUST run WITH UI: executeCommand("Create Masks from Text") kills a -noui
// session (proven 13 Aug) and does nothing unless the comp is the active
// viewer item.
//
// Env: AE_PROBE_PROJECT, AE_PROBE_COMP (a *_TITLE precomp),
//      AE_PROBE_FONT (default Geogrotesque-SmBdIt), AE_PROBE_SIZE (160),
//      AE_PROBE_LEADING (160), AE_PROBE_TRACK (0), AE_PROBE_TEXT (optional,
//      \uXXXX escapes; default = recovered from the layer name)
// Out: inventory/_outline_match.json   (writes nothing to the project)

var SCRIPT_DIR = new File($.fileName).parent;
var BASE = SCRIPT_DIR.parent;
var PROJ = $.getenv("AE_PROBE_PROJECT");
var WANT = $.getenv("AE_PROBE_COMP");
var FONT = $.getenv("AE_PROBE_FONT") || "Geogrotesque-SmBdIt";
var SIZE = parseFloat($.getenv("AE_PROBE_SIZE") || "160");
var LEAD = parseFloat($.getenv("AE_PROBE_LEADING") || "160");
var TRACK = parseFloat($.getenv("AE_PROBE_TRACK") || "0");
var OUT = new File(BASE.fsName + "/inventory/_outline_match.json");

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
function jn(n) {
    return (n === null || n === undefined || isNaN(n)) ? "null"
        : String(Math.round(n * 100) / 100);
}
function unesc(s) {
    return String(s).replace(/\\u([0-9a-fA-F]{4})/g,
        function (m, h) { return String.fromCharCode(parseInt(h, 16)); });
}
// Bounds of every mask on a layer, in COMP space, at time t.
function maskBounds(ly, t) {
    var b = { l: 1e9, t: 1e9, r: -1e9, b2: -1e9, n: 0, pts: 0 };
    try {
        var mg = ly.property("ADBE Mask Parade");
        for (var m = 1; m <= mg.numProperties; m++) {
            var sh = mg.property(m).property("ADBE Mask Shape").valueAtTime(t, false);
            var v = sh.vertices;
            b.n++;
            for (var i = 0; i < v.length; i++) {
                b.pts++;
                var p = ly.sourcePointToComp([v[i][0], v[i][1]]);
                if (p[0] < b.l) b.l = p[0];
                if (p[0] > b.r) b.r = p[0];
                if (p[1] < b.t) b.t = p[1];
                if (p[1] > b.b2) b.b2 = p[1];
            }
        }
    } catch (e) {}
    return b;
}
function recs(o) { return o.join(",\n"); }

var out = [];
app.beginSuppressDialogs();
var proj = null;
try {
    proj = app.open(new File(PROJ));
    var comp = null;
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (it instanceof CompItem && it.name === WANT) { comp = it; break; }
    }
    if (!comp) throw new Error("comp not found " + WANT);
    comp.openInViewer();

    // ---- the EN evidence -------------------------------------------------
    var enLayers = [], enAll = { l: 1e9, t: 1e9, r: -1e9, b2: -1e9 }, words = "";
    for (var li = 1; li <= comp.numLayers; li++) {
        var L = comp.layer(li);
        if (L instanceof TextLayer) continue;
        var mb = maskBounds(L, 0);
        if (!mb.n) continue;
        if (!words) words = String(L.name).replace(/\s*\d*\s*Outlines?\s*\d*\s*$/i, "");
        enLayers.push("{" + '"index":' + li + ',"name":' + jstr(L.name.substring(0, 50)) +
                      ',"masks":' + mb.n + ',"verts":' + mb.pts +
                      ',"l":' + jn(mb.l) + ',"t":' + jn(mb.t) +
                      ',"r":' + jn(mb.r) + ',"b":' + jn(mb.b2) +
                      ',"w":' + jn(mb.r - mb.l) + ',"h":' + jn(mb.b2 - mb.t) + "}");
        if (mb.l < enAll.l) enAll.l = mb.l;
        if (mb.t < enAll.t) enAll.t = mb.t;
        if (mb.r > enAll.r) enAll.r = mb.r;
        if (mb.b2 > enAll.b2) enAll.b2 = mb.b2;
    }
    out.push('"comp":' + jstr(comp.name));
    out.push('"enLayers":[' + recs(enLayers) + "]");
    out.push('"enBounds":{"l":' + jn(enAll.l) + ',"t":' + jn(enAll.t) +
             ',"r":' + jn(enAll.r) + ',"b":' + jn(enAll.b2) +
             ',"w":' + jn(enAll.r - enAll.l) + ',"h":' + jn(enAll.b2 - enAll.t) + "}");

    // ---- the candidate reconstruction ------------------------------------
    // One solid per LINE: the designer outlined each line separately, and the
    // per-glyph contour counts confirm which line is which (PROPER = 11
    // contours, ELECTRICAL = 12, CHARACTERISTICS = 19).
    var TXT = $.getenv("AE_PROBE_TEXT") ? unesc($.getenv("AE_PROBE_TEXT"))
                                        : words.replace(/\s+/g, "\r");
    out.push('"recoveredWords":' + jstr(words));
    out.push('"candidateText":' + jstr(TXT));
    out.push('"candidateFont":' + jstr(FONT) + ',"candidateSize":' + jn(SIZE));

    var tl = comp.layers.addText(TXT);
    var p = tl.property("Source Text"), td = p.value;
    td.resetCharStyle();
    td.text = TXT;
    td.font = FONT;
    td.fontSize = SIZE;
    td.applyFill = true;
    td.fillColor = [1, 1, 1];
    td.applyStroke = false;
    td.tracking = TRACK;
    td.autoLeading = false;
    td.leading = LEAD;
    td.justification = ParagraphJustification.LEFT_JUSTIFY;
    p.setValue(td);
    try {
        var td2 = p.value;
        td2.characterRange(0, TXT.length).fontCapsOption = FontCapsOption.FONT_ALL_CAPS;
        p.setValue(td2);
    } catch (eC) {}
    // land the text block's top-left on the EN artwork's top-left
    var rr = tl.sourceRectAtTime(0, false);
    var pos = tl.property("Transform").property("Position").value;
    tl.property("Transform").property("Position").setValue(
        [pos[0] + (enAll.l - (pos[0] + rr.left)),
         pos[1] + (enAll.t - (pos[1] + rr.top)), 0]);
    var rr2 = tl.sourceRectAtTime(0, false);
    var pos2 = tl.property("Transform").property("Position").value;
    out.push('"textRect":{"l":' + jn(pos2[0] + rr2.left) + ',"t":' + jn(pos2[1] + rr2.top) +
             ',"w":' + jn(rr2.width) + ',"h":' + jn(rr2.height) + "}");

    for (var s = 1; s <= comp.numLayers; s++) comp.layer(s).selected = false;
    tl.selected = true;
    var cmd = app.findMenuCommandId("Create Masks from Text");
    var before = comp.numLayers;
    app.executeCommand(cmd);
    out.push('"outlineCommandMadeLayers":' + (comp.numLayers - before));

    var gen = null;
    for (var g = 1; g <= comp.numLayers; g++) {
        var G = comp.layer(g);
        if (G === tl) continue;
        var gb = maskBounds(G, 0);
        if (gb.n && /Outlines\s*$/i.test(G.name) && G.name.indexOf(TXT.substr(0, 6)) >= 0) {
            gen = { ly: G, b: gb };
            break;
        }
    }
    if (gen) {
        out.push('"generated":{"name":' + jstr(gen.ly.name.substring(0, 50)) +
                 ',"masks":' + gen.b.n + ',"verts":' + gen.b.pts +
                 ',"l":' + jn(gen.b.l) + ',"t":' + jn(gen.b.t) +
                 ',"r":' + jn(gen.b.r) + ',"b":' + jn(gen.b.b2) +
                 ',"w":' + jn(gen.b.r - gen.b.l) + ',"h":' + jn(gen.b.b2 - gen.b.t) + "}");
        out.push('"delta":{"dl":' + jn(gen.b.l - enAll.l) +
                 ',"dt":' + jn(gen.b.t - enAll.t) +
                 ',"dw":' + jn((gen.b.r - gen.b.l) - (enAll.r - enAll.l)) +
                 ',"dh":' + jn((gen.b.b2 - gen.b.t) - (enAll.b2 - enAll.t)) +
                 ',"sizeForExactWidth":' +
                 jn(SIZE * (enAll.r - enAll.l) / (gen.b.r - gen.b.l)) + "}");
    } else {
        out.push('"generated":null');
    }
} catch (e) {
    out.push('"fatal":' + jstr(e.toString() + (e.line ? " @" + e.line : "")));
}
try { if (proj) proj.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (eC2) {}
app.endSuppressDialogs(false);
OUT.parent.create();
OUT.open("w");
OUT.write("{" + recs(out) + "}");
OUT.close();
app.quit();
