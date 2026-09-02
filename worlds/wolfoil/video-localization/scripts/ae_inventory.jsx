// ae_inventory.jsx — make every text layer in every client project machine-readable.
//
// Walks each project listed in ae_inventory_config.txt and emits
// inventory/<slug>.json describing every TextLayer: its text split into
// translatable segments, per-run font/size styling, paragraph box, caps flag,
// timing, scale, and every root comp ("video") it appears in.
//
// Design notes
//  - A text layer is recorded ONCE, keyed by the comp that owns it. Precomps
//    shared between videos (headers, menu buttons) therefore appear once and
//    are translated once -- editing them changes every video that uses them,
//    which is exactly the behaviour we want, and duplicated workbook rows
//    would be a correctness bug, not just noise.
//  - Usages are resolved by DFS from every root comp, carrying the cumulative
//    scale down the chain. Fitting needs that number: the Champion body layer
//    sits at 132%, so its 906-unit box is really a ~1196 px column.
//  - Output is pure-ASCII JSON (all non-ASCII escaped as \uXXXX) so Cyrillic
//    survives ExtendScript's file encoding without ceremony.
//
// Run: AfterFX.exe -m -noui -r <this file>      (always -m; see CLAUDE.md rule 2)

var SCRIPT_DIR = new File($.fileName).parent;         // .../video-localization/scripts
var BASE = SCRIPT_DIR.parent;                         // .../video-localization
var CONFIG = new File($.getenv("AE_INVENTORY_CONFIG") ||
                      (SCRIPT_DIR.fsName + "/ae_inventory_config.txt"));
var OUTDIR = new Folder($.getenv("AE_INVENTORY_OUT") ||
                        (BASE.fsName + "/inventory"));
var MAX_SCAN = 500;        // chars of a layer scanned for style runs
var MAX_DEPTH = 12;        // precomp nesting guard

var log = [];
function L(s) { log.push(s); }

// ---------- JSON (ES3 has no JSON object) -----------------------------------
function jstr(s) {
    if (s === null || s === undefined) return "null";
    s = String(s);
    var out = '"';
    for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i), c = s.charCodeAt(i);
        if (ch === '"') out += '\\"';
        else if (ch === '\\') out += '\\\\';
        else if (c < 32 || c > 126) {
            var h = c.toString(16);
            while (h.length < 4) h = "0" + h;
            out += "\\u" + h;
        } else out += ch;
    }
    return out + '"';
}
function jnum(n) {
    if (n === null || n === undefined) return "null";
    n = Number(n);
    if (isNaN(n) || !isFinite(n)) return "null";
    return String(Math.round(n * 1000) / 1000);
}
function jbool(b) { return b ? "true" : "false"; }
function jarr(a) { return "[" + a.join(",") + "]"; }

// ---------- small helpers ---------------------------------------------------
function isSep(code) { return code === 3 || code === 13 || code === 10; }

function capsName(v) {
    try {
        if (v === FontCapsOption.FONT_ALL_CAPS) return "ALL";
        if (v === FontCapsOption.FONT_SMALL_CAPS) return "SMALL";
    } catch (e) {}
    return "NORMAL";
}
function justName(v) {
    try {
        if (v === ParagraphJustification.LEFT_JUSTIFY) return "LEFT";
        if (v === ParagraphJustification.RIGHT_JUSTIFY) return "RIGHT";
        if (v === ParagraphJustification.CENTER_JUSTIFY) return "CENTER";
        if (v === ParagraphJustification.FULL_JUSTIFY_LASTLINE_LEFT) return "FULL_LEFT";
        if (v === ParagraphJustification.FULL_JUSTIFY_LASTLINE_CENTER) return "FULL_CENTER";
        if (v === ParagraphJustification.FULL_JUSTIFY_LASTLINE_RIGHT) return "FULL_RIGHT";
        if (v === ParagraphJustification.FULL_JUSTIFY_LASTLINE_FULL) return "FULL_FULL";
    } catch (e) {}
    return "UNKNOWN";
}
function rgbHex(c) {
    if (!c || c.length < 3) return null;
    var s = "#";
    for (var i = 0; i < 3; i++) {
        var v = Math.round(Math.max(0, Math.min(1, c[i])) * 255).toString(16);
        if (v.length < 2) v = "0" + v;
        s += v;
    }
    return s;
}
function scaleOf(ly) {
    try {
        var v = ly.property("Transform").property("Scale").value;
        return [v[0], v[1]];
    } catch (e) { return [100, 100]; }
}
// scale of a layer including its parent chain inside its own comp
function chainScale(ly) {
    var sx = 1, sy = 1, guard = 0, cur = ly;
    while (cur && guard++ < 20) {
        var s = scaleOf(cur);
        sx *= s[0] / 100; sy *= s[1] / 100;
        try { cur = cur.parent; } catch (e) { cur = null; }
    }
    return [sx, sy];
}

// ---------- style runs ------------------------------------------------------
// Two-pass: cheap font+size scan to find boundaries, full read once per run.
function styleRuns(td, len) {
    var runs = [];
    var scan = Math.min(len, MAX_SCAN);
    if (scan <= 0) return runs;

    var bounds = [0];
    var prevF = null, prevS = null, first = true;
    for (var i = 0; i < scan; i++) {
        var f = null, sz = null;
        try {
            var cr = td.characterRange(i, i + 1);
            f = cr.font; sz = cr.fontSize;
        } catch (e) { f = prevF; sz = prevS; }
        if (!first && (String(f) !== String(prevF) || Number(sz) !== Number(prevS)))
            bounds.push(i);
        prevF = f; prevS = sz; first = false;
    }
    bounds.push(len);

    for (var b = 0; b < bounds.length - 1; b++) {
        var s0 = bounds[b], s1 = bounds[b + 1];
        if (s1 <= s0) continue;
        var probeEnd = Math.min(s0 + 1, len);
        var r = { start: s0, end: s1, font: null, size: null, caps: "NORMAL",
                  tracking: null, leading: null, autoLeading: true, fill: null,
                  fauxBold: false, fauxItalic: false };
        try {
            var cr2 = td.characterRange(s0, probeEnd);
            try { r.font = cr2.font; } catch (e1) {}
            try { r.size = cr2.fontSize; } catch (e2) {}
            try { r.caps = capsName(cr2.fontCapsOption); } catch (e3) {}
            try { r.tracking = cr2.tracking; } catch (e4) {}
            try { r.autoLeading = cr2.autoLeading; } catch (e5) {}
            try { if (!r.autoLeading) r.leading = cr2.leading; } catch (e6) {}
            try { if (cr2.applyFill) r.fill = rgbHex(cr2.fillColor); } catch (e7) {}
            try { r.fauxBold = cr2.fauxBold; } catch (e8) {}
            try { r.fauxItalic = cr2.fauxItalic; } catch (e9) {}
        } catch (eA) {}
        runs.push(r);
    }
    return runs;
}
function runJson(r) {
    return "{" +
        '"start":' + jnum(r.start) + ',"end":' + jnum(r.end) +
        ',"font":' + jstr(r.font) + ',"size":' + jnum(r.size) +
        ',"caps":' + jstr(r.caps) + ',"tracking":' + jnum(r.tracking) +
        ',"leading":' + jnum(r.leading) + ',"auto_leading":' + jbool(r.autoLeading) +
        ',"fill":' + jstr(r.fill) + ',"faux_bold":' + jbool(r.fauxBold) +
        ',"faux_italic":' + jbool(r.fauxItalic) + "}";
}

// ---------- segments (one translatable block per row in the workbook) --------
// Split on \x03 / \r / \n; keep the separator characters so import can rejoin
// the exact original shape.
function segmentize(txt) {
    var segs = [], seps = [], cur = "", start = 0;
    for (var i = 0; i < txt.length; i++) {
        var c = txt.charCodeAt(i);
        if (isSep(c)) {
            segs.push({ text: cur, start: start, end: i });
            seps.push(c);
            cur = ""; start = i + 1;
        } else cur += txt.charAt(i);
    }
    segs.push({ text: cur, start: start, end: txt.length });
    return { segs: segs, seps: seps };
}

// ---------- per-project walk ------------------------------------------------
function inventoryProject(slug, path) {
    var proj = app.open(new File(path));
    var comps = [], compIndex = {}, layers = [], layerIndex = {};
    var nameCount = {};

    // pass 1 — catalogue comps and their text layers
    for (var i = 1; i <= proj.numItems; i++) {
        var it = proj.item(i);
        if (!(it instanceof CompItem)) continue;
        var disamb = "";
        if (nameCount[it.name] === undefined) nameCount[it.name] = 0;
        else { nameCount[it.name]++; disamb = "#" + nameCount[it.name]; }
        var ckey = it.name + disamb;
        compIndex[it.id] = { key: ckey, comp: it };
        comps.push({
            id: it.id, key: ckey, name: it.name, w: it.width, h: it.height,
            dur: it.duration, fps: it.frameRate, isRoot: (it.usedIn.length === 0),
            nLayers: it.numLayers
        });

        for (var Li = 1; Li <= it.numLayers; Li++) {
            var ly = it.layer(Li);
            if (!(ly instanceof TextLayer)) continue;
            var rec = readTextLayer(it, ly, Li, ckey);
            layerIndex[it.id + ":" + Li] = rec;
            layers.push(rec);
        }
    }

    // pass 2 — resolve usages from every root comp
    var roots = 0;
    for (var r = 0; r < comps.length; r++) {
        if (!comps[r].isRoot) continue;
        roots++;
        var c = compIndex[comps[r].id].comp;
        walk(c, comps[r].key, [], 1.0, 0, layerIndex, compIndex, comps[r].key);
    }

    proj.close(CloseOptions.DO_NOT_SAVE_CHANGES);
    return { slug: slug, path: path, comps: comps, layers: layers, roots: roots };
}

function walk(comp, rootKey, path, cum, depth, layerIndex, compIndex, rootName) {
    if (depth > MAX_DEPTH) return;
    for (var Li = 1; Li <= comp.numLayers; Li++) {
        var ly = comp.layer(Li);
        var cs = chainScale(ly);
        var here = cum * cs[0];
        if (ly instanceof TextLayer) {
            var rec = layerIndex[comp.id + ":" + Li];
            if (rec) rec.usages.push({ root: rootName, path: path.join(" > "), scale: here });
            continue;
        }
        var src = null;
        try { src = ly.source; } catch (e) { src = null; }
        if (src && src instanceof CompItem) {
            path.push(ly.name);
            walk(src, rootKey, path, here, depth + 1, layerIndex, compIndex, rootName);
            path.pop();
        }
    }
}

function readTextLayer(comp, ly, idx, compKey) {
    var p = ly.property("Source Text");
    var td = p.value;
    var txt = String(td.text);
    var seg = segmentize(txt);

    // Measure across the layer's active range, not at one moment: 223 layers
    // carry reveal animators, and a layer sampled mid-reveal reports the size
    // of partially drawn text.  The largest extent is the full text.
    var SAMPLES = [0.15, 0.3, 0.5, 0.7, 0.9];
    var t = 0;
    var rect = { w: null, h: null, x: null, y: null };
    try {
        var a = Math.max(ly.inPoint, 0);
        var b = Math.min(ly.outPoint, comp.duration);
        if (!(b > a)) { b = a; }
        var bestW = -1, bestH = -1;
        for (var si = 0; si < SAMPLES.length; si++) {
            var ts = (b > a) ? a + (b - a) * SAMPLES[si] : a;
            try {
                var sr = ly.sourceRectAtTime(ts, false);
                if (sr.width > bestW) { bestW = sr.width; rect.w = sr.width; rect.x = sr.left; t = ts; }
                if (sr.height > bestH) { bestH = sr.height; rect.h = sr.height; rect.y = sr.top; }
            } catch (eS) {}
        }
    } catch (e) {}

    var box = false, boxW = null, boxH = null, boxX = null, boxY = null;
    try { box = td.boxText; } catch (e) {}
    if (box) {
        try { boxW = td.boxTextSize[0]; boxH = td.boxTextSize[1]; } catch (e) {}
        try { boxX = td.boxTextPos[0]; boxY = td.boxTextPos[1]; } catch (e) {}
    }

    var nAnim = 0;
    try { nAnim = ly.property("Text").property("Animators").numProperties; } catch (e) {}
    var nKeys = 0;
    try { nKeys = p.numKeys; } catch (e) {}

    var sc = scaleOf(ly), chain = chainScale(ly);

    return {
        comp_key: compKey, comp_id: comp.id, index: idx, name: ly.name,
        key: compKey + "::" + idx + "::" + ly.name,
        text: txt, segs: seg.segs, seps: seg.seps,
        runs: styleRuns(td, txt.length), truncated: (txt.length > MAX_SCAN),
        box: box, box_w: boxW, box_h: boxH, box_x: boxX, box_y: boxY,
        justify: justName((function () { try { return td.justification; } catch (e) { return null; } })()),
        rect: rect, sample_time: t,
        in_point: ly.inPoint, out_point: ly.outPoint, enabled: ly.enabled,
        scale: sc, chain_scale: chain, has_parent: (function () { try { return ly.parent !== null; } catch (e) { return false; } })(),
        text_keys: nKeys, animators: nAnim,
        usages: []
    };
}

// ---------- serialize -------------------------------------------------------
function layerJson(r) {
    var runs = [], si = [], se = [], us = [];
    for (var i = 0; i < r.runs.length; i++) runs.push(runJson(r.runs[i]));
    for (var s = 0; s < r.segs.length; s++)
        si.push("{" + '"i":' + s + ',"text":' + jstr(r.segs[s].text) +
                ',"start":' + jnum(r.segs[s].start) + ',"end":' + jnum(r.segs[s].end) + "}");
    for (var p = 0; p < r.seps.length; p++) se.push(jnum(r.seps[p]));
    for (var u = 0; u < r.usages.length; u++)
        us.push("{" + '"root":' + jstr(r.usages[u].root) + ',"path":' + jstr(r.usages[u].path) +
                ',"scale":' + jnum(r.usages[u].scale) + "}");
    return "{" +
        '"key":' + jstr(r.key) + ',"comp":' + jstr(r.comp_key) + ',"comp_id":' + jnum(r.comp_id) +
        ',"index":' + jnum(r.index) + ',"name":' + jstr(r.name) +
        ',"text":' + jstr(r.text) + ',"segments":' + jarr(si) + ',"separators":' + jarr(se) +
        ',"runs":' + jarr(runs) + ',"truncated":' + jbool(r.truncated) +
        ',"box":' + jbool(r.box) + ',"box_w":' + jnum(r.box_w) + ',"box_h":' + jnum(r.box_h) +
        ',"box_x":' + jnum(r.box_x) + ',"box_y":' + jnum(r.box_y) +
        ',"justify":' + jstr(r.justify) +
        ',"rect_w":' + jnum(r.rect.w) + ',"rect_h":' + jnum(r.rect.h) +
        ',"rect_x":' + jnum(r.rect.x) + ',"rect_y":' + jnum(r.rect.y) +
        ',"sample_time":' + jnum(r.sample_time) +
        ',"in_point":' + jnum(r.in_point) + ',"out_point":' + jnum(r.out_point) +
        ',"enabled":' + jbool(r.enabled) +
        ',"scale":' + jarr([jnum(r.scale[0]), jnum(r.scale[1])]) +
        ',"chain_scale":' + jarr([jnum(r.chain_scale[0]), jnum(r.chain_scale[1])]) +
        ',"has_parent":' + jbool(r.has_parent) +
        ',"text_keys":' + jnum(r.text_keys) + ',"animators":' + jnum(r.animators) +
        ',"usages":' + jarr(us) + "}";
}
function compJson(c) {
    return "{" + '"id":' + jnum(c.id) + ',"key":' + jstr(c.key) + ',"name":' + jstr(c.name) +
        ',"width":' + jnum(c.w) + ',"height":' + jnum(c.h) + ',"duration":' + jnum(c.dur) +
        ',"fps":' + jnum(c.fps) + ',"is_root":' + jbool(c.isRoot) +
        ',"num_layers":' + jnum(c.nLayers) + "}";
}
function writeFile(f, text) {
    f.encoding = "UTF-8";
    f.open("w"); f.write(text); f.close();
}

// ---------- main ------------------------------------------------------------
if (!OUTDIR.exists) OUTDIR.create();
if (!CONFIG.exists) {
    writeFile(new File(OUTDIR.fsName + "/_inventory_log.txt"),
              "CONFIG MISSING: " + CONFIG.fsName);
    app.quit();
}
CONFIG.open("r");
var raw = CONFIG.read();
CONFIG.close();
var lines = raw.split(/\r\n|\r|\n/);

app.beginSuppressDialogs();
var totals = [];
for (var li = 0; li < lines.length; li++) {
    var line = lines[li].replace(/^\s+|\s+$/g, "");
    if (!line || line.charAt(0) === "#") continue;
    var bar = line.indexOf("|");
    if (bar < 0) continue;
    var slug = line.substring(0, bar).replace(/^\s+|\s+$/g, "");
    var path = line.substring(bar + 1).replace(/^\s+|\s+$/g, "");
    var t0 = new Date().getTime();
    try {
        if (!(new File(path)).exists) { L("MISSING FILE  " + slug + "  " + path); continue; }
        var inv = inventoryProject(slug, path);
        var lj = [], cj = [], used = 0, shared = 0, chars = 0;
        for (var a = 0; a < inv.layers.length; a++) {
            lj.push(layerJson(inv.layers[a]));
            var nU = inv.layers[a].usages.length;
            if (nU > 0) used++;
            if (nU > 1) shared++;
            chars += inv.layers[a].text.length;
        }
        for (var b = 0; b < inv.comps.length; b++) cj.push(compJson(inv.comps[b]));
        var doc = "{" +
            '"slug":' + jstr(inv.slug) + ',"source":' + jstr(inv.path) +
            ',"generated_by":"ae_inventory.jsx"' +
            ',"ae_version":' + jstr(app.version) +
            ',"num_comps":' + jnum(inv.comps.length) +
            ',"num_root_comps":' + jnum(inv.roots) +
            ',"num_text_layers":' + jnum(inv.layers.length) +
            ',"num_text_layers_used":' + jnum(used) +
            ',"num_text_layers_shared":' + jnum(shared) +
            ',"comps":' + jarr(cj) + ',"layers":' + jarr(lj) + "}";
        writeFile(new File(OUTDIR.fsName + "/" + slug + ".json"), doc);
        var secs = ((new Date().getTime() - t0) / 1000).toFixed(1);
        var msg = slug + ": comps=" + inv.comps.length + " roots=" + inv.roots +
                  " textLayers=" + inv.layers.length + " used=" + used +
                  " shared=" + shared + " chars=" + chars + " in " + secs + "s";
        L(msg); totals.push(msg);
    } catch (e) {
        L("ERROR " + slug + ": " + e.toString() + (e.line ? " @line " + e.line : ""));
        try { app.project.close(CloseOptions.DO_NOT_SAVE_CHANGES); } catch (e2) {}
    }
}
app.endSuppressDialogs(false);
writeFile(new File(OUTDIR.fsName + "/_inventory_log.txt"), log.join("\n"));
app.quit();
